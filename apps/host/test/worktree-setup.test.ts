// E-012 (1 Dec; ADR 0048): a new worktree set up as you set it up by hand. Your Setup actions run in it as Codehouse
// actions, the untracked files you list are copied in by Codehouse (only from inside the repository), nothing runs for
// a session without a new worktree, and a teardown runs before a worktree is removed.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify from "fastify"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ActionRequest, ActionResult } from "../src/codehouse-action.js"
import { checkWorktreeSetup, copyListed, safeRelative, setUpWorktree } from "../src/worktree-setup.js"
import { registerWorktreeRoutes, Worktrees } from "../src/worktrees.js"
import { buildStack, type Stack } from "./stack.js"

let dir: string
let repo: string
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true }).trim()
const ok = (output = ""): ActionResult => ({ ran: true, exitCode: 0, output, timedOut: false, killed: false, ms: 1 })

beforeEach(() => {
  dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-wtsetup-")))
  repo = path.join(dir, "shop")
  fs.mkdirSync(repo)
  git(repo, "init", "--quiet", "-b", "main")
  git(repo, "config", "user.email", "test@example.com")
  git(repo, "config", "user.name", "Test")
  fs.writeFileSync(path.join(repo, "README.md"), "shop\n")
  git(repo, "add", ".")
  git(repo, "commit", "--quiet", "-m", "first")
  // Untracked, as a local settings file is.
  fs.writeFileSync(path.join(repo, ".env.local"), "DATABASE=local\n")
})
afterEach(() => {
  try {
    git(repo, "worktree", "prune")
  } catch {
    // gone
  }
  fs.rmSync(dir, { recursive: true, force: true })
})

describe("setting up a new worktree (E-012)", () => {
  it("takes only paths inside the repository, and copies only files that are there and not already in the worktree", () => {
    for (const bad of ["../secret", "a/../../b", "/etc/passwd", "C:\\x", "", "\\\\server\\share"]) expect(safeRelative(bad), bad).toBe(false)
    expect(safeRelative("config/dev.json")).toBe(true)
    expect(checkWorktreeSetup({ run: true, copy: [".env.local", "../x"], teardown: "a\nb" })).toEqual({ run: true, copy: [".env.local"] })
    const wt = path.join(dir, "wt")
    fs.mkdirSync(path.join(wt, "already"), { recursive: true })
    fs.writeFileSync(path.join(wt, "README.md"), "mine\n")
    fs.mkdirSync(path.join(repo, "folder"))
    const r = copyListed(repo, wt, [".env.local", "README.md", "missing.txt", "folder", "../escape"])
    expect(r.copied).toEqual([".env.local"])
    expect(fs.readFileSync(path.join(wt, ".env.local"), "utf8")).toBe("DATABASE=local\n")
    expect(fs.readFileSync(path.join(wt, "README.md"), "utf8")).toBe("mine\n")
    expect(Object.fromEntries(r.skipped.map((s) => [s.file, s.why]))).toEqual({
      "README.md": "already in the worktree",
      "missing.txt": "not there",
      folder: "not a file",
      "../escape": "not a path inside the repository",
    })
  })

  it("runs only your Setup actions, in order, and stops at the first that fails or is refused", async () => {
    const ran: string[] = []
    const results: Record<string, ActionResult> = { "npm ci": ok(), "npm run seed": { ...ok(), exitCode: 2 }, "npm run more": ok() }
    const lines = await setUpWorktree({
      sessionId: "s",
      repo,
      worktree: repo,
      project: "shop",
      setup: { run: true },
      actions: [
        { name: "Install", command: "npm ci", kind: "setup" },
        { name: "Dev server", command: "npm run dev", kind: "run" },
        { name: "Seed", command: "npm run seed", kind: "setup" },
        { name: "More", command: "npm run more", kind: "setup" },
      ],
      level: "high",
      run: async (r: ActionRequest) => (ran.push(r.command), results[r.command]!),
    })
    expect(ran).toEqual(["npm ci", "npm run seed"])
    expect(lines).toEqual(["Install: done.", "Seed: ended with code 2."])
    const refused = await setUpWorktree({ sessionId: "s", repo, worktree: repo, project: "shop", setup: { run: true }, actions: [{ name: "Install", command: "npm ci", kind: "setup" }], level: "high", run: async () => ({ ...ok(), ran: false, exitCode: null, refused: "a person did not allow it" }) })
    expect(refused).toEqual(["Install: not run, a person did not allow it."])
  })
})

describe("a session in a new worktree (E-012)", () => {
  let s: Stack | undefined
  afterEach(async () => {
    await s?.stop()
    s = undefined
  })

  it("is set up once, in its worktree, and a session without one runs nothing", async () => {
    const calls: ActionRequest[] = []
    s = await buildStack({
      config: {
        // A path out of the repository is dropped as the setting is read; one not there is said.
        worktreeSetup: { shop: { run: true, copy: [".env.local", "../outside.txt", "missing.txt"] } },
        projectActions: { shop: [{ name: "Install", command: "npm ci", kind: "setup" }, { name: "Dev", command: "npm run dev", kind: "run" }] },
      },
      codehouseAction: async (r) => (calls.push(r), ok()),
    })
    s.deps.worktrees = new Worktrees(path.join(dir, "data"))
    const session = await s.manager.start({ cwd: repo, worktree: {} })
    const told = await new Promise<string[]>((resolve) =>
      session.on("event", (e: { type: string; data: Record<string, unknown> }) => e.type === "worktree_setup" && resolve(e.data.lines as string[])),
    )
    expect(told).toEqual(["Copied .env.local.", "Not copied missing.txt: not there.", "Install: done."])
    expect(calls.map((c) => [c.command, c.cwd, c.sessionId])).toEqual([["npm ci", session.info().cwd, session.id]])
    expect(fs.readFileSync(path.join(session.info().cwd, ".env.local"), "utf8")).toBe("DATABASE=local\n")
    // No worktree, nothing set up.
    await s.manager.start({ cwd: repo })
    await new Promise((r) => setTimeout(r, 300))
    expect(calls).toHaveLength(1)
  }, 120_000)
})

describe("removing a worktree with a teardown (E-012)", () => {
  it("runs the teardown in the worktree first, says what it did, and removes it whatever it did", async () => {
    const wts = new Worktrees(path.join(dir, "data"))
    const w = await wts.create(repo)
    const teardown = vi.fn(async (rec: { path: string }) => (fs.existsSync(rec.path) ? "Teardown ended with code 1." : "gone already"))
    const app = Fastify()
    registerWorktreeRoutes(app, { worktrees: wts, audit: { record: async () => true } as never, teardown })
    const r = await app.inject({ method: "POST", url: "/api/worktrees/remove", payload: { path: w.path } })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ removed: w.path, teardown: "Teardown ended with code 1." })
    expect(teardown).toHaveBeenCalledTimes(1)
    expect(fs.existsSync(w.path)).toBe(false)
    await app.close()
  }, 60_000)
})
