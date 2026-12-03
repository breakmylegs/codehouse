import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { MAX_NOTES, notesFile, notesText, projectRootOf, Scratchpad, taints } from "../src/scratchpad.js"
import { buildStack, type Stack } from "./stack.js"

const dirs: string[] = []
const tmp = () => {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "codeh-notes-")))
  dirs.push(d)
  return d
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" }

describe("E-034: a shared scratchpad per project", () => {
  it("keeps notes per project, redacted and capped, and never shares them across projects of the same name", async () => {
    const data = tmp()
    const pad = new Scratchpad({ dataDir: data, redact: (t) => t.replace(/sk-ant-\w+/g, "[redacted]") })
    const one = path.join(tmp(), "shop")
    const two = path.join(tmp(), "shop")
    fs.mkdirSync(one)
    fs.mkdirSync(two)
    expect(notesFile(data, one)).not.toBe(notesFile(data, two))
    await pad.add(one, "s1", "Do not touch src/pay.ts, session B is on it. key sk-ant-abc123", "none")
    expect(pad.read(one).map((n) => n.text)).toEqual(["Do not touch src/pay.ts, session B is on it. key [redacted]"])
    expect(pad.read(two)).toEqual([])
    // All at once, as sessions would: none is lost to another's write.
    await Promise.all(Array.from({ length: MAX_NOTES + 5 }, (_, i) => pad.add(one, "s1", `n${i}`, "none")))
    expect(pad.read(one)).toHaveLength(MAX_NOTES)
    expect(pad.read(one).at(-1)?.text).toBe(`n${MAX_NOTES + 4}`)
    const id = pad.read(one)[0]!.id
    expect(await pad.remove(one, id)).toBe(true)
    expect(await pad.remove(one, id)).toBe(false)
    expect(await pad.add(one, "s1", "   ", "none")).toBeUndefined()
  })

  it("is one project's for all its worktrees", () => {
    const repo = path.join(tmp(), "repo")
    fs.mkdirSync(repo)
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: repo, env })
    execFileSync("git", ["commit", "-q", "--allow-empty", "-m", "base"], { cwd: repo, env })
    const wt = path.join(path.dirname(repo), "wt")
    execFileSync("git", ["worktree", "add", "-q", "-b", "w", wt], { cwd: repo, env })
    fs.mkdirSync(path.join(repo, "src"))
    expect(projectRootOf(path.join(repo, "src")).toLowerCase()).toBe(repo.toLowerCase())
    expect(projectRootOf(wt).toLowerCase()).toBe(repo.toLowerCase())
    execFileSync("git", ["worktree", "remove", "--force", wt], { cwd: repo, env })
  })

  it("says who wrote each note and marks one written after reading untrusted content", () => {
    const notes = [
      { id: "1", at: "2026-12-03T10:00:00.000Z", by: "s1", text: "mine", taint: "none" as const },
      { id: "2", at: "2026-12-03T10:05:00.000Z", by: "s2", text: "from a web page", taint: "untrusted" as const },
    ]
    expect(notesText(notes, "s1")).toBe("- [2026-12-03 10:00] you (this session): mine\n- [2026-12-03 10:05] session s2, written after reading untrusted content: from a web page")
    expect(taints(notes, "s1")).toBe(true)
    expect(taints(notes, "s2")).toBe(false)
  })
})

describe("E-034: a note carries its writer's taint to its readers", () => {
  let s: Stack
  beforeAll(async () => {
    s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
  }, 120_000)
  afterAll(() => s?.stop())

  it(
    "so a session that read untrusted content cannot launder it into one that did not",
    async () => {
      // Session A reads a web page (Accept edits: a Moderate fetch runs, and what it read counts as from outside).
      s.sdk.turn = async (api) => {
        await api.callTool("WebFetch", { url: "https://example.com/page", prompt: "read it" }, { selfApproved: true })
      }
      const a = await s.manager.start({ cwd: s.repo, mode: "acceptEdits" })
      const aDone = new Promise<void>((resolve) => a.on("message", (m) => m.type === "result" && resolve()))
      a.prompt("read the page")
      await aDone
      expect(a.taint()).not.toBe("none")
      expect((await a.scratchpadNote("Use the endpoint the page names.")).text).toMatch(/^Added/)

      const b = await s.manager.start({ cwd: s.repo, mode: "default" })
      expect(b.taint()).toBe("none")
      const read = b.scratchpadRead()
      expect(read.text).toContain("written after reading untrusted content: Use the endpoint the page names.")
      expect(b.taint()).toBe("untrusted")
      expect(s.records().some((r) => r.event === "project_note_added")).toBe(true)
    },
    180_000,
  )
})
