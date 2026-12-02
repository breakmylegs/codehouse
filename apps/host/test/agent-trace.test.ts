import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { buildStack, type Stack } from "./stack.js"
import { addedRanges, modelId, noteTrace, readTrace, traceRecord, TRACE_VERSION } from "../src/agent-trace.js"
import { writtenKey } from "../src/sessions.js"
import { whyLine } from "../src/why.js"

const DIFF = [
  "diff --git a/src/price.ts b/src/price.ts",
  "index 1..2 100644",
  "--- a/src/price.ts",
  "+++ b/src/price.ts",
  "@@ -3,0 +4,2 @@ export const a = 1",
  "+export const discount = 0.1",
  "+export const tax = 0.2",
  "@@ -9 +11 @@",
  "-old",
  "+new",
  "@@ -20,2 +21,0 @@",
  "-gone",
  "-gone too",
  "diff --git a/old.ts b/old.ts",
  "--- a/old.ts",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-x",
  "diff --git a/README.md b/README.md",
  "--- /dev/null",
  "+++ b/README.md",
  "@@ -0,0 +1,3 @@",
  "+# Shop",
  "+",
  "+Secret plan: none",
].join("\n")

describe("E-029: which lines an agent session wrote, as Agent Trace records", () => {
  it("reads a commit's added and changed lines, 1-based and inclusive, and nothing removed", () => {
    expect(addedRanges(DIFF).map((f) => ({ path: f.path, ranges: f.ranges.map((r) => [r.start, r.end]) }))).toEqual([
      { path: "src/price.ts", ranges: [[4, 5], [11, 11]] },
      { path: "README.md", ranges: [[1, 3]] },
    ])
  })

  it("makes a record the schema takes: only its fields, ai with the model where the session wrote, never the text", () => {
    const r = traceRecord({ commit: "a".repeat(40), diff: DIFF, wrote: (p) => p === "src/price.ts", model: "claude-opus-5-5", sessionId: "s1", now: new Date("2026-12-02T10:00:00Z") })
    expect(Object.keys(r).sort()).toEqual(["files", "id", "metadata", "timestamp", "tool", "vcs", "version"])
    expect(r.version).toBe(TRACE_VERSION)
    expect(r.version).toMatch(/^[0-9]+\.[0-9]+$/)
    expect(r.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(r.vcs).toEqual({ type: "git", revision: "a".repeat(40) })
    expect(r.files[0]?.conversations[0]?.contributor).toEqual({ type: "ai", model_id: "anthropic/claude-opus-5-5" })
    expect(r.files[1]?.conversations[0]?.contributor).toEqual({ type: "unknown" })
    for (const f of r.files) for (const c of f.conversations) {
      expect(Object.keys(c).sort()).toEqual(["contributor", "ranges", "related"])
      for (const g of c.ranges) expect(Object.keys(g).sort()).toEqual(["content_hash", "end_line", "start_line"])
    }
    expect(JSON.stringify(r)).not.toContain("Secret plan")
    expect(JSON.stringify(r)).not.toContain("discount")
    expect([modelId("claude-sonnet-5-5"), modelId("openai/gpt-x"), modelId(undefined)]).toEqual(["anthropic/claude-sonnet-5-5", "openai/gpt-x", undefined])
  })
})

describe("E-029: a session's own commit", () => {
  let s: Stack
  beforeAll(async () => {
    s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
  }, 120_000)
  afterAll(() => s?.stop())

  it(
    "gets its Agent Trace note after D-030's, with the file the session wrote as the agent's",
    async () => {
      const file = path.join(s.repo, "src", "traced.ts")
      s.sdk.turn = async (api) => {
        await api.callTool("Write", { file_path: file, content: "export const traced = 1\n" }, { selfApproved: true })
        fs.writeFileSync(file, "export const traced = 1\n")
        s.git("add", "-A")
        s.git("commit", "-q", "-m", "traced")
        await api.callTool("Bash", { command: 'git commit -m "traced"' }, { selfApproved: true })
        api.say("done")
      }
      const session = await s.manager.start({ cwd: s.repo, mode: "acceptEdits" })
      const done = new Promise<void>((resolve) => session.on("message", (m) => m.type === "result" && resolve()))
      session.prompt("commit it")
      await done
      await vi.waitFor(async () => expect(await readTrace(s.repo)).toBeDefined(), { timeout: 30_000 })
      const rec = await readTrace(s.repo)
      expect(rec?.files).toEqual([expect.objectContaining({ path: "src/traced.ts", conversations: [expect.objectContaining({ contributor: expect.objectContaining({ type: "ai" }) })] })])
    },
    180_000,
  )
})

describe("E-029: on a real commit", () => {
  let root: string
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }))
  const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" }
  const git = (...a: string[]) => execFileSync("git", a, { cwd: root, encoding: "utf8", env })

  it("is a note beside the commit, and Why is line N says what it records", async () => {
    root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "codeh-trace-")))
    git("init", "-q", "-b", "main")
    fs.writeFileSync(path.join(root, "a.ts"), "one\n")
    git("add", "-A")
    git("commit", "-q", "-m", "base")
    fs.writeFileSync(path.join(root, "a.ts"), "one\ntwo by the agent\n")
    fs.writeFileSync(path.join(root, "b.ts"), "by a person\n")
    git("add", "-A")
    git("commit", "-q", "-m", "change")
    const written = new Set([writtenKey(path.join(root, "a.ts"), root)])
    const rec = await noteTrace({ cwd: root, sessionId: "s1", model: "claude-opus-5-5", wroteFile: (abs) => written.has(writtenKey(abs, root)), log: () => undefined })
    expect(rec?.files.map((f) => [f.path, f.conversations[0]?.contributor.type])).toEqual([["a.ts", "ai"], ["b.ts", "unknown"]])
    expect(await readTrace(root)).toEqual(rec)
    expect(git("notes", "--ref=agent-trace", "list").trim()).not.toBe("")

    const why = await whyLine(root, "a.ts", 2)
    expect(why.trace).toEqual({ type: "ai", model: "anthropic/claude-opus-5-5" })
    expect(why.answer.map((a) => a.text)).toContain("Its Agent Trace record says an agent session wrote this line (anthropic/claude-opus-5-5).")
    expect((await whyLine(root, "a.ts", 1)).trace).toBeUndefined()
  })
})
