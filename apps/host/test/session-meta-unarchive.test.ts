// Owner, 27 Dec: "this session right here for Codehouse is running it doesn't show in the sessions list on CNW or the
// desktop app". The archive is kept by the Claude Code conversation, which an ended copy and the running one share.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { SessionMetaStore, unarchiveWhenWorking } from "../src/session-meta.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-meta-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe("a session that works is not archived", () => {
  it("un-archives the conversation of a session working or waiting on you, and leaves an idle or ended one archived", async () => {
    const meta = new SessionMetaStore(path.join(dir, "sessions.json"))
    await meta.set("conv-1", { archived: true, title: "Codehouse" })
    for (const state of ["idle", "ended"]) expect(await unarchiveWhenWorking({ archived: true, sdkSessionId: "conv-1", state }, meta)).toBe(false)
    expect(meta.get("conv-1").archived).toBe(true)
    expect(await unarchiveWhenWorking({ archived: true, sdkSessionId: "conv-1", state: "starting" }, meta)).toBe(true)
    expect(meta.get("conv-1")).toMatchObject({ title: "Codehouse" })
    expect(meta.get("conv-1").archived).toBeUndefined()
    // Kept on disk, so a restart does not bring the archive back.
    expect(new SessionMetaStore(path.join(dir, "sessions.json")).get("conv-1").archived).toBeUndefined()
    // Nothing to do for one that is not archived, or has no conversation yet.
    expect(await unarchiveWhenWorking({ sdkSessionId: "conv-1", state: "waiting" }, meta)).toBe(false)
    expect(await unarchiveWhenWorking({ archived: true, state: "running" }, meta)).toBe(false)
  })
})
