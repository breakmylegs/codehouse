// Owner, 22 Dec: "On CNW the time stamps of all the messages don't match ... They come back as the current time the
// session was viewed." The SDK's read of a conversation leaves out when each message was written; the Host adds it
// from Claude Code's own transcript.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { SessionHistory, type SessionSdk } from "../src/history.js"
import { claudeProjectSlug } from "../src/memory-dir.js"
import { messageTimes, transcriptFile } from "../src/transcript-times.js"

const id = "0a1b2c3d-1111-2222-3333-444455556666"
let config: string
beforeEach(() => {
  config = fs.mkdtempSync(path.join(os.tmpdir(), "gh-times-"))
})
afterEach(() => fs.rmSync(config, { recursive: true, force: true }))

const write = (dir: string, lines: string[]) => {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, `${id}.jsonl`), lines.join("\n") + "\n")
}
const lines = [
  JSON.stringify({ type: "user", uuid: "u1", timestamp: "2026-12-20T09:15:00.000Z", message: { content: "Fix it" } }),
  "not json",
  JSON.stringify({ type: "assistant", uuid: "a1", timestamp: "2026-12-20T09:16:30.000Z", message: { content: [] } }),
  JSON.stringify({ type: "summary", summary: "no uuid" }),
]

describe("when each message was written", () => {
  it("is read from the session's transcript in its project folder, or in any project folder", async () => {
    const cwd = path.join(config, "work", "shop")
    write(path.join(config, "projects", claudeProjectSlug(cwd)), lines)
    expect(transcriptFile(id, cwd, config)).toBe(path.join(config, "projects", claudeProjectSlug(cwd), `${id}.jsonl`))
    expect(transcriptFile(id, path.join(config, "elsewhere"), config)).toBeDefined()
    const times = await messageTimes(transcriptFile(id, cwd, config))
    expect([...times]).toEqual([
      ["u1", "2026-12-20T09:15:00.000Z"],
      ["a1", "2026-12-20T09:16:30.000Z"],
    ])
    // Nothing for a name that is not a session id, or a session with no transcript.
    expect(transcriptFile("../../etc/passwd", cwd, config)).toBeUndefined()
    expect((await messageTimes(transcriptFile("ffffffff-1111-2222-3333-444455556666", cwd, config))).size).toBe(0)
  })

  // Owner, 27 Dec: CNW took 1 to 2 minutes to show a long conversation; the times are now kept and only what was added
  // since is read.
  it("reads only what was added since the last read, and the whole again when the file got shorter", async () => {
    const cwd = path.join(config, "work", "shop")
    const dir = path.join(config, "projects", claudeProjectSlug(cwd))
    write(dir, lines)
    const file = transcriptFile(id, cwd, config)!
    expect((await messageTimes(file)).size).toBe(2)
    fs.appendFileSync(file, JSON.stringify({ type: "user", uuid: "u2", timestamp: "2026-12-20T10:00:00.000Z", message: { content: "and this" } }) + "\n")
    const after = await messageTimes(file)
    expect(after.get("u2")).toBe("2026-12-20T10:00:00.000Z")
    expect(after.get("u1")).toBe("2026-12-20T09:15:00.000Z")
    fs.writeFileSync(file, JSON.stringify({ type: "user", uuid: "u9", timestamp: "2026-12-21T08:00:00.000Z", message: {} }) + "\n")
    expect([...(await messageTimes(file)).keys()]).toEqual(["u9"])
  })

  it("through CNW: only the latest messages, from one of yours, with tool output cut and your words whole", async () => {
    const big = "x".repeat(10_000)
    const said = "y".repeat(10_000)
    const msgs = [
      { type: "user", uuid: "m1", message: { content: "first" }, parent_tool_use_id: null },
      { type: "assistant", uuid: "m2", message: { content: [{ type: "tool_use", id: "t1", name: "Read", input: { file_path: "a" } }] }, parent_tool_use_id: null },
      { type: "user", uuid: "m3", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: big }] }, parent_tool_use_id: null },
      { type: "user", uuid: "m4", message: { content: said }, parent_tool_use_id: null },
      { type: "assistant", uuid: "m5", message: { content: [{ type: "text", text: said }, { type: "tool_use", id: "t2", name: "Write", input: { file_path: "b", content: big } }] }, parent_tool_use_id: null },
      { type: "user", uuid: "m6", message: { content: [{ type: "tool_result", tool_use_id: "t2", content: [{ type: "text", text: big }, { type: "image", source: {} }] }] }, parent_tool_use_id: null },
    ]
    const sdk = { getSessionMessages: async () => msgs } as unknown as SessionSdk
    const history = new SessionHistory(sdk, { get: () => ({}) } as never, Date.now, async () => new Map())
    // The latest four would start at m3, a tool result without its call: it starts at m4, yours, instead.
    const got = (await history.messages(id, "C:/work", { recent: 4, trim: 1000 })) as unknown as typeof msgs
    expect(got.map((m) => m.uuid)).toEqual(["m4", "m5", "m6"])
    expect(got[0]!.message.content).toBe(said)
    const m5 = got[1]!.message.content as Array<Record<string, unknown>>
    expect((m5[0] as { text: string }).text).toBe(said)
    expect(String((m5[1]!.input as { content: string }).content)).toMatch(/^x{1000}\n\[Cut short for Neighbourhood Watch/)
    const m6 = (got[2]!.message.content as Array<{ content: Array<Record<string, unknown>> }>)[0]!.content
    expect(String(m6[0]!.text).length).toBeLessThan(1200)
    expect(m6[1]).toEqual({ type: "text", text: "[A picture, left out for Neighbourhood Watch.]" })
    // At the computer, everything as it was.
    expect(await history.messages(id, "C:/work")).toHaveLength(6)
  })

  // Owner, 27 Dec: Codehouse ran out of memory three times after 2.0.980; a page that connects asks for every session's
  // conversation at once, and reading a large one takes hundreds of megabytes while it lasts.
  it("reads one conversation at a time, however many are asked for at once", async () => {
    let now = 0
    let most = 0
    const sdk = {
      getSessionMessages: async () => {
        most = Math.max(most, ++now)
        await new Promise((r) => setTimeout(r, 20))
        now--
        return [{ type: "user", uuid: "u1", message: { content: "x" }, parent_tool_use_id: null }]
      },
    } as unknown as SessionSdk
    const history = new SessionHistory(sdk, { get: () => ({}) } as never, Date.now, async () => new Map())
    const all = await Promise.all([history.messages(id), history.messages(id), history.allMessages(id), history.messages(id)])
    expect(all.map((x) => x.length)).toEqual([1, 1, 1, 1])
    expect(most).toBe(1)
    // A read that fails does not stop the next.
    const failing = { getSessionMessages: async () => Promise.reject(new Error("unreadable")) } as unknown as SessionSdk
    const h2 = new SessionHistory(failing, { get: () => ({}) } as never, Date.now, async () => new Map())
    await expect(h2.messages(id)).rejects.toThrow("unreadable")
    await expect(h2.messages(id)).rejects.toThrow("unreadable")
  })

  it("goes with each message the Host reads back, and a message it has no time for goes as it was", async () => {
    const sdk = {
      getSessionMessages: async () => [
        { type: "user", uuid: "u1", message: {}, parent_tool_use_id: null },
        { type: "assistant", uuid: "a1", message: {}, parent_tool_use_id: null },
        { type: "assistant", uuid: "zz", message: {}, parent_tool_use_id: null },
      ],
    } as unknown as SessionSdk
    const history = new SessionHistory(sdk, { get: () => ({}) } as never, Date.now, async () =>
      new Map([
        ["u1", "2026-12-20T09:15:00.000Z"],
        ["a1", "2026-12-20T09:16:30.000Z"],
      ]),
    )
    for (const read of [await history.messages(id, "C:/work"), await history.allMessages(id, "C:/work")])
      expect(read.map((m) => (m as { timestamp?: string }).timestamp)).toEqual(["2026-12-20T09:15:00.000Z", "2026-12-20T09:16:30.000Z", undefined])
  })
})
