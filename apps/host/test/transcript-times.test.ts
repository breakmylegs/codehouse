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
