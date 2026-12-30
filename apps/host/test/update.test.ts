import crypto from "node:crypto"
import fs from "node:fs"
import http from "node:http"
import type { AddressInfo } from "node:net"
import os from "node:os"
import path from "node:path"
import zlib from "node:zlib"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { verifyRelease, MANIFEST_FORMAT, PRODUCT, signRelease } from "../src/update/manifest.js"
import {
  checkRoute,
  makeRelease,
  newReleaseKey,
  stampInstall,
  type LegacyRoute,
} from "../src/update/publish.js"
import {
  autoMaxWaitMs,
  DRAIN_CAP_MS,
  inWindow,
  OWN_FOLDER,
  UpdateService,
  parseResult,
  type UpdateSettings,
} from "../src/update/service.js"
import { GitHubSource, UPDATE_REPO, UpdateError } from "../src/update/source.js"
import { readInstalled, stageRelease } from "../src/update/stage.js"
import { extractZip, writeZip } from "../src/update/zip.js"
import {
  listFiles,
  MOVE_OVER_FILE,
  partOf,
  partTrees,
  treeHash,
  UPDATE_FILE,
  UPDATE_SIGNATURE,
} from "../src/update/tree.js"
import { compareVersions, isNewer, parseVersion } from "../src/update/version.js"

const key = newReleaseKey()
const other = newReleaseKey()
let root: string

beforeAll(() => {
  root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-update-")))
})
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

/** A packaged Codehouse folder in miniature: the three parts, with the variant in the files that change. */
function makeBuild(dir: string, v: { app: string; modules?: string; runtime?: string }): string {
  const put = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), text)
  }
  fs.rmSync(dir, { recursive: true, force: true })
  put("Codehouse.exe", `window ${v.app}`)
  put("Codehouse-Update.exe", `updater ${v.app}`)
  put("README.txt", "readme")
  put("app/apps/host/src/main.ts", `main ${v.app}`)
  put("app/policy/rules.yaml", "rules: shipped")
  put("app/policy/library/git.yaml", `library ${v.app}`)
  put("app/node_modules/pkg/index.js", `module ${v.modules ?? "m1"}`)
  put("app/node_modules/pkg/package.json", "{}")
  put("runtime/node.exe", `node ${v.runtime ?? "r1"}`)
  return dir
}

describe("versions", () => {
  it("orders releases by number, puts a -dev build before its release, and ignores +build", () => {
    expect(compareVersions("1.0.80", "1.0.79")).toBeGreaterThan(0)
    expect(compareVersions("1.0.100", "1.0.99")).toBeGreaterThan(0)
    expect(compareVersions("1.1.0", "1.0.999")).toBeGreaterThan(0)
    expect(isNewer("1.0.80", "1.0.80-dev")).toBe(true)
    expect(isNewer("1.0.80-dev", "1.0.80")).toBe(false)
    expect(compareVersions("1.0.80+local", "1.0.80")).toBe(0)
    expect(parseVersion("1.0")).toBeUndefined()
    expect(parseVersion("1.0.80; rm -rf")).toBeUndefined()
    expect(() => compareVersions("x", "1.0.0")).toThrow()
  })
})

describe("part hashes", () => {
  it("puts each file in one part and leaves the release files out", () => {
    expect(partOf("runtime/node.exe")).toBe("runtime")
    expect(partOf("app/node_modules/a/b.js")).toBe("modules")
    expect(partOf("app/apps/host/src/main.ts")).toBe("app")
    expect(partOf("Codehouse.exe")).toBe("app")
    expect(partOf("release.json")).toBeUndefined()
    expect(partOf(".codehouse-staged")).toBeUndefined()
  })

  it("changes with a file's content or name, not with listing order", async () => {
    const d = makeBuild(path.join(root, "hash"), { app: "a" })
    const files = await listFiles(d)
    const h = await treeHash(d, files)
    expect(await treeHash(d, [...files].reverse())).toBe(h)
    fs.writeFileSync(path.join(d, "README.txt"), "readme!")
    expect(await treeHash(d, files)).not.toBe(h)
    const t = await partTrees(d)
    expect(t.modules.files).toBe(2)
    expect(t.runtime.files).toBe(1)
    expect(t.app.files).toBe(6)
  })
})

describe("signed release descriptions", () => {
  const manifest = (extra: Record<string, unknown> = {}) =>
    Buffer.from(
      JSON.stringify({
        format: MANIFEST_FORMAT,
        product: PRODUCT,
        version: "1.0.5",
        notes: "n",
        parts: ["app", "modules", "runtime"].map((name) => ({
          name,
          tree: "a".repeat(64),
          files: 1,
          bytes: 1,
          archive: `codeh-1.0.5-${name}.zip`,
          size: 10,
          sha256: "b".repeat(64),
        })),
        ...extra,
      }),
    )

  it("trusts only the release key, and only the exact bytes it signed", () => {
    const bytes = manifest()
    expect(verifyRelease(bytes, signRelease(bytes, key.privatePem), [key.publicPem]).ok).toBe(true)
    expect(verifyRelease(bytes, signRelease(bytes, other.privatePem), [key.publicPem]).ok).toBe(
      false,
    )
    const tampered = Buffer.from(bytes.toString().replace("1.0.5", "1.0.6"))
    const r = verifyRelease(tampered, signRelease(bytes, key.privatePem), [key.publicPem])
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/not signed/) })
    expect(verifyRelease(bytes, "not base64 at all", [key.publicPem]).ok).toBe(false)
  })

  it("sends a release with a newer layout to the installer, and refuses one without downloads", () => {
    const newer = manifest({ format: MANIFEST_FORMAT + 1 })
    expect(verifyRelease(newer, signRelease(newer, key.privatePem), [key.publicPem])).toMatchObject(
      {
        ok: false,
        error: expect.stringMatching(/needs the installer/),
      },
    )
    const bare = Buffer.from(
      manifest()
        .toString()
        .replace(/"archive":"[^"]+",/g, ""),
    )
    expect(verifyRelease(bare, signRelease(bare, key.privatePem), [key.publicPem]).ok).toBe(false)
  })
})

/** A stand-in for github.com and its download host, on two local ports. */
interface FakeGitHub {
  base: string
  blob: string
  latest: string | undefined
  releases: Map<string, string>
  seen: Array<{ url: string; auth?: string }>
  tamper: Set<string>
  redirectAway: boolean
  close(): Promise<void>
}

async function fakeGitHub(token = "ghp_" + "t".repeat(36)): Promise<FakeGitHub> {
  const state = {
    latest: undefined as string | undefined,
    releases: new Map<string, string>(),
    seen: [] as Array<{ url: string; auth?: string }>,
    tamper: new Set<string>(),
    redirectAway: false,
  }
  const serveFile = (res: http.ServerResponse, ver: string, file: string) => {
    const dir = state.releases.get(ver)
    const p = dir && path.join(dir, file)
    if (!p || !fs.existsSync(p)) return void res.writeHead(404).end()
    let body = fs.readFileSync(p)
    if (state.tamper.has(file))
      body = Buffer.concat([
        body.subarray(0, body.length - 1),
        Buffer.from([body[body.length - 1]! ^ 1]),
      ])
    res.writeHead(200, { "content-length": body.length }).end(body)
  }
  const blobServer = http.createServer((req, res) => {
    state.seen.push({
      url: `blob:${req.url}`,
      ...(req.headers.authorization ? { auth: req.headers.authorization } : {}),
    })
    const m = /^\/blob\/v([^/]+)\/([^/]+)$/.exec(req.url ?? "")
    if (!m) return void res.writeHead(404).end()
    serveFile(res, m[1]!, m[2]!)
  })
  await new Promise<void>((r) => blobServer.listen(0, "127.0.0.1", () => r()))
  const blob = `http://127.0.0.1:${(blobServer.address() as AddressInfo).port}`
  const server = http.createServer((req, res) => {
    const url = req.url ?? ""
    state.seen.push({
      url,
      ...(req.headers.authorization ? { auth: req.headers.authorization } : {}),
    })
    let m = /^\/o\/r\/releases\/latest\/download\/([^/]+)$/.exec(url)
    if (m) {
      if (!state.latest) return void res.writeHead(404).end()
      return void res
        .writeHead(302, { location: `/o/r/releases/download/v${state.latest}/${m[1]}` })
        .end()
    }
    m = /^\/o\/r\/releases\/download\/v([^/]+)\/([^/]+)$/.exec(url)
    if (m) {
      const to = state.redirectAway ? "https://example.com/x" : `${blob}/blob/v${m[1]}/${m[2]}`
      return void res.writeHead(302, { location: to }).end()
    }
    const authed = req.headers.authorization === `Bearer ${token}`
    if (url === "/api/repos/o/r/releases/latest") {
      if (!authed || !state.latest) return void res.writeHead(404).end()
      const dir = state.releases.get(state.latest) as string
      const assets = fs.readdirSync(dir).map((name) => ({
        name,
        url: `${base}/api/repos/o/r/releases/assets/${state.latest}/${name}`,
      }))
      return void res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ tag_name: `v${state.latest}`, assets }))
    }
    m = /^\/api\/repos\/o\/r\/releases\/assets\/([^/]+)\/([^/]+)$/.exec(url)
    if (m) {
      if (!authed) return void res.writeHead(404).end()
      return void res.writeHead(302, { location: `${blob}/blob/v${m[1]}/${m[2]}` }).end()
    }
    res.writeHead(404).end()
  })
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const gh = Object.assign(state, {
    base,
    blob,
    close: async () => {
      await new Promise((r) => server.close(r))
      await new Promise((r) => blobServer.close(r))
    },
  })
  return gh as FakeGitHub
}

async function publish(
  gh: FakeGitHub,
  version: string,
  v: { app: string; modules?: string; runtime?: string },
) {
  const dir = makeBuild(path.join(root, `build-${version}`), v)
  const out = path.join(root, `out-${version}`)
  fs.rmSync(out, { recursive: true, force: true })
  const made = await makeRelease({
    dir,
    out,
    version,
    notes: `What is new in ${version}`,
    privateKeyPem: key.privatePem,
  })
  gh.releases.set(version, out)
  gh.latest = version
  return made
}

describe("fetching and staging a release", () => {
  let gh: FakeGitHub
  beforeAll(async () => {
    gh = await fakeGitHub()
  })
  afterAll(async () => gh.close())
  beforeEach(() => {
    gh.seen.length = 0
    gh.tamper.clear()
    gh.redirectAway = false
  })
  const source = (o: { token?: string } = {}) =>
    new GitHubSource({
      repo: "o/r",
      base: gh.base,
      testOrigins: [gh.blob],
      ...(o.token ? { token: () => o.token } : {}),
    })

  it("says there is nothing yet when the repository has no release", async () => {
    gh.latest = undefined
    expect(await source().latest()).toBeUndefined()
  })

  it("reads the newest release and its signature from the same release", async () => {
    await publish(gh, "1.0.2", { app: "a2" })
    const got = await source().latest()
    expect(got).toBeDefined()
    expect(verifyRelease(got!.bytes, got!.signature, [key.publicPem])).toMatchObject({
      ok: true,
      manifest: { version: "1.0.2" },
    })
    expect(gh.seen.map((s) => s.url)).toContain("/o/r/releases/download/v1.0.2/update.sig")
  })

  it("refuses a redirect that leaves GitHub", async () => {
    gh.redirectAway = true
    await expect(source().latest()).rejects.toThrow(/Refused to fetch from https:\/\/example.com/)
  })

  it("with a token, uses the API and never sends the token to the download host", async () => {
    const token = "ghp_" + "t".repeat(36)
    const got = await source({ token }).latest()
    expect(got).toBeDefined()
    const api = gh.seen.filter((s) => s.url.startsWith("/api/"))
    const blobs = gh.seen.filter((s) => s.url.startsWith("blob:"))
    expect(api.length).toBeGreaterThan(0)
    expect(api.every((s) => s.auth === `Bearer ${token}`)).toBe(true)
    expect(blobs.length).toBeGreaterThan(0)
    expect(blobs.some((s) => s.auth)).toBe(false)
  })

  it("refuses an archive whose bytes are not the ones signed, and leaves nothing behind", async () => {
    const made = await publish(gh, "1.0.3", { app: "a3" })
    const app = made.manifest.parts.find((p) => p.name === "app")!
    gh.tamper.add(app.archive!)
    const file = path.join(root, "dl-tampered.zip")
    await expect(
      source().download(
        "1.0.3",
        app.archive!,
        { size: app.size!, sha256: app.sha256! },
        file,
        () => undefined,
      ),
    ).rejects.toThrow(/does not match the signed release/)
    expect(fs.existsSync(file) || fs.existsSync(`${file}.part`)).toBe(false)
  })

  it("builds the new version beside the old one, downloading only the parts that changed", async () => {
    const installDir = makeBuild(path.join(root, "inst", "Codehouse"), { app: "a1" })
    await stampInstall(installDir, { version: "1.0.1" })
    const made = await publish(gh, "1.0.4", { app: "a4" })
    const got = await source().latest()
    const stagedDir = `${installDir}.next`
    const downloads: string[] = []
    const src = source()
    const spy = {
      ...src,
      describe: () => src.describe(),
      latest: () => src.latest(),
      download: (...a: Parameters<typeof src.download>) => (
        downloads.push(a[1]),
        src.download(...a)
      ),
    }
    await stageRelease({
      manifest: made.manifest,
      manifestBytes: got!.bytes,
      signature: got!.signature,
      installDir,
      stagedDir,
      downloadsDir: path.join(root, "downloads"),
      installed: readInstalled(installDir),
      source: spy,
    })
    expect(downloads).toEqual(["codeh-1.0.4-app.zip"])
    const trees = await partTrees(stagedDir)
    for (const p of made.manifest.parts) expect(trees[p.name].tree, p.name).toBe(p.tree)
    expect(fs.readFileSync(path.join(stagedDir, "app/apps/host/src/main.ts"), "utf8")).toBe(
      "main a4",
    )
    expect(fs.readFileSync(path.join(stagedDir, "release.json"))).toEqual(got!.bytes)
    expect(fs.readFileSync(path.join(stagedDir, ".codehouse-staged"), "utf8")).toBe("1.0.4")
    // The running version is untouched.
    expect(fs.readFileSync(path.join(installDir, "app/apps/host/src/main.ts"), "utf8")).toBe(
      "main a1",
    )
    // Unchanged parts are the very same files (hard links), so nothing new is written or scanned.
    for (const rel of ["app/node_modules/pkg/index.js", "runtime/node.exe"]) {
      const a = fs.statSync(path.join(installDir, rel), { bigint: true })
      const b = fs.statSync(path.join(stagedDir, rel), { bigint: true })
      expect(b.ino, rel).toBe(a.ino)
      expect(Number(b.nlink), rel).toBeGreaterThanOrEqual(2)
    }
  })

  it("downloads a part again when the copy on disk no longer matches its hash", async () => {
    const installDir = makeBuild(path.join(root, "inst2", "Codehouse"), { app: "a1" })
    await stampInstall(installDir, { version: "1.0.1" })
    fs.writeFileSync(path.join(installDir, "app/node_modules/pkg/index.js"), "changed on disk")
    const made = await publish(gh, "1.0.5", { app: "a5" })
    const got = await source().latest()
    const downloads: string[] = []
    const src = source()
    await stageRelease({
      manifest: made.manifest,
      manifestBytes: got!.bytes,
      signature: got!.signature,
      installDir,
      stagedDir: `${installDir}.next`,
      downloadsDir: path.join(root, "downloads2"),
      installed: readInstalled(installDir),
      source: {
        describe: () => "",
        latest: () => src.latest(),
        download: (...a) => (downloads.push(a[1]), src.download(...a)),
      },
    })
    expect(downloads.sort()).toEqual(["codeh-1.0.5-app.zip", "codeh-1.0.5-modules.zip"])
    expect(
      fs.readFileSync(path.join(`${installDir}.next`, "app/node_modules/pkg/index.js"), "utf8"),
    ).toBe("module m1")
  })

  it("refuses an archive that would write outside its part or outside the folder", async () => {
    const zip = (name: string, entries: string[]) => {
      const out = path.join(root, name)
      fs.writeFileSync(out, rawZip(entries.map((e) => ({ name: e, data: Buffer.from("x") }))))
      return out
    }
    const dest = path.join(root, "unpack-bad", "Codehouse.next")
    for (const bad of [
      "../escape.txt",
      "app/../../escape.txt",
      "C:/escape.txt",
      ["app", "..", "x.txt"].join(String.fromCharCode(92)),
      "release.json",
    ]) {
      await expect(
        extractZip(zip("bad.zip", ["README.txt", bad]), dest, "app", { files: 9, bytes: 99 }),
        bad,
      ).rejects.toThrow(/may not write/)
      expect(fs.existsSync(dest), "nothing is written when any name is refused").toBe(false)
    }
    await expect(
      extractZip(zip("wrong-part.zip", ["app/apps/host/src/main.ts"]), dest, "modules", {
        files: 9,
        bytes: 99,
      }),
    ).rejects.toThrow(/may not write/)
    expect(
      await extractZip(
        zip("fine.zip", ["app/node_modules/pkg/index.js", "app/node_modules/pkg/package.json"]),
        dest,
        "modules",
        { files: 2, bytes: 2 },
      ),
    ).toBe(2)
  })

  it("refuses an archive that holds more files or bytes than the signed release says", async () => {
    const out = path.join(root, "bomb.zip")
    fs.writeFileSync(
      out,
      rawZip([
        { name: "app/a.txt", data: Buffer.alloc(5000) },
        { name: "app/b.txt", data: Buffer.from("b") },
      ]),
    )
    const dest = path.join(root, "unpack-bomb")
    await expect(extractZip(out, dest, "app", { files: 1, bytes: 10_000 })).rejects.toThrow(
      /more than the signed release/,
    )
    await expect(extractZip(out, dest, "app", { files: 2, bytes: 100 })).rejects.toThrow(
      /more than the signed release/,
    )
    expect(fs.existsSync(dest)).toBe(false)
  })

  it("keeps file names in any script, with spaces and brackets, exactly, through a zip", async () => {
    const src = path.join(root, "names")
    const names = [
      "app/snow ☃/index.html",
      "app/[...]/a .md",
      "app/日本語/файл.txt",
      "app/plain.txt",
    ]
    for (const n of names) {
      fs.mkdirSync(path.dirname(path.join(src, n)), { recursive: true })
      fs.writeFileSync(path.join(src, n), n)
    }
    const rels = await listFiles(src)
    const zip = path.join(root, "names.zip")
    await writeZip(zip, src, rels)
    const dest = path.join(root, "names-out")
    expect(await extractZip(zip, dest, "app", { files: 4, bytes: 1000 })).toBe(4)
    expect(await listFiles(dest)).toEqual(rels)
    expect(await treeHash(dest, rels)).toBe(await treeHash(src, rels))
  })

  it("never follows a link while listing a folder", async () => {
    const d = path.join(root, "links")
    fs.mkdirSync(path.join(d, "app", "real"), { recursive: true })
    fs.writeFileSync(path.join(d, "app", "real", "f.txt"), "f")
    fs.mkdirSync(path.join(d, "app", "node_modules", "@gatehouse"), { recursive: true })
    fs.symlinkSync(
      path.join(d, "app", "real"),
      path.join(d, "app", "node_modules", "@gatehouse", "x"),
      "junction",
    )
    expect(await listFiles(d)).toEqual(["app/real/f.txt"])
  })
})

describe("the update service", () => {
  let gh: FakeGitHub
  let n = 0
  beforeAll(async () => {
    gh = await fakeGitHub()
  })
  afterAll(async () => gh.close())

  function service(o: { installed?: string | false; settings?: Partial<UpdateSettings>; rehearse?: (staged: string) => Promise<{ state: "passed" | "failed" | "skipped"; why: string }>; quiet?: () => boolean; drain?: (capMs: number, signal?: AbortSignal) => Promise<Record<string, unknown>>; undrain?: () => void; handoverWatchdogMs?: number; now?: () => Date } = {}) {
    const base = path.join(root, `svc${n++}`)
    const installDir = path.join(base, "Programs", "Codehouse")
    if (o.installed !== false) makeBuild(installDir, { app: "a1" })
    let settings: UpdateSettings = {
      checkEveryMinutes: 30,
      downloadInBackground: false,
      skipped: [],
      ...o.settings,
    }
    const audited: Array<{ event: string; input: Record<string, unknown> }> = []
    const make = async () => {
      if (o.installed !== false) await stampInstall(installDir, { version: o.installed ?? "1.0.1" })
      const svc = new UpdateService({
        installDir: o.installed === false ? undefined : installDir,
        sourceVersion: "1.0.0-source",
        dir: path.join(base, "data", "updates"),
        source: new GitHubSource({ repo: "o/r", base: gh.base, testOrigins: [gh.blob] }),
        keys: [key.publicPem],
        settings: () => settings,
        saveSettings: async (s) => {
          settings = s
        },
        audit: async (event, input) => {
          audited.push({ event, input })
        },
        log: () => undefined,
        firstCheckDelayMs: 3_600_000,
        ...(o.rehearse ? { rehearse: o.rehearse } : {}),
        ...(o.quiet ? { quiet: o.quiet } : {}),
        ...(o.drain ? { drain: o.drain } : {}),
        ...(o.undrain ? { undrain: o.undrain } : {}),
        ...(o.handoverWatchdogMs ? { handoverWatchdogMs: o.handoverWatchdogMs } : {}),
        ...(o.now ? { now: o.now } : {}),
      })
      return svc
    }
    return {
      make,
      installDir,
      dir: path.join(base, "data", "updates"),
      audited,
      settings: () => settings,
    }
  }

  it("finds a newer release, offers it, and stops offering it once skipped", async () => {
    await publish(gh, "1.0.6", { app: "a6" })
    const s = service()
    const svc = await s.make()
    const st = await svc.check()
    expect(st).toMatchObject({
      current: "1.0.1",
      kind: "release",
      canInstall: true,
      available: true,
      latest: { version: "1.0.6", notes: "What is new in 1.0.6" },
    })
    expect((await svc.skip("1.0.6")).available).toBe(false)
    expect(s.settings().skipped).toEqual(["1.0.6"])
    expect(s.audited.map((a) => a.event)).toContain("update_skipped")
    expect((await svc.unskip("1.0.6")).available).toBe(true)
  })

  it("never offers an older or equal version, and reports a failed check without throwing", async () => {
    const s = service({ installed: "1.0.6" })
    const svc = await s.make()
    expect((await svc.check()).available).toBe(false)
    gh.redirectAway = true
    const st = await svc.check()
    gh.redirectAway = false
    expect(st.checkError).toMatch(/Refused to fetch/)
    expect(st.available).toBe(false)
  })

  it("FI-015: installs by itself only when switched on, inside its window and when nothing is working, and gives up after a failed rehearsal", async () => {
    await publish(gh, "1.0.6", { app: "a6" })
    let quiet = false
    let now = new Date(2026, 11, 28, 12, 0)
    let rehearsal: "passed" | "failed" = "failed"
    const s = service({
      settings: { autoInstall: true, autoWindow: { start: "02:00", end: "06:00" } },
      quiet: () => quiet,
      now: () => now,
      rehearse: async () => ({ state: rehearsal, why: rehearsal === "failed" ? "it did not start" : "it started" }),
    })
    const svc = await s.make()
    const ready = new Promise<void>((r) => svc.on("status", (st) => st.phase === "ready" && r()))
    // Switched on, it downloads without "download in the background".
    await svc.check()
    await ready
    let handed = 0
    svc.on("apply", () => void handed++)
    expect(await svc.autoInstallNow()).toBe("outside-window")
    now = new Date(2026, 11, 28, 3, 0)
    // FI-022 (R-312): first a notice, 5 minutes ahead; then, at the mark, the first quiet moment.
    expect(await svc.autoInstallNow()).toBe("notice")
    expect(svc.status().autoNotice).toEqual({ version: "1.0.6", dueAt: new Date(2026, 11, 28, 3, 5).toISOString() })
    expect(await svc.autoInstallNow()).toBe("waiting")
    now = new Date(2026, 11, 28, 3, 5)
    expect(await svc.autoInstallNow()).toBe("busy")
    quiet = true
    // A failed rehearsal keeps this version and is not tried by itself again.
    expect(await svc.autoInstallNow()).toBe("gave-up")
    expect(handed).toBe(0)
    rehearsal = "passed"
    expect(await svc.autoInstallNow()).toBe("gave-up")
    expect(s.audited.map((a) => a.event)).toEqual(expect.arrayContaining(["update_auto_install", "update_auto_install_stopped"]))
    // Off: nothing, whatever else holds.
    await svc.setSettings({ autoInstall: false })
    expect(await svc.autoInstallNow()).toBe("off")
    expect(s.audited.map((a) => a.event)).toContain("update_auto_off")
    expect(inWindow(new Date(2026, 0, 1, 23, 30), { start: "22:00", end: "06:00" })).toBe(true)
    expect(inWindow(new Date(2026, 0, 1, 12, 0), { start: "22:00", end: "06:00" })).toBe(false)
  })

  // N34 (Everworld R-406, owner FI-113): with sessions always working, the update still installs within the longest wait:
  // first the running tool calls are drained, then Codehouse switches. A drained update that fails lifts the hold.
  it("N34: always-busy sessions hold an update only for the longest wait, then it drains and installs", async () => {
    await publish(gh, "1.0.6", { app: "a6" })
    let now = new Date(2026, 11, 30, 9, 0)
    const drains: number[] = []
    let undrained = 0
    const s = service({
      settings: { autoInstall: true },
      quiet: () => false,
      drain: async (cap) => (drains.push(cap), { sessions: 2, cut: 0 }),
      undrain: () => void undrained++,
      now: () => now,
      rehearse: async () => ({ state: "passed", why: "it started" }),
    })
    const svc = await s.make()
    const ready = new Promise<void>((r) => svc.on("status", (st) => st.phase === "ready" && r()))
    await svc.check()
    if (svc.status().phase !== "ready") await ready
    expect(await svc.autoInstallNow()).toBe("notice")
    // At the mark and for the 10 minutes after it (the default), busy sessions hold it, and nothing is drained.
    now = new Date(2026, 11, 30, 9, 5)
    expect(await svc.autoInstallNow()).toBe("busy")
    now = new Date(2026, 11, 30, 9, 14)
    expect(await svc.autoInstallNow()).toBe("busy")
    expect(drains).toEqual([])
    // Past it, the running calls are drained (up to two minutes), and it installs.
    now = new Date(2026, 11, 30, 9, 15)
    const handed = new Promise<void>((r) => svc.on("apply", () => r()))
    expect(await svc.autoInstallNow()).toBe("installing")
    await handed
    expect(drains).toEqual([DRAIN_CAP_MS])
    expect(undrained).toBe(0)
    expect(s.audited.find((a) => a.event === "update_auto_install")?.input).toMatchObject({ to: "1.0.6", overBusy: true, drained: { sessions: 2 } })
    // The longest wait is a setting.
    expect(autoMaxWaitMs({ checkEveryMinutes: 30, skipped: [], downloadInBackground: true, autoMaxWaitMinutes: 3 })).toBe(180_000)
  })

  // REV-024 (QA-006): one run at a time; only the run that set the hold lifts it; a failed drain, a stalled handover and a
  // person's Cancel all lift it.
  async function drainReady(o: Parameters<typeof service>[0]) {
    await publish(gh, "1.0.6", { app: "a6" })
    let now = new Date(2026, 11, 30, 9, 0)
    const s = service({ settings: { autoInstall: true, autoMaxWaitMinutes: 1 }, quiet: () => false, now: () => now, rehearse: async () => ({ state: "passed", why: "it started" }), ...o })
    const svc = await s.make()
    const ready = new Promise<void>((r) => svc.on("status", (st) => st.phase === "ready" && r()))
    await svc.check()
    if (svc.status().phase !== "ready") await ready
    expect(await svc.autoInstallNow()).toBe("notice")
    now = new Date(2026, 11, 30, 9, 7)
    return { s, svc }
  }

  it("REV-024 M1: a look that comes round during a drain does nothing; there is one drain and one apply", async () => {
    let drains = 0
    let release: () => void = () => undefined
    const { svc } = await drainReady({ drain: async () => (drains++, await new Promise<void>((r) => (release = r)), {}), undrain: () => undefined })
    let applies = 0
    svc.on("apply", () => void applies++)
    const first = svc.autoInstallNow()
    await new Promise((r) => setTimeout(r, 20))
    expect(await svc.autoInstallNow()).toBe("draining")
    expect(await svc.autoInstallNow()).toBe("draining")
    release()
    expect(await first).toBe("installing")
    expect(drains).toBe(1)
    expect(applies).toBe(1)
  })

  it("REV-024 M2: a drain that fails lifts the hold, and a handover that stalls is lifted by the watchdog", async () => {
    let undrained = 0
    const failing = await drainReady({ drain: async () => Promise.reject(new Error("drain broke")), undrain: () => void undrained++ })
    await expect(failing.svc.autoInstallNow()).rejects.toThrow(/drain broke/)
    expect(undrained).toBe(1)

    let lifted = 0
    const stalled = await drainReady({ drain: async () => ({}), undrain: () => void lifted++, handoverWatchdogMs: 50 })
    expect(await stalled.svc.autoInstallNow()).toBe("installing")
    expect(lifted).toBe(0)
    await new Promise((r) => setTimeout(r, 150))
    expect(lifted).toBe(1)
    expect(stalled.s.audited.map((a) => a.event)).toContain("update_handover_stalled")
  })

  it("REV-024 L1: Cancel during a drain stops it, and the hold is lifted", async () => {
    let undrained = 0
    const { s, svc } = await drainReady({
      drain: (_cap, signal) => new Promise((r) => signal!.addEventListener("abort", () => r({}))),
      undrain: () => void undrained++,
    })
    const run = svc.autoInstallNow()
    await new Promise((r) => setTimeout(r, 20))
    await svc.autoCancel()
    expect(await run).toBe("cancelled")
    expect(undrained).toBe(1)
    expect(s.audited.map((a) => a.event)).toContain("update_auto_drain_stopped")
  })

  it("N34: a drained update that does not go ahead lets the sessions make tool calls again", async () => {
    await publish(gh, "1.0.6", { app: "a6" })
    let now = new Date(2026, 11, 30, 9, 0)
    let undrained = 0
    const s = service({
      settings: { autoInstall: true, autoMaxWaitMinutes: 1 },
      quiet: () => false,
      drain: async () => ({ sessions: 1 }),
      undrain: () => void undrained++,
      now: () => now,
      rehearse: async () => ({ state: "failed", why: "it did not start" }),
    })
    const svc = await s.make()
    const ready = new Promise<void>((r) => svc.on("status", (st) => st.phase === "ready" && r()))
    await svc.check()
    if (svc.status().phase !== "ready") await ready
    expect(await svc.autoInstallNow()).toBe("notice")
    now = new Date(2026, 11, 30, 9, 6)
    expect(await svc.autoInstallNow()).toBe("gave-up")
    expect(undrained).toBe(1)
  })

  it("FI-015 and FI-022: after its notice, Later puts it off an hour, Cancel drops this version, and a passing one is switched to", async () => {
    await publish(gh, "1.0.6", { app: "a6" })
    let now = new Date(2026, 11, 28, 14, 0)
    const s = service({ settings: { autoInstall: true }, quiet: () => true, now: () => now, rehearse: async () => ({ state: "passed", why: "it started" }) })
    const svc = await s.make()
    const ready = new Promise<void>((r) => svc.on("status", (st) => st.phase === "ready" && r()))
    await svc.check()
    await ready
    expect(await svc.autoInstallNow()).toBe("notice")
    // Later: an hour from now.
    expect((await svc.autoLater()).autoNotice?.dueAt).toBe(new Date(2026, 11, 28, 15, 0).toISOString())
    now = new Date(2026, 11, 28, 14, 30)
    expect(await svc.autoInstallNow()).toBe("waiting")
    // Cancel: not this version, by itself.
    expect((await svc.autoCancel()).autoNotice).toBeUndefined()
    now = new Date(2026, 11, 28, 16, 0)
    expect(await svc.autoInstallNow()).toBe("cancelled")
    expect(s.audited.map((a) => a.event)).toEqual(expect.arrayContaining(["update_auto_notice", "update_auto_later", "update_auto_cancel"]))
    // A fresh service (as after a restart) gives a new notice, and switches at its mark.
    const again = await s.make()
    const ready2 = new Promise<void>((r) => again.on("status", (st) => st.phase === "ready" && r()))
    await again.check()
    if (again.status().phase !== "ready") await ready2
    expect(await again.autoInstallNow()).toBe("notice")
    now = new Date(2026, 11, 28, 16, 5)
    const handed = new Promise<void>((r) => again.on("apply", () => r()))
    expect(await again.autoInstallNow()).toBe("installing")
    await handed
    expect(s.audited.find((a) => a.event === "update_auto_install")?.input).toMatchObject({ from: "1.0.1", to: "1.0.6" })
  })

  it("from the source folder it can look but not install", async () => {
    const svc = await service({ installed: false }).make()
    const st = await svc.check()
    expect(st).toMatchObject({ kind: "source", canInstall: false, current: "1.0.0-source" })
    await expect(svc.prepare("1.0.6")).rejects.toThrow(/source folder/)
  })

  it("E-098: stays on this version when the new one's rehearsal fails, and switches only when you choose to anyway", async () => {
    await publish(gh, "1.0.6", { app: "a6" })
    const seen: string[] = []
    const s = service({
      settings: { downloadInBackground: true },
      rehearse: async (staged) => {
        seen.push(staged)
        return { state: "failed", why: "policy: rules.local.yaml is not valid YAML" }
      },
    })
    const svc = await s.make()
    const ready = new Promise<void>((r) => svc.on("status", (st) => st.phase === "ready" && r()))
    await svc.check()
    await ready
    let handed = false
    svc.on("apply", () => {
      handed = true
    })
    await expect(svc.apply("1.0.6")).rejects.toThrow(/stays on 1\.0\.1: the rehearsal of 1\.0\.6 failed \(policy: rules\.local\.yaml is not valid YAML\)/)
    expect(handed).toBe(false)
    expect(seen).toEqual([`${s.installDir}.next`])
    expect(svc.status()).toMatchObject({ phase: "ready", ready: "1.0.6", rehearsal: { version: "1.0.6", state: "failed" } })
    // Update now meets the same failure, and the version stays ready.
    await svc.install("1.0.6").catch(() => undefined)
    expect(handed).toBe(false)
    expect(svc.status().phase).toBe("ready")
    await svc.apply("1.0.6", true)
    expect(handed).toBe(true)
    expect(s.audited.map((a) => a.event)).toEqual(expect.arrayContaining(["update_rehearsed", "update_switched_anyway"]))
  })

  it("E-098: Update now, chosen before the version is ready, keeps it ready when the rehearsal fails", async () => {
    await publish(gh, "1.0.6", { app: "a6" })
    const s = service({ rehearse: async () => ({ state: "failed", why: "canaries: floor" }) })
    const svc = await s.make()
    let handed = false
    svc.on("apply", () => {
      handed = true
    })
    await svc.check()
    const settled = new Promise<void>((r) => svc.on("status", (st) => st.phase !== "preparing" && /stays on|failed/.test(st.error ?? "") && r()))
    await svc.install("1.0.6")
    await settled
    expect(handed).toBe(false)
    expect(svc.status()).toMatchObject({ phase: "ready", ready: "1.0.6", error: expect.stringMatching(/stays on 1\.0\.1/) })
  })

  it("E-098: switches when the rehearsal passes, or when the release predates rehearsals", async () => {
    await publish(gh, "1.0.6", { app: "a6" })
    for (const state of ["passed", "skipped"] as const) {
      const s = service({ settings: { downloadInBackground: true }, rehearse: async () => ({ state, why: state }) })
      const svc = await s.make()
      const ready = new Promise<void>((r) => svc.on("status", (st) => st.phase === "ready" && r()))
      await svc.check()
      await ready
      const handed = new Promise<boolean>((r) => svc.once("apply", () => r(true)))
      await svc.apply("1.0.6")
      expect(await handed).toBe(true)
    }
  })

  it("prepares in the background when allowed, then hands over to Codehouse-Update.exe with a plan", async () => {
    const s = service({ settings: { downloadInBackground: true } })
    const svc = await s.make()
    const ready = new Promise<void>((r) => svc.on("status", (st) => st.phase === "ready" && r()))
    await svc.check()
    await ready
    expect(svc.status()).toMatchObject({ phase: "ready", ready: "1.0.6" })
    await expect(svc.apply("1.0.5")).rejects.toThrow(/not ready/)
    const handed = new Promise<{ updater: string; plan: string }>((r) => svc.once("apply", r))
    await svc.apply("1.0.6")
    const { updater, plan } = await handed
    expect(fs.readFileSync(updater, "utf8")).toBe("updater a6")
    const text = fs.readFileSync(plan, "utf8")
    expect(text).toContain("mode=apply")
    expect(text).toContain(`install=${s.installDir}`)
    expect(text).toContain(`candidate=${s.installDir}.next`)
    expect(text).toContain(`previous=${s.installDir}.previous`)
    expect(text).toContain("from=1.0.1")
    expect(text).toContain("to=1.0.6")
    expect(svc.status().phase).toBe("applying")
    expect(s.audited.map((a) => a.event)).toEqual(
      expect.arrayContaining(["update_downloaded", "update_started"]),
    )
  })

  it("keeps Update now itself: it prepares the version and switches as soon as it is ready", async () => {
    const s = service()
    const svc = await s.make()
    await svc.check()
    const handed = new Promise<{ plan: string }>((r) => svc.once("apply", r))
    const st = await svc.install("1.0.6")
    // Said before the new version is ready, with nothing more for the screen to do.
    expect(st.applyWhenReady).toBe("1.0.6")
    const { plan } = await handed
    expect(fs.readFileSync(plan, "utf8")).toContain("to=1.0.6")
    expect(svc.status()).toMatchObject({ phase: "applying" })
    expect(svc.status().applyWhenReady).toBeUndefined()
  })

  it("switches at once when Update now comes for a version that is already ready", async () => {
    const s = service({ settings: { downloadInBackground: true } })
    const svc = await s.make()
    const ready = new Promise<void>((r) => svc.on("status", (x) => x.phase === "ready" && r()))
    await svc.check()
    await ready
    const handed = new Promise<{ plan: string }>((r) => svc.once("apply", r))
    await svc.install("1.0.6")
    expect(fs.readFileSync((await handed).plan, "utf8")).toContain("to=1.0.6")
  })

  it("records that it started even if its folder has gone, and never stops Codehouse over it", async () => {
    const s = service({ installed: "1.0.6" })
    const svc = await s.make()
    fs.rmSync(s.dir, { recursive: true, force: true })
    expect(() => svc.markStarted(42)).not.toThrow()
    expect(JSON.parse(fs.readFileSync(path.join(s.dir, "started.json"), "utf8"))).toMatchObject({
      version: "1.0.6",
    })
  })

  it("goes back to the kept version, and skips the one it leaves", async () => {
    const s = service({ installed: "1.0.6" })
    makeBuild(`${s.installDir}.previous`, { app: "a1" })
    await stampInstall(`${s.installDir}.previous`, { version: "1.0.1" })
    const svc = await s.make()
    expect(svc.status().previous).toBe("1.0.1")
    const handed = new Promise<{ plan: string }>((r) => svc.once("apply", r))
    await svc.rollback()
    const text = fs.readFileSync((await handed).plan, "utf8")
    expect(text).toContain("mode=rollback")
    expect(text).toContain("to=1.0.1")
    expect(s.settings().skipped).toContain("1.0.6")
  })

  it("reads what Codehouse-Update.exe reported, and skips a version that would not start", async () => {
    const s = service({ installed: "1.0.1" })
    fs.mkdirSync(s.dir, { recursive: true })
    fs.writeFileSync(
      path.join(s.dir, "result.txt"),
      "ok=false\r\nmode=apply\r\nfrom=1.0.1\r\nto=1.0.6\r\nreason=It did not start within 240 seconds.\r\n",
    )
    const svc = await s.make()
    await new Promise((r) => setTimeout(r, 20))
    expect(svc.status().lastResult).toMatchObject({
      ok: false,
      to: "1.0.6",
      reason: expect.stringMatching(/did not start/),
    })
    expect(s.settings().skipped).toContain("1.0.6")
    expect(s.audited.map((a) => a.event)).toContain("update_failed")
    expect(fs.existsSync(path.join(s.dir, "result.txt"))).toBe(false)
    expect(svc.dismissResult().lastResult).toBeUndefined()
  })

  it("checks on the chosen interval, or never", async () => {
    const s = service()
    const svc = await s.make()
    svc.start()
    expect(svc.status().nextCheck).toBeDefined()
    await svc.setSettings({ checkEveryMinutes: 0 })
    expect(svc.status().nextCheck).toBeUndefined()
    await svc.setSettings({ checkEveryMinutes: 15 })
    const next = Date.parse(svc.status().nextCheck as string)
    expect(next - Date.now()).toBeGreaterThan(14 * 60_000)
    await expect(svc.setSettings({ checkEveryMinutes: 7 })).rejects.toBeInstanceOf(UpdateError)
    svc.stop()
  })

  it("says it started, so Codehouse-Update.exe knows the new version works", async () => {
    const s = service({ installed: "1.0.6" })
    const svc = await s.make()
    svc.markStarted(1234)
    expect(JSON.parse(fs.readFileSync(path.join(s.dir, "started.json"), "utf8"))).toMatchObject({
      version: "1.0.6",
      pid: 1234,
    })
  })
})

describe("the names every installed copy finds its updates by", () => {
  it("never change with a rename", () => {
    // Changing any of these strands every copy already installed (owner, 2 Nov: "We cant have a breaking change
    // ever"). A rename changes the names people see; these stay. Copies from before them are served by update routes.
    expect(PRODUCT).toBe("gatehouse")
    expect(UPDATE_FILE).toBe("update.json")
    expect(UPDATE_SIGNATURE).toBe("update.sig")
    expect(UPDATE_REPO).toBe("breakmylegs/gatehouse")
  })
})

describe("update routes for installs made before a rename", () => {
  // A route with made-up names: the real ones are kept out of the repository.
  const route: LegacyRoute = {
    manifest: "old.json",
    signature: "old.sig",
    product: "oldname",
    aliases: { "Codehouse.exe": ["Oldname.exe"], "Codehouse-Update.exe": ["Oldname-Update.exe"] },
  }
  async function release(version: string, routes = [route]) {
    const dir = makeBuild(path.join(root, `route-build-${version}`), { app: version })
    const out = path.join(root, `route-out-${version}`)
    fs.rmSync(out, { recursive: true, force: true })
    const setup = path.join(root, `Codehouse-Setup-${version}.exe`)
    fs.writeFileSync(setup, `installer ${version}`)
    const made = await makeRelease({
      dir,
      out,
      version,
      notes: "n",
      privateKeyPem: key.privatePem,
      installer: setup,
      routes,
    })
    return { dir, out, made, setup }
  }

  it("publish this version's update, and one in each old route's own format, both naming the installer", async () => {
    const { out, made, setup } = await release("2.1.10")
    const read = (f: string) => fs.readFileSync(path.join(out, f))
    const sig = (f: string) => read(f).toString("utf8")
    expect(verifyRelease(read("update.json"), sig("update.sig"), [key.publicPem])).toMatchObject({
      ok: true,
      manifest: { product: PRODUCT, version: "2.1.10" },
    })
    // An old install reads only its own product: this version's description is not one, the route's is.
    expect(
      verifyRelease(read("update.json"), sig("update.sig"), [key.publicPem], "oldname").ok,
    ).toBe(false)
    const old = verifyRelease(read("old.json"), sig("old.sig"), [key.publicPem], "oldname")
    expect(old).toMatchObject({ ok: true, manifest: { product: "oldname", version: "2.1.10" } })
    expect(verifyRelease(read("old.json"), sig("old.sig"), [key.publicPem]).ok).toBe(false)
    const installer = {
      name: path.basename(setup),
      size: fs.statSync(setup).size,
      sha256: crypto.createHash("sha256").update(fs.readFileSync(setup)).digest("hex"),
    }
    expect(made.manifest.installer).toEqual(installer)
    expect(made.routes[0]!.installer).toEqual(installer)
    // The large parts are shared; only the app part is the route's own.
    const part = (m: { parts: Array<{ name: string; archive?: string }> }, n: string) =>
      m.parts.find((p) => p.name === n)!.archive
    expect(part(made.routes[0]!, "modules")).toBe(part(made.manifest, "modules"))
    expect(part(made.routes[0]!, "app")).toBe("codeh-2.1.10-route1-app.zip")
    expect(made.files.map((f) => path.basename(f))).toEqual(
      expect.arrayContaining([
        "update.json",
        "update.sig",
        "old.json",
        "old.sig",
        "codeh-2.1.10-route1-app.zip",
      ]),
    )
  })

  it("give an old install the programs under the names it starts, and the note to move, all signed", async () => {
    const { dir, made } = await release("2.1.11")
    const gh = await fakeGitHub()
    try {
      const out = path.join(root, "route-out-2.1.11")
      gh.releases.set("2.1.11", out)
      gh.latest = "2.1.11"
      // What an old install does: stage the route's description, which checks every part against its signed tree.
      const installDir = makeBuild(path.join(root, "old-install", "Oldname"), { app: "old" })
      await stampInstall(installDir, { version: "1.0.170" })
      const bytes = fs.readFileSync(path.join(out, "old.json"))
      await stageRelease({
        manifest: made.routes[0]!,
        manifestBytes: bytes,
        signature: fs.readFileSync(path.join(out, "old.sig"), "utf8"),
        installDir,
        stagedDir: `${installDir}.next`,
        downloadsDir: path.join(root, "old-install", "downloads"),
        installed: readInstalled(installDir),
        source: new GitHubSource({ repo: "o/r", base: gh.base, testOrigins: [gh.blob] }),
      })
      const staged = `${installDir}.next`
      for (const [from, names] of Object.entries(route.aliases))
        for (const n of names)
          expect(fs.readFileSync(path.join(staged, n)), n).toEqual(
            fs.readFileSync(path.join(dir, from)),
          )
      expect(fs.existsSync(path.join(staged, MOVE_OVER_FILE))).toBe(true)
      // This version's own update has neither.
      expect(fs.existsSync(path.join(dir, MOVE_OVER_FILE))).toBe(false)
      expect(fs.existsSync(path.join(dir, "Oldname.exe"))).toBe(false)
    } finally {
      await gh.close()
    }
  })

  it("refuse a route that could overwrite a release file, use this product, or copy outside the folder", () => {
    for (const bad of [
      { ...route, manifest: UPDATE_FILE },
      { ...route, signature: UPDATE_SIGNATURE },
      { ...route, product: PRODUCT },
      { ...route, manifest: "../x.json" },
      { ...route, aliases: { "Codehouse.exe": ["..\\Oldname.exe"] } },
      { ...route, aliases: { "Codehouse.exe": ["Oldname.dll"] } },
    ])
      expect(() => checkRoute(bad), JSON.stringify(bad)).toThrow()
    expect(() => checkRoute(route)).not.toThrow()
  })
})

describe("moving a copy that arrived by an old route into its own folder", () => {
  let gh: FakeGitHub
  beforeAll(async () => {
    gh = await fakeGitHub()
  })
  afterAll(async () => gh.close())

  async function arrived(o: { installer?: boolean; drops?: number } = {}) {
    const base = fs.mkdtempSync(path.join(root, "moved-"))
    const dir = makeBuild(path.join(base, "build"), { app: "a9" })
    const out = path.join(base, "out")
    const setup = path.join(base, "Codehouse-Setup.exe")
    fs.writeFileSync(setup, "installer 2.1.20")
    await makeRelease({
      dir,
      out,
      version: "2.1.20",
      notes: "n",
      privateKeyPem: key.privatePem,
      ...(o.installer === false ? {} : { installer: setup }),
    })
    fs.copyFileSync(setup, path.join(out, "Codehouse-Setup.exe"))
    gh.releases.set("2.1.20", out)
    gh.latest = "2.1.20"
    // The copy as an old install's updater left it: in the old folder, with the note to move.
    const installDir = makeBuild(path.join(base, "Programs", "Oldname"), { app: "a8" })
    await stampInstall(installDir, { version: "2.1.19" })
    fs.writeFileSync(path.join(installDir, MOVE_OVER_FILE), "{}")
    const audited: string[] = []
    const real = new GitHubSource({ repo: "o/r", base: gh.base, testOrigins: [gh.blob] })
    let drops = o.drops ?? 0
    const svc = new UpdateService({
      installDir,
      sourceVersion: "0.0.0",
      dir: path.join(base, "data", "updates"),
      // A connection that drops the first downloads, as fetch reports it.
      source: {
        describe: () => real.describe(),
        latest: () => real.latest(),
        download: async (...a) => {
          if (drops-- > 0) throw new TypeError("terminated")
          return real.download(...a)
        },
      },
      keys: [key.publicPem],
      settings: () => ({ checkEveryMinutes: 30, downloadInBackground: false, skipped: [] }),
      saveSettings: async () => undefined,
      audit: async (event) => void audited.push(event),
      log: () => undefined,
      firstCheckDelayMs: 3_600_000,
    })
    return { svc, installDir, base, audited, updates: path.join(base, "data", "updates") }
  }

  it("downloads the checked installer and hands over to Codehouse-Update.exe to run it, into the Codehouse folder", async () => {
    const a = await arrived()
    expect(a.svc.status().moveOver).toEqual({ phase: "waiting" })
    const handed = new Promise<{ updater: string; plan: string }>((r) => a.svc.once("apply", r))
    await a.svc.check()
    const { updater, plan } = await handed
    const text = fs.readFileSync(plan, "utf8")
    expect(text).toContain("mode=moveover")
    expect(text).toContain(`install=${a.installDir}`)
    expect(text).toContain(`target=${path.join(a.base, "Programs", OWN_FOLDER)}`)
    expect(text).toContain("to=2.1.20")
    const setup = /setup=(.+)\r\n/.exec(text)![1]!
    expect(setup.startsWith(a.updates + path.sep)).toBe(true)
    expect(fs.readFileSync(setup, "utf8")).toBe("installer 2.1.20")
    // The updater runs from Codehouse's own folder, not the one the installer will remove.
    expect(path.dirname(updater)).toBe(a.updates)
    expect(a.svc.status().moveOver).toEqual({ phase: "applying" })
    expect(a.audited).toContain("update_move_over_started")
  })

  it("refuses an installer that does not match the signed description", async () => {
    const a = await arrived()
    gh.tamper.add("Codehouse-Setup.exe")
    try {
      let handed = false
      a.svc.once("apply", () => (handed = true))
      await a.svc.check()
      await new Promise((r) => setTimeout(r, 200))
      expect(handed).toBe(false)
      expect(a.svc.status().moveOver).toMatchObject({ phase: "failed" })
    } finally {
      gh.tamper.delete("Codehouse-Setup.exe")
    }
  })

  it("after a failed move it waits for you, so a problem cannot close Codehouse over and over", async () => {
    const a = await arrived()
    fs.mkdirSync(a.updates, { recursive: true })
    fs.writeFileSync(
      path.join(a.updates, "result.txt"),
      "ok=false\r\nmode=moveover\r\nfrom=2.1.19\r\nto=2.1.20\r\nreason=The installer stopped (exit code 7).\r\n",
    )
    const again = await (async () => {
      const b = new UpdateService({
        installDir: a.installDir,
        sourceVersion: "0.0.0",
        dir: a.updates,
        source: new GitHubSource({ repo: "o/r", base: gh.base, testOrigins: [gh.blob] }),
        keys: [key.publicPem],
        settings: () => ({ checkEveryMinutes: 30, downloadInBackground: false, skipped: [] }),
        saveSettings: async () => undefined,
        audit: async () => undefined,
        log: () => undefined,
        firstCheckDelayMs: 3_600_000,
      })
      return b
    })()
    expect(again.status().moveOver).toMatchObject({
      phase: "failed",
      error: expect.stringMatching(/exit code 7/),
    })
    let handed = false
    again.once("apply", () => (handed = true))
    await again.check()
    expect(handed).toBe(false)
    // Finish the move tries once more, on your word.
    const go = new Promise((r) => again.once("apply", r))
    await again.moveOver()
    await go
    expect(again.status().moveOver).toEqual({ phase: "applying" })
  })

  it("tries a dropped download of the installer again", async () => {
    const a = await arrived({ drops: 1 })
    const handed = new Promise((r) => a.svc.once("apply", r))
    await a.svc.check()
    await handed
    expect(a.svc.status().moveOver).toEqual({ phase: "applying" })
  }, 20_000)

  it("says so when the newest release has no installer to move with", async () => {
    const a = await arrived({ installer: false })
    await a.svc.check()
    await new Promise((r) => setTimeout(r, 50))
    expect(a.svc.status().moveOver).toMatchObject({
      phase: "failed",
      error: expect.stringMatching(/no installer/),
    })
  })
})

describe("the result file", () => {
  it("reads key=value lines and ignores anything else", () => {
    expect(parseResult("ok=true\nmode=apply\nfrom=1.0.1\nto=1.0.2\nnoise\n")).toEqual({
      ok: true,
      mode: "apply",
      from: "1.0.1",
      to: "1.0.2",
    })
    expect(parseResult("").ok).toBe(false)
  })
})

/** A zip written byte by byte (stored, no compression), so a test can hold names no zip tool would write. */
function rawZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const parts: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8")
    const crc = zlib.crc32(e.data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(e.data.length, 18)
    local.writeUInt32LE(e.data.length, 22)
    local.writeUInt16LE(name.length, 26)
    parts.push(local, name, e.data)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    c.writeUInt16LE(20, 4)
    c.writeUInt16LE(20, 6)
    c.writeUInt32LE(crc, 16)
    c.writeUInt32LE(e.data.length, 20)
    c.writeUInt32LE(e.data.length, 24)
    c.writeUInt16LE(name.length, 28)
    c.writeUInt32LE(offset, 42)
    central.push(c, name)
    offset += 30 + name.length + e.data.length
  }
  const cd = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, cd, end])
}
