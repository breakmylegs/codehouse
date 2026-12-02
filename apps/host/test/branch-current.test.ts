import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { behindLine, branchState, refreshBranch, safeBranch } from "../src/branch-current.js"
import type { ActionRequest, ActionResult } from "../src/codehouse-action.js"

const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com", GIT_EDITOR: "true" }
let root: string
let repo: string
let wt: string
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env })
const commit = (cwd: string, file: string, text: string) => {
  fs.writeFileSync(path.join(cwd, file), text)
  git(cwd, "add", "-A")
  git(cwd, "commit", "-q", "-m", file)
}
const head = (cwd: string) => git(cwd, "rev-parse", "HEAD").trim()

/** Stands in for a Codehouse action: runs the command for real, or refuses it; records what was asked. */
function actor(refuse: (c: string) => boolean = () => false) {
  const asked: string[] = []
  const act = async (r: ActionRequest): Promise<ActionResult> => {
    asked.push(r.command)
    if (refuse(r.command)) return { ran: false, refused: "a person said no", exitCode: null, output: "", timedOut: false, killed: false, ms: 0 }
    const p = spawnSync(r.command, { cwd: r.cwd, shell: true, encoding: "utf8", env })
    return { ran: true, exitCode: p.status, output: `${p.stdout}${p.stderr}`, timedOut: false, killed: false, ms: 1 }
  }
  return { act, asked }
}

beforeEach(() => {
  root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "codeh-current-")))
  repo = path.join(root, "repo")
  wt = path.join(root, "wt")
  fs.mkdirSync(repo)
  git(repo, "init", "-q", "-b", "main")
  commit(repo, "a.txt", "one\n")
  git(repo, "worktree", "add", "-q", "-b", "feature", wt)
  commit(wt, "feature.txt", "mine\n")
  commit(repo, "b.txt", "two\n")
})
afterEach(() => {
  spawnSync("git", ["worktree", "remove", "--force", wt], { cwd: repo })
  fs.rmSync(root, { recursive: true, force: true })
})

const run = (o: Partial<Parameters<typeof refreshBranch>[0]> & { act: Parameters<typeof refreshBranch>[0]["act"] }) =>
  refreshBranch({ worktree: wt, base: "main", sessionId: "s", project: "repo", level: "medium", ...o })

describe("E-024: keeping a worktree's branch current", () => {
  it("says how far behind and whether it is clean", async () => {
    const s = await branchState(wt, "main")
    expect(s).toEqual({ branch: "feature", base: "main", behind: 1, ahead: 1, clean: true })
    expect(behindLine(s!)).toMatch(/^This worktree's branch feature is 1 commit behind main\./)
    fs.writeFileSync(path.join(wt, "wip.txt"), "x")
    expect((await branchState(wt, "main"))?.clean).toBe(false)
    expect(await branchState(wt, "--exec=evil")).toBeUndefined()
    // Git allows a branch named with a character a shell reads as "and then": it is never put in a command.
    git(repo, "branch", "odd;name")
    expect(await branchState(wt, "odd;name")).toBeUndefined()
    for (const bad of ["-x", "a b", "a;b", "a..b", ""]) expect(safeBranch(bad)).toBe(false)
  })

  it("rebases it and runs the tests, each as an action", async () => {
    const { act, asked } = actor()
    const r = await run({ tests: "git log -1 --format=%s", act })
    expect(r.outcome).toBe("rebased")
    expect(asked).toEqual(["git rebase main", "git log -1 --format=%s"])
    expect((await branchState(wt, "main"))?.behind).toBe(0)
    expect(fs.existsSync(path.join(wt, "b.txt"))).toBe(true)
  })

  it("puts it back where it was when the tests fail after the rebase", async () => {
    const before = head(wt)
    const { act, asked } = actor()
    const r = await run({ tests: "git show HEAD:missing.txt", act })
    expect(r.outcome).toBe("tests-failed")
    expect(r.detail).toContain("was put back where it was")
    expect(asked.at(-1)).toBe(`git reset --hard ${before}`)
    expect(head(wt)).toBe(before)
  })

  it("never touches a worktree with work not committed, and nothing runs when a person refuses", async () => {
    fs.writeFileSync(path.join(wt, "wip.txt"), "x")
    const { act, asked } = actor()
    expect((await run({ act })).outcome).toBe("dirty")
    expect(asked).toEqual([])
    fs.rmSync(path.join(wt, "wip.txt"))
    const before = head(wt)
    const no = actor(() => true)
    expect(await run({ act: no.act })).toMatchObject({ outcome: "refused", detail: expect.stringContaining("a person said no") })
    expect(head(wt)).toBe(before)
  })

  it("undoes a rebase that stops on a conflict", async () => {
    commit(wt, "a.txt", "feature's one\n")
    commit(repo, "a.txt", "main's one\n")
    const before = head(wt)
    const { act, asked } = actor()
    const r = await run({ act })
    expect(r.outcome).toBe("rebase-failed")
    expect(asked).toEqual(["git rebase main", "git rebase --abort"])
    expect(head(wt)).toBe(before)
    expect((await branchState(wt, "main"))?.clean).toBe(true)
  })
})
