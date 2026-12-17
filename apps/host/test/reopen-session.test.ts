// Owner, 17 Dec: "for sessions that have been closed I want to be able to reopen them". A closed session starts again
// on the same conversation under the same id, so it keeps its place in the sidebar; one still open is refused.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { buildStack, type Stack } from "./stack.js"

describe("reopening a closed session", () => {
  let s: Stack
  beforeAll(async () => {
    s = await buildStack({ hardTimeoutMs: 1500, phoneExpiryMs: 800 })
  }, 60000)
  afterAll(() => s.stop())

  it("starts it again under the same id, on the same conversation", async () => {
    s.sdk.turn = async (api) => api.say("done")
    const session = await s.manager.start({ cwd: s.repo })
    await vi.waitFor(() => expect(session.info().state).toBe("idle"))
    session.prompt("hello")
    await vi.waitFor(() => expect(session.info().sdkSessionId).toBeTruthy())
    await vi.waitFor(() => expect(session.info().state).toBe("idle"))
    const conversation = session.info().sdkSessionId
    await session.close()
    expect(session.info().state).toBe("ended")

    const again = await s.manager.reopen(session.id)
    expect(again.id).toBe(session.id)
    expect(s.sdk.queries.at(-1)?.options).toMatchObject({ resume: conversation })
    await vi.waitFor(() => expect(again.info().state).toBe("idle"))
    expect(s.manager.get(session.id)).toBe(again)
  })

  it("refuses one that is still open, and one that does not exist", async () => {
    const open = await s.manager.start({ cwd: s.repo })
    await vi.waitFor(() => expect(open.info().state).toBe("idle"))
    await expect(s.manager.reopen(open.id)).rejects.toThrow(/still open/)
    await expect(s.manager.reopen("no-such-session")).rejects.toThrow(/not open/)
  })
})
