import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { conflictFiles, type Conflict } from "../src/conflict-check.js"
import { resolvePrompt, safeFile, threeWay } from "../src/conflict-views.js"

let repo: string
const git = (...args: string[]) =>
  execFileSync("git", args, {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" },
  })
const commit = (file: string, text: string, msg: string) => {
  fs.writeFileSync(path.join(repo, file), text)
  git("add", "-A")
  git("commit", "-q", "-m", msg)
}

beforeAll(() => {
  repo = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "codeh-3way-")))
  git("init", "-q", "-b", "main")
  commit("price.ts", "export const price = 10\n", "base")
  git("switch", "-q", "-c", "a")
  commit("price.ts", "export const price = 12\n", "a")
  commit("only-a.ts", "export const a = 1\n", "a adds")
  git("switch", "-q", "main")
  git("switch", "-q", "-c", "b")
  commit("price.ts", "export const price = 15\n", "b")
  git("switch", "-q", "main")
})
afterAll(() => fs.rmSync(repo, { recursive: true, force: true }))

describe("E-020: a predicted conflict, file by file", () => {
  it("reads the three versions from git's objects, touching nothing", async () => {
    const files = await conflictFiles(repo, "a", "b")
    expect(files).toEqual(["price.ts"])
    const c: Conflict = { repo, branch: "a", with: "b", files: files!, paths: [] }
    const before = git("status", "--porcelain")
    expect(await threeWay(c, "price.ts")).toEqual({
      file: "price.ts",
      base: "export const price = 10\n",
      ours: "export const price = 12\n",
      theirs: "export const price = 15\n",
    })
    expect(git("status", "--porcelain")).toBe(before)
    expect(git("rev-parse", "--abbrev-ref", "HEAD").trim()).toBe("main")
  })

  it("says which side lacks a file, and shows only a conflict's own files", async () => {
    const c: Conflict = { repo, branch: "a", with: "b", files: ["price.ts", "only-a.ts"], paths: [] }
    expect(await threeWay(c, "only-a.ts")).toMatchObject({ ours: "export const a = 1\n", missing: ["base", "theirs"] })
    expect(await threeWay({ ...c, files: ["price.ts"] }, "only-a.ts")).toEqual({ error: expect.stringContaining("not one this conflict is in") })
    for (const bad of ["../x", "/etc/passwd", "C:/x", "a//b", ""]) expect(safeFile(bad)).toBe(false)
  })

  it("asks the session to merge, resolve, run the tests and not commit", () => {
    const p = resolvePrompt({ branch: "a", with: "b", files: ["price.ts"] })
    expect(p).toContain("Merge b into a")
    expect(p).toContain("price.ts")
    expect(p).toContain("run the project's tests")
    expect(p).toContain("Do not commit until I say so.")
  })
})
