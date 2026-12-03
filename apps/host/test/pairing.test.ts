// E-039: Pair with this session puts your clean checkout on the worktree's work and mirrors its edits; turning it off
// takes them away and puts your branch back. A file you changed while pairing is yours and left alone. Recorded first.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify from "fastify"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Pairing } from "../src/pairing.js"
import { registerWorktreeRoutes, Worktrees } from "../src/worktrees.js"

let dir: string
let repo: string
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true }).trim()
const read = (p: string) => fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n")

beforeEach(() => {
  dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-pair-")))
  repo = path.join(dir, "shop")
  fs.mkdirSync(repo)
  git(repo, "init", "--quiet", "-b", "main")
  git(repo, "config", "user.email", "test@example.com")
  git(repo, "config", "user.name", "Test")
  git(repo, "config", "core.autocrlf", "false")
  fs.writeFileSync(path.join(repo, "app.js"), "one\n")
  fs.writeFileSync(path.join(repo, "old.js"), "old\n")
  git(repo, "add", ".")
  git(repo, "commit", "--quiet", "-m", "first")
})
afterEach(() => {
  try {
    git(repo, "worktree", "prune")
  } catch {
    // gone
  }
  fs.rmSync(dir, { recursive: true, force: true })
})

// Each case runs git many times, which takes long on a busy machine.
vi.setConfig({ testTimeout: 240_000 })

describe("E-039: pairing with a worktree", () => {
  it("mirrors the session's edits, follows its commits, and puts the branch back", async () => {
    const wts = new Worktrees(path.join(dir, "data"))
    const w = await wts.create(repo)
    const pairing = new Pairing(path.join(dir, "data"), { intervalMs: 0 })
    fs.writeFileSync(path.join(w.path, "app.js"), "two\n")
    fs.mkdirSync(path.join(w.path, "lib"))
    fs.writeFileSync(path.join(w.path, "lib", "new.js"), "new\n")
    fs.rmSync(path.join(w.path, "old.js"))
    const s = await pairing.start(w.path, repo)
    expect(s.mirrored).toBe(3)
    expect(read(path.join(repo, "app.js"))).toBe("two\n")
    expect(read(path.join(repo, "lib", "new.js"))).toBe("new\n")
    expect(fs.existsSync(path.join(repo, "old.js"))).toBe(false)
    // The session puts a file back as it was: so does the checkout.
    git(w.path, "checkout", "--", "old.js")
    await pairing.sync(w.path)
    expect(read(path.join(repo, "old.js"))).toBe("old\n")
    expect(pairing.of(w.path)?.mirrored).toBe(2)
    fs.rmSync(path.join(w.path, "old.js"))
    // The session changes a file back and commits another: the checkout follows.
    fs.writeFileSync(path.join(w.path, "app.js"), "one\n")
    git(w.path, "add", "lib/new.js")
    git(w.path, "commit", "--quiet", "-m", "lib")
    fs.writeFileSync(path.join(w.path, "later.js"), "later\n")
    await pairing.sync(w.path)
    expect(git(repo, "rev-parse", "HEAD")).toBe(git(w.path, "rev-parse", "HEAD"))
    expect(read(path.join(repo, "app.js"))).toBe("one\n")
    expect(read(path.join(repo, "later.js"))).toBe("later\n")
    expect(fs.existsSync(path.join(repo, "old.js"))).toBe(false)
    // A restart carries on mirroring.
    const again = new Pairing(path.join(dir, "data"), { intervalMs: 0 })
    expect(again.of(w.path)?.mirrored).toBe(2)
    const done = await again.stop(w.path)
    expect(done).toMatchObject({ restored: true, was: "main", kept: [] })
    expect(git(repo, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main")
    expect(git(repo, "status", "--porcelain")).toBe("")
    expect(read(path.join(repo, "app.js"))).toBe("one\n")
    expect(again.of(w.path)).toBeUndefined()
  })

  it("refuses a checkout with changes, and keeps a file you changed while pairing", async () => {
    const wts = new Worktrees(path.join(dir, "data"))
    const w = await wts.create(repo)
    const pairing = new Pairing(path.join(dir, "data"), { intervalMs: 0 })
    fs.writeFileSync(path.join(repo, "app.js"), "mine\n")
    await expect(pairing.start(w.path, repo)).rejects.toThrow(/changed and not committed/)
    expect(git(repo, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main")
    git(repo, "checkout", "--", "app.js")
    fs.writeFileSync(path.join(w.path, "app.js"), "two\n")
    await pairing.start(w.path, repo)
    // You edit the mirrored file; the session edits it again: yours stays.
    fs.writeFileSync(path.join(repo, "app.js"), "yours\n")
    fs.writeFileSync(path.join(w.path, "app.js"), "three\n")
    await pairing.sync(w.path)
    expect(read(path.join(repo, "app.js"))).toBe("yours\n")
    expect(pairing.of(w.path)?.kept).toEqual(["app.js"])
    const done = await pairing.stop(w.path)
    expect(done.restored).toBe(false)
    expect(done.kept).toEqual(["app.js"])
    expect(read(path.join(repo, "app.js"))).toBe("yours\n")
  })

  it("is recorded before it happens, and refused while a session works in your checkout", async () => {
    const wts = new Worktrees(path.join(dir, "data"))
    const w = await wts.create(repo)
    const pairing = new Pairing(path.join(dir, "data"), { intervalMs: 0 })
    const events: string[] = []
    let recordOk = true
    let busy = false
    const app = Fastify()
    registerWorktreeRoutes(app, {
      worktrees: wts,
      pairing,
      openIn: (p) => busy && path.resolve(p).toLowerCase() === path.resolve(repo).toLowerCase(),
      audit: { record: async (e: { event: string }) => (recordOk ? (events.push(e.event), true) : false) } as never,
    })
    busy = true
    expect((await app.inject({ method: "POST", url: "/api/worktrees/pair", payload: { path: w.path, on: true } })).statusCode).toBe(409)
    busy = false
    recordOk = false
    expect((await app.inject({ method: "POST", url: "/api/worktrees/pair", payload: { path: w.path, on: true } })).statusCode).toBe(503)
    expect(pairing.of(w.path)).toBeUndefined()
    recordOk = true
    expect((await app.inject({ method: "POST", url: "/api/worktrees/pair", payload: { path: w.path, on: true } })).statusCode).toBe(200)
    expect(git(repo, "rev-parse", "--abbrev-ref", "HEAD")).toBe("HEAD")
    const list = (await app.inject({ method: "GET", url: "/api/worktrees" })).json() as { worktrees: Array<{ pairing?: unknown }> }
    expect(list.worktrees[0]!.pairing).toMatchObject({ was: "main" })
    expect((await app.inject({ method: "POST", url: "/api/worktrees/remove", payload: { path: w.path } })).statusCode).toBe(409)
    expect((await app.inject({ method: "POST", url: "/api/worktrees/pair", payload: { path: w.path, on: false } })).statusCode).toBe(200)
    expect(events).toEqual(["pairing_started", "pairing_stopped"])
    expect(git(repo, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main")
    await app.close()
  })
})
