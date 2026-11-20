// T-133: a Nightly track from the same repository, product id and key: read from the nightly-channel release, each
// version's signature from its own release; Stable unchanged at releases/latest; switching looks again at once; and
// the release script puts every release on the channel, a nightly never made Latest.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { GitHubSource, type UpdateSource } from "../src/update/source.js"
import { UpdateService, type UpdateSettings } from "../src/update/service.js"
import { NIGHTLY_CHANNEL_TAG, nightlyChannel, TrackSource } from "../src/update/tracks.js"
import { isNightly, refreshNightlyChannel } from "../../../scripts/release-nightly.js"

const fakeGitHub = () => {
  const asked: string[] = []
  const fetchImpl = (async (u: URL | string) => {
    const url = String(u)
    asked.push(url.replace("http://gh.test/", ""))
    if (url.endsWith("/update.json")) return new Response(JSON.stringify({ format: 1, product: "gatehouse", version: "2.0.9" }), { status: 200 })
    if (url.endsWith("/update.sig")) return new Response("signature", { status: 200 })
    return new Response("", { status: 404 })
  }) as unknown as typeof fetch
  return { asked, fetchImpl }
}

describe("the update tracks (T-133)", () => {
  it("reads Stable at releases/latest as always, and Nightly at its channel with the signature from the version's own release", async () => {
    const s = fakeGitHub()
    await new GitHubSource({ repo: "o/r", base: "http://gh.test", fetchImpl: s.fetchImpl }).latest()
    expect(s.asked).toEqual(["o/r/releases/latest/download/update.json", "o/r/releases/download/v2.0.9/update.sig"])
    const n = fakeGitHub()
    await new GitHubSource({ repo: "o/r", base: "http://gh.test", fetchImpl: n.fetchImpl, channel: nightlyChannel }).latest()
    expect(n.asked).toEqual([`o/r/releases/download/${NIGHTLY_CHANNEL_TAG}/update.json`, "o/r/releases/download/v2.0.9/update.sig"])
  })

  it("uses whichever track is chosen, at each call", async () => {
    let track: "stable" | "nightly" = "stable"
    const used: string[] = []
    const fake = (name: string): UpdateSource => ({
      describe: () => name,
      latest: async () => (used.push(name), undefined),
      download: async () => void used.push(`${name} download`),
    })
    const src = new TrackSource(() => track, fake("stable"), fake("nightly"))
    await src.latest()
    track = "nightly"
    await src.latest()
    await src.download("1", "a", { size: 0, sha256: "" }, "f", () => undefined)
    expect(used).toEqual(["stable", "nightly", "nightly download"])
    expect(src.describe()).toBe("nightly (the Nightly track)")
  })

  it("saves the track, looks again at once on a change, and refuses one that is not a track", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-track-"))
    let settings: UpdateSettings = { checkEveryMinutes: 30, downloadInBackground: false, skipped: [] }
    let looks = 0
    const svc = new UpdateService({
      installDir: undefined,
      sourceVersion: "1.0.0-source",
      dir,
      source: { describe: () => "x", latest: async () => (looks++, undefined), download: async () => undefined },
      settings: () => settings,
      saveSettings: async (s) => {
        settings = s
      },
      audit: async () => undefined,
      log: () => undefined,
      firstCheckDelayMs: 3_600_000,
    })
    try {
      await svc.setSettings({ track: "nightly" })
      expect(settings.track).toBe("nightly")
      await new Promise((r) => setTimeout(r, 20))
      expect(looks).toBe(1)
      await svc.setSettings({ track: "nightly" })
      await new Promise((r) => setTimeout(r, 20))
      expect(looks).toBe(1)
      await expect(svc.setSettings({ track: "weekly" as never })).rejects.toThrow(/Stable or Nightly/)
    } finally {
      svc.stop()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("publishing to the Nightly track (T-133)", () => {
  it("makes the channel once (never Latest), puts each file on it, and checks them", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-nightly-"))
    const files = ["update.json", "update.sig"].map((f) => {
      fs.writeFileSync(path.join(dir, f), f)
      return path.join(dir, f)
    })
    const calls: string[][] = []
    let exists = false
    const run = (cmd: string, args: string[]) => {
      calls.push(args)
      if (args[1] === "view") return exists ? { status: 0, stdout: JSON.stringify({ assets: files.map((f) => ({ name: path.basename(f), size: fs.statSync(f).size })) }), stderr: "" } : { status: 1, stdout: "", stderr: "not found" }
      if (args[1] === "create") exists = true
      return { status: 0, stdout: "", stderr: "" }
    }
    try {
      refreshNightlyChannel(run, "o/r", files, "abc")
      const create = calls.find((a) => a[1] === "create")!
      expect(create).toEqual(expect.arrayContaining([NIGHTLY_CHANNEL_TAG, "--latest=false", "--prerelease"]))
      expect(calls.filter((a) => a[1] === "upload").map((a) => path.basename(a[3]!))).toEqual(["update.json", "update.sig"])
      calls.length = 0
      refreshNightlyChannel(run, "o/r", files, "abc")
      expect(calls.some((a) => a[1] === "create")).toBe(false)
      const broken = (cmd: string, args: string[]) => (args[1] === "view" ? { status: 0, stdout: JSON.stringify({ assets: [] }), stderr: "" } : { status: 0, stdout: "", stderr: "" })
      expect(() => refreshNightlyChannel(broken, "o/r", files, "abc")).toThrow(/do not match/)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
    expect(isNightly(["--nightly"])).toBe(true)
    expect(isNightly(["--skip-tests"])).toBe(false)
  })
})
