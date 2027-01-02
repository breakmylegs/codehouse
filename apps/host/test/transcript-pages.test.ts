// N33 (Everworld R-401, owner FI-108): a session opens with a page from the end of its transcript, read backwards, and
// the cursor reads the page before. What is shown is the conversation's own path: subagents' entries, meta entries and an
// edited prompt's old branch are left out; tool results that share a parent (tools run side by side) are all kept; a
// compaction is passed through to what came before it.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { transcriptPage } from "../src/transcript-pages.js"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-pages-"))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

let n = 0
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
type Line = Record<string, unknown>
const user = (uuid: string, parentUuid: string | null, text: string, extra: Line = {}): Line => ({ type: "user", uuid, parentUuid, isSidechain: false, timestamp: "2026-12-30T10:00:00Z", message: { role: "user", content: text }, ...extra })
const said = (uuid: string, parentUuid: string, text: string, extra: Line = {}): Line => ({ type: "assistant", uuid, parentUuid, isSidechain: false, message: { role: "assistant", content: [{ type: "text", text }] }, ...extra })
const result = (uuid: string, parentUuid: string, toolId: string): Line => ({ type: "user", uuid, parentUuid, isSidechain: false, message: { role: "user", content: [{ type: "tool_result", tool_use_id: toolId, content: "ok" }] } })
const write = (lines: Line[]) => {
  const f = path.join(dir, `${id()}.jsonl`)
  fs.writeFileSync(f, lines.map((l) => JSON.stringify(l)).join("\n") + "\n")
  return f
}

describe("a page of a transcript from its end (N33)", () => {
  it("shows the conversation's path: not subagents, meta entries or an edited prompt's old branch; all side-by-side tool results", () => {
    const [u1, a1, side, meta, old, oldReply, u2, t1, t2, r1, r2, a2] = Array.from({ length: 12 }, id)
    const f = write([
      user(u1!, null, "first"),
      said(a1!, u1!, "reply"),
      { ...said(side!, a1!, "a subagent"), isSidechain: true },
      user(meta!, a1!, "<caveat>", { isMeta: true }),
      user(old!, meta!, "a prompt later edited"),
      said(oldReply!, old!, "answer to the old prompt"),
      user(u2!, meta!, "the edited prompt"),
      said(t1!, u2!, "two tools", { message: { role: "assistant", content: [{ type: "tool_use", id: "tool-a", name: "Read", input: {} }] } }),
      said(t2!, t1!, "", { message: { role: "assistant", content: [{ type: "tool_use", id: "tool-b", name: "Read", input: {} }] } }),
      result(r1!, t2!, "tool-a"),
      result(r2!, t2!, "tool-b"),
      said(a2!, r1!, "done"),
      { type: "summary", summary: "x", leafUuid: a2 },
    ])
    const p = transcriptPage(f, "s", { limit: 100 })
    expect(p.messages.map((m) => m.uuid)).toEqual([u1, a1, u2, t1, t2, r1, r2, a2])
    expect(p.cursor).toBeUndefined()
    expect(p.messages[0]).toMatchObject({ type: "user", session_id: "s", parent_tool_use_id: null, timestamp: "2026-12-30T10:00:00Z" })
  })

  // Owner, 2 Jan 2027 (urgent): three messages sent while Claude worked vanished from the session when it was read again.
  // Claude Code writes a message taken in mid-turn as a queued_command attachment; each is shown, in order, where taken.
  it("shows each message sent while Claude worked, where Claude took it in, after the page is read again", () => {
    const [u1, t1, r1, q1, t2, r2, q2, q3, a1] = Array.from({ length: 9 }, id)
    const queued = (uuid: string, parentUuid: string, prompt: string): Line => ({
      type: "attachment",
      uuid,
      parentUuid,
      isSidechain: false,
      timestamp: "2027-01-02T09:00:00Z",
      attachment: { type: "queued_command", prompt, source_uuid: "x", delivery_id: "y", commandMode: "prompt" },
    })
    const f = write([
      user(u1!, null, "do the long thing"),
      said(t1!, u1!, "", { message: { role: "assistant", content: [{ type: "tool_use", id: "tool-a", name: "Bash", input: {} }] } }),
      result(r1!, t1!, "tool-a"),
      queued(q1!, r1!, "first while you work"),
      said(t2!, q1!, "", { message: { role: "assistant", content: [{ type: "tool_use", id: "tool-b", name: "Bash", input: {} }] } }),
      result(r2!, t2!, "tool-b"),
      queued(q2!, r2!, "second while you work"),
      queued(q3!, q2!, "third while you work"),
      said(a1!, q3!, "done, and I saw all three"),
      { type: "queue-operation", operation: "enqueue", content: "first while you work" },
    ])
    const p = transcriptPage(f, "s", { limit: 100 })
    expect(p.messages.map((m) => m.uuid)).toEqual([u1, t1, r1, q1, t2, r2, q2, q3, a1])
    const words = p.messages.filter((m) => [q1, q2, q3].includes(m.uuid)).map((m) => ({ type: m.type, message: m.message }))
    expect(words).toEqual([
      { type: "user", message: { role: "user", content: "first while you work" } },
      { type: "user", message: { role: "user", content: "second while you work" } },
      { type: "user", message: { role: "user", content: "third while you work" } },
    ])
  })

  it("reads the page before with the cursor, with nothing lost or repeated, through a compaction", () => {
    const lines: Line[] = []
    const ids: string[] = []
    let parent: string | null = null
    for (let i = 0; i < 25; i++) {
      const u = id()
      // A compaction at 10: its boundary has no parent, only a logical one.
      if (i === 10) lines.push({ type: "system", subtype: "compact_boundary", uuid: u, parentUuid: null, logicalParentUuid: parent, isSidechain: false })
      else {
        lines.push(i % 2 ? said(u, parent!, `m${i}`) : user(u, parent, `m${i}`))
        ids.push(u)
      }
      parent = u
    }
    const f = write(lines)
    const seen: string[] = []
    let cursor: string | undefined
    let pages = 0
    do {
      const p = transcriptPage(f, "s", { limit: 7, ...(cursor ? { cursor } : {}) })
      seen.unshift(...p.messages.map((m) => m.uuid))
      cursor = p.cursor
      pages++
    } while (cursor && pages < 10)
    expect(seen).toEqual(ids)
    expect(pages).toBe(4)
  })

  it("reads lines longer than its chunk, and a file that grew since the cursor still reads the page before", () => {
    const [u1, a1, u2, a2, u3] = Array.from({ length: 5 }, id)
    const big = "x".repeat(2_500_000)
    const f = write([user(u1!, null, "one"), said(a1!, u1!, big), user(u2!, a1!, "two"), said(a2!, u2!, big)])
    const p = transcriptPage(f, "s", { limit: 2 })
    expect(p.messages.map((m) => m.uuid)).toEqual([u2, a2])
    fs.appendFileSync(f, JSON.stringify(user(u3!, a2!, "three")) + "\n")
    const before = transcriptPage(f, "s", { limit: 2, cursor: p.cursor! })
    expect(before.messages.map((m) => m.uuid)).toEqual([u1, a1])
    expect(before.cursor).toBeUndefined()
  })
})
