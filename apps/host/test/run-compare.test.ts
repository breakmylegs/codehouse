import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { compareRuns, inside, runFile, takeFile } from "../src/run-compare.js"

const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" }
let root: string
let repo: string
let a: string
let b: string
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env })
const write = (dir: string, file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
  fs.writeFileSync(path.join(dir, file), text)
}

beforeEach(() => {
  root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "codeh-runs-")))
  repo = path.join(root, "repo")
  a = path.join(root, "run-a")
  b = path.join(root, "run-b")
  fs.mkdirSync(repo)
  git(repo, "init", "-q", "-b", "main")
  write(repo, "src/price.ts", "export const price = 10\n")
  write(repo, "README.md", "# Shop\n")
  git(repo, "add", "-A")
  git(repo, "commit", "-q", "-m", "base")
  git(repo, "worktree", "add", "-q", "-b", "run-a", a)
  git(repo, "worktree", "add", "-q", "-b", "run-b", b)
  // Run A commits one change; run B changes the same file differently, uncommitted, and adds a file.
  write(a, "src/price.ts", "export const price = 12\n")
  git(a, "commit", "-q", "-am", "a")
  write(b, "src/price.ts", "export const price = 15\n")
  write(b, "src/tax.ts", "export const tax = 0.2\n")
  // And run B changes a file run A never touched, without committing it.
  write(b, "README.md", "# Shop, from run B\n")
})
afterEach(() => {
  for (const w of [a, b]) execFileSync("git", ["worktree", "remove", "--force", w], { cwd: repo, env, stdio: "ignore" })
  fs.rmSync(root, { recursive: true, force: true })
})

describe("E-033: two runs compared file by file", () => {
  it("lists every file either changed, committed or not, and how the two compare", async () => {
    expect(await compareRuns({ worktree: a, base: "main" }, { worktree: b, base: "main" })).toEqual([
      { path: "README.md", state: "different" },
      { path: "src/price.ts", state: "different" },
      { path: "src/tax.ts", state: "only-b" },
    ])
    expect(runFile(a, b, "src/price.ts")).toEqual({ a: "export const price = 12\n", b: "export const price = 15\n" })
  })

  it("takes a file from the other run into this one, and leaves the other as it is", async () => {
    expect(takeFile(b, a, "src/tax.ts")).toEqual({ ok: true })
    expect(fs.readFileSync(path.join(a, "src", "tax.ts"), "utf8")).toBe("export const tax = 0.2\n")
    expect(takeFile(b, a, "src/price.ts")).toEqual({ ok: true })
    expect(fs.readFileSync(path.join(a, "src", "price.ts"), "utf8")).toBe("export const price = 15\n")
    expect(fs.readFileSync(path.join(b, "src", "price.ts"), "utf8")).toBe("export const price = 15\n")
    expect(await compareRuns({ worktree: a, base: "main" }, { worktree: b, base: "main" })).toEqual([
      { path: "README.md", state: "different" },
      { path: "src/price.ts", state: "same" },
      { path: "src/tax.ts", state: "same" },
    ])
  })

  it("never reads or writes outside a run's worktree", () => {
    for (const bad of ["../repo/README.md", "/etc/passwd", "C:/Windows/win.ini", "src//x", ""]) {
      expect(inside(a, bad)).toBeUndefined()
      expect(takeFile(b, a, bad)).toMatchObject({ ok: false })
    }
    expect(takeFile(b, a, "src/missing.ts")).toEqual({ ok: false, error: "That file is not in the other run." })
    expect(takeFile(b, a, "src")).toMatchObject({ ok: false })
  })
})
