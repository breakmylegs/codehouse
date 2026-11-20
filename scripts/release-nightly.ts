// T-133: the Nightly track. Every Windows release, stable or nightly, puts its update.json and update.sig on the release
// tagged NIGHTLY_CHANNEL_TAG too (made the first time, never Latest), so a copy on the Nightly track always finds the
// newest of either. A nightly release itself is published as usual but never made Latest, so Stable copies, which read
// releases/latest, never see it. Each version's signature and parts stay on its own release (v<version>).
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { NIGHTLY_CHANNEL_TAG } from "../apps/host/src/update/tracks.js"

export type Ran = { status: number | null; stdout: string; stderr: string }
export type Run = (cmd: string, args: string[]) => Ran

/** Whether `ship` was asked for a nightly release. */
export const isNightly = (args: string[]): boolean => args.includes("--nightly")

const sha256 = (f: string) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex")

/** The files whose copy on the release is missing or of another size (GitHub gives sizes, and a digest when it has one). */
export function mismatched(files: string[], assets: Array<{ name: string; size: number; digest?: string }>): string[] {
  return files
    .filter((f) => {
      const a = assets.find((x) => x.name === path.basename(f))
      if (!a || a.size !== fs.statSync(f).size) return true
      return a.digest !== undefined && a.digest !== `sha256:${sha256(f)}`
    })
    .map((f) => path.basename(f))
}

/** Puts update.json and update.sig on the nightly channel, made (never Latest) the first time. Throws when it cannot. */
export function refreshNightlyChannel(run: Run, repo: string, files: string[], target: string): void {
  const view = (): Ran => run("gh", ["release", "view", NIGHTLY_CHANNEL_TAG, "--repo", repo, "--json", "isDraft,assets"])
  if (view().status !== 0) {
    const made = run("gh", [
      "release", "create", NIGHTLY_CHANNEL_TAG, "--repo", repo, "--latest=false", "--prerelease", "--target", target,
      "--title", "Codehouse: the Nightly track",
      "--notes", "Codehouse copies on the Nightly track check this release for their updates. Releases are tagged v<version>.",
    ])
    if (made.status !== 0) throw new Error(`The ${NIGHTLY_CHANNEL_TAG} release could not be made: ${made.stderr.trim()}`)
  }
  for (const f of files) {
    const up = run("gh", ["release", "upload", NIGHTLY_CHANNEL_TAG, f, "--repo", repo, "--clobber"])
    if (up.status !== 0) throw new Error(`${path.basename(f)} could not be put on ${NIGHTLY_CHANNEL_TAG}: ${up.stderr.trim()}`)
  }
  const after = view()
  const bad = after.status === 0 ? mismatched(files, (JSON.parse(after.stdout) as { assets: [] }).assets) : files.map((f) => path.basename(f))
  if (bad.length) throw new Error(`On ${NIGHTLY_CHANNEL_TAG} these do not match the ones here: ${bad.join(", ")}.`)
}
