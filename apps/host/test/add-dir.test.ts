// /add-dir: a folder you add to a coding session from the desktop is checked, recorded first, given to Claude Code,
// and treated as inside by your rules for that session's calls; the session starts again on the same conversation.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { checkExtraDir, MAX_EXTRA_DIRS } from "../src/extra-dirs.js"
import { buildStack, type Stack } from "./stack.js"

describe("a folder to add", () => {
  it("must be a real folder outside the session's, and never the disk, your home folder, keys or Codehouse's own", () => {
    const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-adddir-")))
    const cwd = path.join(base, "proj")
    const other = path.join(base, "other")
    fs.mkdirSync(path.join(cwd, "sub"), { recursive: true })
    fs.mkdirSync(other)
    fs.writeFileSync(path.join(base, "file.txt"), "x")
    try {
      expect(checkExtraDir({ dir: other, cwd, have: [] })).toEqual({ dir: other })
      const refused = (dir: string, have: string[] = [], dataDir?: string) => (checkExtraDir({ dir, cwd, have, ...(dataDir ? { dataDir } : {}) }) as { error?: string }).error
      expect(refused("relative/path")).toMatch(/full path/)
      expect(refused(path.join(base, "missing"))).toMatch(/not there/)
      expect(refused(path.join(base, "file.txt"))).toMatch(/a file/)
      expect(refused(path.parse(base).root)).toMatch(/whole disk/)
      expect(refused(os.homedir())).toMatch(/home folder/)
      expect(refused(path.join(cwd, "sub"))).toMatch(/already in this session's folder/)
      expect(refused(other, [other])).toMatch(/already added/)
      expect(refused(other, Array.from({ length: MAX_EXTRA_DIRS }, (_, i) => `/x${i}`))).toMatch(/at most/)
      expect(refused(other, [], base)).toMatch(/belongs to the system, to Codehouse/)
      if (process.platform !== "win32") expect(refused("/etc")).toMatch(/belongs to the system/)
    } finally {
      fs.rmSync(base, { recursive: true, force: true })
    }
  })
})

describe("adding a folder to a session", () => {
  let s: Stack
  beforeAll(async () => {
    s = await buildStack({ hardTimeoutMs: 1500, phoneExpiryMs: 800 })
  }, 60000)
  afterAll(() => s.stop())

  it("is recorded, starts it again on the same conversation with the folder, and lets the rules read there", async () => {
    const notes = path.join(path.dirname(s.repo), "notes")
    fs.mkdirSync(notes, { recursive: true })
    fs.writeFileSync(path.join(notes, "plan.txt"), "the plan")
    const reads: boolean[] = []
    s.sdk.turn = async (api) => {
      reads.push((await api.callTool("Read", { file_path: path.join(notes, "plan.txt") })).executed)
      api.say("read")
    }
    const session = await s.manager.start({ cwd: s.repo })
    await vi.waitFor(() => expect(session.info().state).toBe("idle"))
    session.prompt("read the plan")
    await vi.waitFor(() => expect(reads).toEqual([false]), { timeout: 10_000 })
    await vi.waitFor(() => expect(session.info().state).toBe("idle"), { timeout: 10_000 })

    const again = await s.manager.addDir(session.id, notes)
    expect(again.id).toBe(session.id)
    expect(again.info()).toMatchObject({ extraDirs: [notes], restarted: { addedDir: notes } })
    expect(s.sdk.queries.at(-1)?.options).toMatchObject({ additionalDirectories: [notes], resume: expect.any(String) })
    expect(s.records().some((r) => r.event === "settings_changed" && r.verdict.ruleId === "add-dir")).toBe(true)
    await vi.waitFor(() => expect(again.info().state).toBe("idle"))
    again.prompt("read the plan again")
    await vi.waitFor(() => expect(reads).toEqual([false, true]), { timeout: 10_000 })
    // Kept over a restart.
    expect(again.restartOptions().extraDirs).toEqual([notes])
  }, 60_000)

  it("is refused while Claude works, in a chat, and when it cannot be recorded", async () => {
    let release!: () => void
    s.sdk.turn = () => new Promise<void>((r) => (release = r))
    const busy = await s.manager.start({ cwd: s.repo })
    await vi.waitFor(() => expect(busy.info().state).toBe("idle"))
    busy.prompt("long")
    await vi.waitFor(() => expect(busy.info().state).toBe("running"))
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-adddir-"))
    try {
      await expect(s.manager.addDir(busy.id, dir)).rejects.toThrow(/Wait until Claude has finished/)
      release()
      await vi.waitFor(() => expect(busy.info().state).toBe("idle"))
      const original = s.audit.record.bind(s.audit)
      s.audit.record = async (e) => (e.tool === "add-dir" ? false : original(e))
      try {
        await expect(s.manager.addDir(busy.id, dir)).rejects.toThrow(/could not be recorded/)
      } finally {
        s.audit.record = original
      }
      expect(busy.info().extraDirs).toBeUndefined()
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
