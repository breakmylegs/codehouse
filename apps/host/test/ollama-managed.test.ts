// ADR 0091: the runtime Codehouse installs when you choose it. A pinned archive refused unless it matches, unpacked by
// the system's tar into the data folder, and `ollama serve` on 127.0.0.1 only with its models in the data folder.
import { execFileSync } from "node:child_process"
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import {
  assetFor,
  downloadVerified,
  findBinary,
  installRuntime,
  ManagedOllama,
  modelsDir,
  OLLAMA_PIN,
  READY_TIMEOUT_MS,
  runtimeDir,
  tarCommand,
  type PinnedAsset,
} from "../src/providers/ollama-managed.js"

const dirs: string[] = []
const tmp = () => {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-ollama-")))
  dirs.push(d)
  return d
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

const assetOf = (buf: Buffer, name = "ollama-test.tgz"): PinnedAsset => ({
  name,
  size: buf.length,
  sha256: crypto.createHash("sha256").update(buf).digest("hex"),
})

/** A fetch standing in for GitHub: a redirect from the release page to its download host, then the bytes. */
function fakeGitHub(bytes: Buffer, opts: { redirectTo?: string } = {}) {
  const seen: string[] = []
  const fetchFn = (async (input: URL | string) => {
    const u = new URL(String(input))
    seen.push(u.href)
    if (u.hostname === "github.com")
      return new Response(null, { status: 302, headers: { location: opts.redirectTo ?? "https://objects.githubusercontent.com/x" } })
    return new Response(new Uint8Array(bytes), { status: 200, headers: { "content-length": String(bytes.length) } })
  }) as typeof fetch
  return { fetchFn, seen }
}

describe("the pinned runtime", () => {
  it("is Ollama 0.17.1 or newer, for Windows on x64 and the Mac only", () => {
    expect(OLLAMA_PIN.version.localeCompare("0.17.1", undefined, { numeric: true })).toBeGreaterThan(0)
    expect(assetFor("win32", "x64")?.name).toBe("ollama-windows-amd64.zip")
    expect(assetFor("darwin", "arm64")?.name).toBe("ollama-darwin.tgz")
    expect(assetFor("win32", "arm64")).toBeUndefined()
    expect(assetFor("linux", "x64")).toBeUndefined()
    for (const a of Object.values(OLLAMA_PIN.assets)) expect(a.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it("is unpacked by the system's own tar, named by its full path", () => {
    expect(tarCommand("win32", { SystemRoot: "C:\\Windows" })).toBe(path.join("C:\\Windows", "System32", "tar.exe"))
    expect(tarCommand("darwin")).toBe("/usr/bin/tar")
  })
})

describe("downloading the runtime", () => {
  it("keeps a file only when its size and SHA-256 match, following GitHub's redirect", async () => {
    const d = tmp()
    const bytes = Buffer.from("the runtime")
    const { fetchFn, seen } = fakeGitHub(bytes)
    const file = path.join(d, "a.tgz")
    let got = 0
    await downloadVerified("https://github.com/ollama/ollama/releases/download/v1/a.tgz", file, assetOf(bytes), {
      fetchFn,
      onBytes: (n) => (got += n),
    })
    expect(fs.readFileSync(file).toString()).toBe("the runtime")
    expect(got).toBe(bytes.length)
    expect(seen.map((s) => new URL(s).hostname)).toEqual(["github.com", "objects.githubusercontent.com"])
  })

  it("refuses a file that does not match, and leaves nothing behind", async () => {
    const d = tmp()
    const { fetchFn } = fakeGitHub(Buffer.from("swapped!!!!"))
    const file = path.join(d, "a.tgz")
    await expect(
      downloadVerified("https://github.com/x", file, assetOf(Buffer.from("the runtime")), { fetchFn }),
    ).rejects.toThrow(/does not match|not the size/)
    expect(fs.readdirSync(d)).toEqual([])
  })

  it("refuses a redirect away from GitHub", async () => {
    const d = tmp()
    const bytes = Buffer.from("the runtime")
    const { fetchFn, seen } = fakeGitHub(bytes, { redirectTo: "https://evil.example/ollama.zip" })
    await expect(downloadVerified("https://github.com/x", path.join(d, "a"), assetOf(bytes), { fetchFn })).rejects.toThrow(
      /Refused to download from https:\/\/evil\.example/,
    )
    expect(seen).toHaveLength(1)
  })
})

describe("installing the runtime", () => {
  it("unpacks a matching archive into the data folder and finds Ollama's program; a second install fetches nothing", async () => {
    const src = tmp()
    const name = process.platform === "win32" ? "ollama.exe" : "ollama"
    fs.mkdirSync(path.join(src, "pkg"))
    fs.writeFileSync(path.join(src, "pkg", name), "#!/bin/sh\n")
    fs.writeFileSync(path.join(src, "pkg", "lib.txt"), "x")
    const archive = path.join(src, "ollama-test.tgz")
    execFileSync(tarCommand(), ["-czf", archive, "-C", path.join(src, "pkg"), "."])
    const bytes = fs.readFileSync(archive)
    const dataDir = tmp()
    const { fetchFn, seen } = fakeGitHub(bytes)
    const steps: string[] = []
    const opts = { dataDir, fetchFn, asset: assetOf(bytes), url: "https://github.com/x", onStep: (s: string) => steps.push(s) }
    const bin = await installRuntime(opts)
    expect(bin).toBe(path.join(runtimeDir(dataDir), name))
    expect(fs.existsSync(path.join(runtimeDir(dataDir), "lib.txt"))).toBe(true)
    expect(steps).toEqual(["downloading", "unpacking", "installed"])
    // The archive is not kept, and nothing half-done is left.
    expect(fs.readdirSync(path.join(dataDir, "runtimes")).sort()).toEqual(["downloads", `ollama-${OLLAMA_PIN.version}`])
    expect(fs.readdirSync(path.join(dataDir, "runtimes", "downloads"))).toEqual([])
    const before = seen.length
    expect(await installRuntime(opts)).toBe(bin)
    expect(seen.length).toBe(before)
  }, 60_000)

  it("refuses to install where Codehouse does not pin a build", async () => {
    await expect(installRuntime({ dataDir: tmp(), platform: "linux", arch: "x64" })).rejects.toThrow(/does not install Ollama/)
  })

  it("finds the program one folder down too", () => {
    const d = tmp()
    fs.mkdirSync(path.join(d, "inner"))
    fs.writeFileSync(path.join(d, "inner", "ollama"), "")
    expect(findBinary(d, "darwin")).toBe(path.join(d, "inner", "ollama"))
    expect(findBinary(d, "win32")).toBeUndefined()
  })
})

/** A stand-in for `ollama serve`: answers /api/version on OLLAMA_HOST, and /env with what it was given. */
const serveScript = (version: string) => `
const http = require("node:http")
const [host, port] = process.env.OLLAMA_HOST.split(":")
http.createServer((req, res) => {
  res.setHeader("content-type", "application/json")
  if (req.url === "/api/version") return res.end(JSON.stringify({ version: ${JSON.stringify(version)} }))
  if (req.url === "/env") return res.end(JSON.stringify({ host: process.env.OLLAMA_HOST, models: process.env.OLLAMA_MODELS }))
  res.statusCode = 404; res.end("{}")
}).listen(Number(port), host)
`

describe("running the runtime", () => {
  it("serves on 127.0.0.1 only, with its models in the data folder, and stops", async () => {
    const dataDir = tmp()
    const o = new ManagedOllama({ binary: "unused", dataDir, command: { command: process.execPath, args: ["-e", serveScript("0.40.22")] } })
    const states: string[] = []
    o.on("state", (s) => states.push(s))
    try {
      const url = await o.start()
      expect(new URL(url).hostname).toBe("127.0.0.1")
      const env = (await (await fetch(`${url}/env`)).json()) as { host: string; models: string }
      expect(env.host).toBe(`127.0.0.1:${new URL(url).port}`)
      expect(env.models).toBe(modelsDir(dataDir))
      expect(o.state).toBe("running")
    } finally {
      await o.stop()
    }
    expect(states).toEqual(["starting", "running", "stopped"])
  }, 30_000)

  it("stops a runtime older than 0.17.1 and says why", async () => {
    const o = new ManagedOllama({ binary: "unused", dataDir: tmp(), command: { command: process.execPath, args: ["-e", serveScript("0.16.0")] } })
    await expect(o.start()).rejects.toThrow(/older than 0\.17\.1/)
    expect(o.state).toBe("failed")
    expect(o.error).toMatch(/older than/)
  }, 30_000)

  it("waits long enough for Ollama to look for graphics cards before it answers", () => {
    // Measured on the owner's RTX 5000 Ada laptop: about 33 seconds from start to the first answer, every start.
    expect(READY_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000)
  })

  it("fails, never hangs, when the program cannot start", async () => {
    const o = new ManagedOllama({ binary: path.join(tmp(), "missing-ollama"), dataDir: tmp(), readyTimeoutMs: 5000 })
    await expect(o.start()).rejects.toThrow()
    expect(o.state).toBe("failed")
  }, 30_000)
})
