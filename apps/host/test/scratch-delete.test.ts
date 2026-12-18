// R-34 (18 Dec): a session deletes a whole folder only when it is plainly its own scratch: in the temporary folder, or
// made by the session inside its own folder; never a project, workspace folder, repository, tracked files or a link.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { checkScratch, removeScratch } from "../src/scratch-delete.js"

let base: string
let tmp: string
let cwd: string
let home: string
let root: string
const untracked = async () => false

beforeEach(() => {
  base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-scratch-")))
  root = path.join(base, "dev")
  cwd = path.join(root, "proj")
  tmp = path.join(base, "tmp")
  home = path.join(base, "home")
  for (const d of [cwd, tmp, home]) fs.mkdirSync(d, { recursive: true })
})
afterEach(() => fs.rmSync(base, { recursive: true, force: true }))

const ctx = (o: { startedAt?: number; tracked?: (d: string) => Promise<boolean> } = {}) => ({
  cwd,
  roots: [root],
  startedAt: o.startedAt ?? Date.now() - 60_000,
  tmp,
  home,
  tracked: o.tracked ?? untracked,
})
function tree(dir: string) {
  fs.mkdirSync(path.join(dir, "node_modules", "x"), { recursive: true })
  fs.writeFileSync(path.join(dir, "a.txt"), "hello")
  fs.writeFileSync(path.join(dir, "node_modules", "x", "b.js"), "x".repeat(1000))
}

describe("which folders are a session's scratch", () => {
  it("one in the temporary folder, counted, then deleted", async () => {
    const d = path.join(tmp, "work")
    tree(d)
    const c = await checkScratch(d, ctx())
    expect(c).toMatchObject({ ok: true, target: { files: 2, bytes: 1005, because: "temp" } })
    expect(await removeScratch(d)).toEqual({ ok: true })
    expect(fs.existsSync(d)).toBe(false)
  })

  it("one the session made in its own folder, but not one older than the session", async () => {
    const d = path.join(cwd, "docs-pack-work")
    tree(d)
    expect(await checkScratch(d, ctx())).toMatchObject({ ok: true, target: { because: "made-by-session" } })
    expect(await checkScratch(d, ctx({ startedAt: Date.now() + 60_000 }))).toMatchObject({ ok: false, why: expect.stringMatching(/did not make/) })
  })

  it("never the project, a workspace folder, anything above them, the profile or the temporary folder itself", async () => {
    for (const d of [cwd, root, base, home, tmp]) {
      const c = await checkScratch(d, ctx())
      expect(c.ok, d).toBe(false)
    }
    expect(await checkScratch(path.parse(base).root, ctx())).toMatchObject({ ok: false, why: "That is a whole drive." })
  })

  it("never a folder holding a git repository, or files git tracks", async () => {
    const d = path.join(cwd, "copy")
    tree(d)
    fs.mkdirSync(path.join(d, "node_modules", "x", ".git"))
    expect(await checkScratch(d, ctx())).toMatchObject({ ok: false, why: expect.stringMatching(/git repository/) })
    fs.rmSync(path.join(d, "node_modules", "x", ".git"), { recursive: true })
    expect(await checkScratch(d, ctx({ tracked: async () => true }))).toMatchObject({ ok: false, why: expect.stringMatching(/git tracks/) })
  })

  it("never a link or junction, nor a folder outside the temporary folder and its own", async () => {
    const real = path.join(tmp, "real")
    tree(real)
    const link = path.join(cwd, "link")
    fs.symlinkSync(real, link, "junction")
    expect(await checkScratch(link, ctx())).toMatchObject({ ok: false, why: expect.stringMatching(/link or junction/) })
    expect(fs.existsSync(path.join(real, "a.txt"))).toBe(true)
    const elsewhere = path.join(root, "other-project", "build")
    tree(elsewhere)
    expect(await checkScratch(elsewhere, ctx())).toMatchObject({ ok: false, why: expect.stringMatching(/Only a folder/) })
    expect(await checkScratch("relative/path", ctx())).toMatchObject({ ok: false })
    expect(await checkScratch(path.join(tmp, "missing"), ctx())).toMatchObject({ ok: false, why: "There is no such folder." })
  })
})
