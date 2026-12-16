/**
 * ADR 0091: Codehouse downloads and runs a private Ollama when you choose it. The version is pinned here with the
 * SHA-256 of each platform's archive, as dependencies are pinned in the lockfile, and a newer one arrives only with a
 * Codehouse update. The archive is refused unless it matches; it is unpacked into Codehouse's data folder with the
 * system's own tar (Windows 10 and later, and the Mac, have one that reads zip and tgz), so no administrator rights,
 * nothing in Program Files and no new dependency; and `ollama serve` listens on 127.0.0.1 only, on a free port, with
 * its models in the data folder. Everything `local-runtime.ts` checks still applies to it.
 */
import crypto from "node:crypto"
import { spawn, type ChildProcess } from "node:child_process"
import { EventEmitter } from "node:events"
import fs from "node:fs"
import path from "node:path"
import { sanitiseEnv } from "@gatehouse/shared"
import { freePort } from "../approver-process.js"
import { atLeast, OLLAMA_MIN_VERSION } from "./local-runtime.js"

export interface PinnedAsset {
  name: string
  sha256: string
  size: number
}

/** The Ollama release Codehouse installs. Taken from the release's own sha256sum.txt (v0.40.22, 5 Dec 2026). */
export const OLLAMA_PIN = {
  version: "0.40.22",
  assets: {
    "win32-x64": {
      name: "ollama-windows-amd64.zip",
      sha256: "8c07d3b7cdc20d8d5a5e129b44f2001e1bd55a06623c448ddcfa91673103f0a8",
      size: 1_770_695_005,
    },
    darwin: {
      name: "ollama-darwin.tgz",
      sha256: "52d17a0e4611b998c30aab437361a93503e0a9d0c9dc89e8f7eec21794aaa042",
      size: 193_525_367,
    },
  },
} as const satisfies { version: string; assets: Record<string, PinnedAsset> }

export class RuntimeError extends Error {}

/** The archive for this computer, or undefined where Codehouse does not install Ollama itself. */
export function assetFor(platform: string = process.platform, arch: string = process.arch): PinnedAsset | undefined {
  if (platform === "win32" && arch === "x64") return OLLAMA_PIN.assets["win32-x64"]
  if (platform === "darwin") return OLLAMA_PIN.assets.darwin
  return undefined
}

export const releaseUrl = (version: string, name: string): string =>
  `https://github.com/ollama/ollama/releases/download/v${version}/${name}`

/** Where a release's files may come from: GitHub and its download hosts, over HTTPS. */
export const isReleaseHost = (u: URL): boolean =>
  u.protocol === "https:" && (u.hostname === "github.com" || u.hostname.endsWith(".githubusercontent.com"))

export const runtimeDir = (dataDir: string, version: string = OLLAMA_PIN.version): string =>
  path.join(dataDir, "runtimes", `ollama-${version}`)
export const modelsDir = (dataDir: string): string => path.join(dataDir, "runtimes", "ollama-models")

const IDLE_MS = 60_000

export interface DownloadOptions {
  fetchFn?: typeof fetch
  /** Tests only: a stand-in for GitHub. Every hop, redirects included, must pass it. */
  allowed?: (u: URL) => boolean
  onBytes?: (n: number) => void
  signal?: AbortSignal
  idleMs?: number
}

/**
 * Downloads a file, checking every redirect against the allowed hosts, the declared size and the SHA-256 as it
 * streams. Only a file that matches is moved into place; anything else is deleted and refused.
 */
export async function downloadVerified(url: string, file: string, expect: PinnedAsset, o: DownloadOptions = {}): Promise<void> {
  const fetchFn = o.fetchFn ?? fetch
  const allowed = o.allowed ?? isReleaseHost
  const idleMs = o.idleMs ?? IDLE_MS
  const ctl = new AbortController()
  const stop = () => ctl.abort()
  o.signal?.addEventListener("abort", stop, { once: true })
  let idle = setTimeout(stop, idleMs)
  const tmp = `${file}.part`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  try {
    let u = new URL(url)
    let res: Response | undefined
    for (let hop = 0; hop < 6 && !res; hop++) {
      if (!allowed(u)) throw new RuntimeError(`Refused to download from ${u.origin}: not Ollama's release on GitHub.`)
      const r = await fetchFn(u, { headers: { "user-agent": "Codehouse" }, redirect: "manual", signal: ctl.signal })
      if ([301, 302, 303, 307, 308].includes(r.status)) {
        const loc = r.headers.get("location")
        if (!loc) throw new RuntimeError("The download sent a redirect without an address.")
        u = new URL(loc, u)
        continue
      }
      res = r
    }
    if (!res) throw new RuntimeError("Too many redirects while downloading.")
    if (!res.ok || !res.body) throw new RuntimeError(`Downloading ${expect.name} failed: the server answered ${res.status}.`)
    const declared = Number(res.headers.get("content-length") ?? "NaN")
    if (Number.isFinite(declared) && declared !== expect.size)
      throw new RuntimeError(`${expect.name} is not the size Codehouse expects. It was refused.`)
    const h = crypto.createHash("sha256")
    const out = fs.createWriteStream(tmp)
    let n = 0
    try {
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        clearTimeout(idle)
        idle = setTimeout(stop, idleMs)
        n += chunk.length
        if (n > expect.size) throw new RuntimeError(`${expect.name} is larger than Codehouse expects. It was refused.`)
        h.update(chunk)
        if (!out.write(chunk)) await new Promise<void>((r) => out.once("drain", () => r()))
        o.onBytes?.(chunk.length)
      }
    } finally {
      await new Promise<void>((r) => out.end(r))
    }
    if (n !== expect.size || h.digest("hex") !== expect.sha256)
      throw new RuntimeError(`${expect.name} does not match the copy Codehouse pins. It was refused.`)
    fs.renameSync(tmp, file)
  } catch (e) {
    fs.rmSync(tmp, { force: true })
    if (ctl.signal.aborted && !(e instanceof RuntimeError))
      throw new RuntimeError(o.signal?.aborted ? "The download was stopped." : `Downloading ${expect.name} stalled and was stopped.`)
    throw e
  } finally {
    clearTimeout(idle)
    o.signal?.removeEventListener("abort", stop)
  }
}

export type RunFn = (command: string, args: string[]) => Promise<{ code: number | null; stderr: string }>

const runProcess: RunFn = (command, args) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { shell: false, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] })
    let stderr = ""
    child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString("utf8")).slice(-4000)))
    child.on("error", (e) => resolve({ code: null, stderr: e.message }))
    child.on("close", (code) => resolve({ code, stderr }))
  })

/** The system's own tar, by its full path so nothing earlier on PATH can stand in for it. */
export function tarCommand(platform: string = process.platform, env: NodeJS.ProcessEnv = process.env): string {
  return platform === "win32" ? path.join(env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "/usr/bin/tar"
}

/** Unpacks into `dest.part`, then moves it into place, so a half-unpacked runtime is never used. */
export async function unpack(archive: string, dest: string, o: { platform?: string; run?: RunFn } = {}): Promise<void> {
  const part = `${dest}.part`
  fs.rmSync(part, { recursive: true, force: true })
  fs.mkdirSync(part, { recursive: true })
  // bsdtar and the Mac's tar refuse absolute names and ".." unless told otherwise, so nothing lands outside `part`.
  const r = await (o.run ?? runProcess)(tarCommand(o.platform), ["-xf", archive, "-C", part])
  if (r.code !== 0) {
    fs.rmSync(part, { recursive: true, force: true })
    throw new RuntimeError(`Unpacking the runtime failed: ${r.stderr.trim().slice(0, 300) || `tar ended with ${r.code}`}.`)
  }
  fs.rmSync(dest, { recursive: true, force: true })
  fs.renameSync(part, dest)
}

/** Ollama's program in an unpacked runtime: at the top, or one folder down. */
export function findBinary(dir: string, platform: string = process.platform): string | undefined {
  const name = platform === "win32" ? "ollama.exe" : "ollama"
  const top = path.join(dir, name)
  if (isFile(top)) return top
  if (!fs.existsSync(dir)) return undefined
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue
    const inner = path.join(dir, e.name, name)
    if (isFile(inner)) return inner
  }
  return undefined
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile()
  } catch {
    return false
  }
}

export interface InstallOptions extends DownloadOptions {
  dataDir: string
  platform?: string
  arch?: string
  run?: RunFn
  /** Tests only: where the archive comes from, and what it must match in place of the pinned one. */
  url?: string
  asset?: PinnedAsset
  onStep?: (step: "downloading" | "unpacking" | "installed") => void
}

/** Downloads, checks and unpacks the pinned runtime, unless it is already there. Returns Ollama's program. */
export async function installRuntime(o: InstallOptions): Promise<string> {
  const platform = o.platform ?? process.platform
  const pinned = assetFor(platform, o.arch ?? process.arch)
  if (!pinned) throw new RuntimeError("Codehouse does not install Ollama on this kind of computer.")
  const asset = o.asset ?? pinned
  const dir = runtimeDir(o.dataDir)
  const have = findBinary(dir, platform)
  if (have) return have
  const archive = path.join(o.dataDir, "runtimes", "downloads", asset.name)
  try {
    o.onStep?.("downloading")
    await downloadVerified(o.url ?? releaseUrl(OLLAMA_PIN.version, asset.name), archive, asset, o)
    o.onStep?.("unpacking")
    await unpack(archive, dir, { platform, ...(o.run ? { run: o.run } : {}) })
  } finally {
    fs.rmSync(archive, { force: true })
  }
  const bin = findBinary(dir, platform)
  if (!bin) {
    fs.rmSync(dir, { recursive: true, force: true })
    throw new RuntimeError("The runtime unpacked without Ollama's program in it, so it was removed.")
  }
  if (platform !== "win32") fs.chmodSync(bin, 0o755)
  o.onStep?.("installed")
  return bin
}

export type ServeState = "stopped" | "starting" | "running" | "failed"

/**
 * How long a start may take before it counts as failed. Ollama listens at once but answers only after it has looked
 * for graphics cards: about 28 seconds on every start on an RTX 5000 Ada laptop (16 Dec 2026, first and warm starts
 * alike), so 30 seconds was too tight. Two minutes leaves room for a slower computer.
 */
export const READY_TIMEOUT_MS = 120_000

export interface ManagedOllamaOptions {
  binary: string
  dataDir: string
  /** Tests: a fixed port; otherwise one the system has just said is free. */
  port?: number
  readyTimeoutMs?: number
  fetchFn?: typeof fetch
  /** Tests only: the program and arguments started instead of `binary serve`. */
  command?: { command: string; args: string[] }
  onLog?: (line: string) => void
}

/**
 * Runs `ollama serve` on 127.0.0.1 only. Ready when it answers /api/version with 0.17.1 or newer; a runtime that
 * does not is stopped. It is not restarted after a crash: its state says failed, and you start it again.
 */
export class ManagedOllama extends EventEmitter<{ state: [ServeState] }> {
  readonly #o: ManagedOllamaOptions
  #child: ChildProcess | undefined
  #state: ServeState = "stopped"
  #port = 0
  #error: string | undefined

  constructor(o: ManagedOllamaOptions) {
    super()
    this.#o = o
  }

  get state(): ServeState {
    return this.#state
  }
  get error(): string | undefined {
    return this.#error
  }
  /** The address the runtime settings use while it runs. */
  get url(): string {
    return `http://127.0.0.1:${this.#port}`
  }

  #set(s: ServeState): void {
    this.#state = s
    this.emit("state", s)
  }

  async start(): Promise<string> {
    if (this.#state === "running" || this.#state === "starting") return this.url
    this.#error = undefined
    this.#set("starting")
    this.#port = this.#o.port ?? (await freePort())
    const models = modelsDir(this.#o.dataDir)
    fs.mkdirSync(models, { recursive: true })
    const env = {
      ...sanitiseEnv(process.env),
      OLLAMA_HOST: `127.0.0.1:${this.#port}`,
      OLLAMA_MODELS: models,
    }
    const cmd = this.#o.command ?? { command: this.#o.binary, args: ["serve"] }
    const child = spawn(cmd.command, cmd.args, { env, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] })
    this.#child = child
    const log = (d: Buffer) => d.toString("utf8").split(/\r?\n/).filter(Boolean).forEach((l) => this.#o.onLog?.(l))
    child.stdout?.on("data", log)
    child.stderr?.on("data", log)
    child.on("exit", (code) => {
      if (this.#child !== child) return
      this.#child = undefined
      if (this.#state !== "stopped") {
        this.#error = `The runtime stopped (exit ${code ?? "signal"}).`
        this.#set("failed")
      }
    })
    child.on("error", (e) => {
      this.#error = e.message
    })
    try {
      await this.#ready()
    } catch (e) {
      await this.stop()
      this.#error = (e as Error).message
      this.#set("failed")
      throw e
    }
    this.#set("running")
    return this.url
  }

  async #ready(): Promise<void> {
    const until = Date.now() + (this.#o.readyTimeoutMs ?? READY_TIMEOUT_MS)
    const fetchFn = this.#o.fetchFn ?? fetch
    while (Date.now() < until) {
      if (!this.#child) throw new RuntimeError(this.#error ?? "The runtime stopped while starting.")
      try {
        const res = await fetchFn(`${this.url}/api/version`, { redirect: "error", signal: AbortSignal.timeout(2000) })
        if (res.ok) {
          const v = ((await res.json()) as { version?: unknown }).version
          if (typeof v !== "string" || !atLeast(v, OLLAMA_MIN_VERSION))
            throw new RuntimeError(`The runtime reports version ${String(v)}, older than ${OLLAMA_MIN_VERSION}.`)
          return
        }
      } catch (e) {
        if (e instanceof RuntimeError) throw e
      }
      await new Promise((r) => setTimeout(r, 250))
    }
    throw new RuntimeError("The runtime did not answer in time.")
  }

  async stop(): Promise<void> {
    const child = this.#child
    this.#child = undefined
    if (child && child.exitCode === null && child.signalCode === null) {
      await new Promise<void>((resolve) => {
        child.once("exit", () => resolve())
        child.kill()
        setTimeout(() => {
          if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL")
        }, 4000).unref()
      })
    }
    this.#set("stopped")
  }
}
