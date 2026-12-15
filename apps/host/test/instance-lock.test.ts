// Owner, 15 Dec: "Only one version of codehouse should be able to be run at any one time." One Host per data folder,
// however it was started: a second waits for the first to go, then stops with its own exit code; a lock left by a Host
// that has gone, or whose process id was reused by another program, is taken over.
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { ALREADY_RUNNING_EXIT, LOCK_FILE, LOCK_STALE_MS, processAlive, takeInstanceLock } from "../src/instance-lock.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "codeh-lock-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const holderFile = () => JSON.parse(fs.readFileSync(path.join(dir, LOCK_FILE), "utf8")) as { pid: number; startedAt: string }
const write = (pid: number, startedAt = new Date().toISOString()) => fs.writeFileSync(path.join(dir, LOCK_FILE), JSON.stringify({ pid, startedAt }))

describe("one Codehouse at a time (owner, 15 Dec)", () => {
  it("takes the lock when no Host has it, and gives it back", async () => {
    const r = await takeInstanceLock(dir, { pid: 111, alive: () => false, portTaken: async () => false, waitMs: 0 })
    expect(r.ok).toBe(true)
    expect(holderFile().pid).toBe(111)
    if (r.ok) r.release()
    expect(fs.existsSync(path.join(dir, LOCK_FILE))).toBe(false)
  })

  it("waits for a running Host, and stops with who holds it when it does not go", async () => {
    write(222)
    const t0 = Date.now()
    const r = await takeInstanceLock(dir, { pid: 333, alive: (p) => p === 222, portTaken: async () => true, waitMs: 300, everyMs: 50 })
    expect(r).toMatchObject({ ok: false, holder: { pid: 222 } })
    expect(Date.now() - t0).toBeGreaterThanOrEqual(250)
    // Nothing of the running Host's is touched.
    expect(holderFile().pid).toBe(222)
    expect(ALREADY_RUNNING_EXIT).toBe(3)
  })

  it("takes over when the running Host goes while it waits (a restart, an update)", async () => {
    write(222)
    let gone = false
    setTimeout(() => (gone = true), 150)
    const r = await takeInstanceLock(dir, { pid: 333, alive: (p) => p === 222 && !gone, portTaken: async () => true, waitMs: 2000, everyMs: 50 })
    expect(r.ok).toBe(true)
    expect(holderFile().pid).toBe(333)
  })

  it("takes over a lock left by a Host that has gone, at once", async () => {
    write(222)
    const r = await takeInstanceLock(dir, { pid: 333, alive: () => false, portTaken: async () => true, waitMs: 0 })
    expect(r.ok).toBe(true)
  })

  it("takes over an old lock whose process id now belongs to something that never served, but not one that serves", async () => {
    const now = Date.now()
    write(222, new Date(now - LOCK_STALE_MS - 1000).toISOString())
    const reused = await takeInstanceLock(dir, { pid: 333, alive: () => true, portTaken: async () => false, waitMs: 0, now: () => now })
    expect(reused.ok).toBe(true)
    write(222, new Date(now - LOCK_STALE_MS - 1000).toISOString())
    const serving = await takeInstanceLock(dir, { pid: 444, alive: () => true, portTaken: async () => true, waitMs: 0, now: () => now })
    expect(serving.ok).toBe(false)
    // A young lock is a Host still bringing sessions back, before it takes its port: it is waited for.
    write(222)
    const starting = await takeInstanceLock(dir, { pid: 555, alive: () => true, portTaken: async () => false, waitMs: 0 })
    expect(starting.ok).toBe(false)
  })

  it("never gives back a lock a later Host has taken", async () => {
    const r = await takeInstanceLock(dir, { pid: 111, alive: () => false, portTaken: async () => false, waitMs: 0 })
    write(999)
    if (r.ok) r.release()
    expect(holderFile().pid).toBe(999)
  })

  it("tells a running process from one that has ended", async () => {
    const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" })
    await new Promise((r) => child.once("spawn", r))
    expect(processAlive(child.pid!)).toBe(true)
    child.kill()
    await new Promise((r) => child.once("exit", r))
    expect(processAlive(child.pid!)).toBe(false)
    expect(processAlive(0)).toBe(false)
  })
})

describe("the windows take the Host's already-running stop as that, never as a crash (owner, 15 Dec)", () => {
  const root = path.resolve(import.meta.dirname, "../../..")
  const win = fs.readFileSync(path.join(root, "packaging", "CodehouseApp.cs"), "utf8")
  const mac = fs.readFileSync(path.join(root, "packaging", "mac", "AppDelegate.swift"), "utf8")
  const main = fs.readFileSync(path.join(root, "apps", "host", "src", "main.ts"), "utf8")

  it("Windows: the same code, and closed before anything would start it again", () => {
    expect(win).toContain(`internal const int AlreadyRunningExit = ${ALREADY_RUNNING_EXIT};`)
    const exited = win.slice(win.indexOf("private void OnHostExited()"))
    expect(exited.indexOf("if (code == AlreadyRunningExit) { AlreadyRunning(); return; }")).toBeGreaterThan(0)
    expect(exited.indexOf("if (code == AlreadyRunningExit)")).toBeLessThan(exited.indexOf("TakeRestart()"))
  })

  it("the Mac: the same code, before it would start the Host again", () => {
    const exited = mac.slice(mac.indexOf("private func hostExited"))
    expect(exited).toContain(`if code == ${ALREADY_RUNNING_EXIT} || log.contains`)
    expect(exited.indexOf(`code == ${ALREADY_RUNNING_EXIT}`)).toBeLessThan(exited.indexOf("takeRestart()"))
  })

  it("the Host takes the lock before it starts anything", () => {
    expect(main.indexOf("await takeInstanceLock(")).toBeGreaterThan(0)
    expect(main.indexOf("await takeInstanceLock(")).toBeLessThan(main.indexOf("createHost("))
  })
})
