// Owner, 18 Dec ("Ask - didnt work"): a question asked straight after its session started met Claude Code still loading
// the organisation's settings, and the session stopped with that error. It passes in seconds, so the session is started
// again on the same id and your message is sent again.
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { vi } from "vitest"
import { settingsStillLoading } from "../src/crash.js"
import { buildStack, type Stack } from "./stack.js"

const LOADING =
  "Claude Code returned an error result: Claude Code is still loading your organization's settings. ACN - Premium requires them before a session can start; this usually takes a few seconds."

let s: Stack
beforeAll(async () => {
  s = await buildStack()
}, 60000)
afterAll(() => s.stop())

describe("Claude Code still loading the organisation's settings", () => {
  it("is told apart from other stops", () => {
    expect(settingsStillLoading(LOADING)).toBe(true)
    expect(settingsStillLoading("Claude Code process exited with code 1")).toBe(false)
  })

  it("starts the session again under the same id and asks your message again", async () => {
    // The first turn never answers: Claude Code stops it with the settings error.
    s.sdk.turn = async () => new Promise<void>(() => undefined)
    const session = await s.manager.start({ cwd: s.repo })
    session.prompt("What did it change?")
    await vi.waitFor(() => expect(s.sdk.queries.at(-1)?.prompts).toEqual(["What did it change?"]))
    const before = s.sdk.queries.length
    s.sdk.turn = async (api) => api.say("It changed the parser.")
    s.sdk.queries.at(-1)?.crash(LOADING)
    await vi.waitFor(() => expect(s.sdk.queries.length).toBe(before + 1), { timeout: 15_000 })
    const again = s.manager.get(session.id)
    expect(again).toBeDefined()
    expect(again).not.toBe(session)
    await vi.waitFor(() => expect(s.sdk.queries.at(-1)?.prompts).toEqual(["What did it change?"]), { timeout: 15_000 })
    await vi.waitFor(() => expect(again?.info().state).toBe("idle"), { timeout: 15_000 })
    expect(again?.info().error).toBeUndefined()
    await again?.close()
  }, 30_000)

  it("leaves a session with no message waiting stopped, with the reason", async () => {
    s.sdk.turn = async (api) => api.say("Done.")
    const session = await s.manager.start({ cwd: s.repo })
    const before = s.sdk.queries.length
    s.sdk.queries.at(-1)?.crash(LOADING)
    await vi.waitFor(() => expect(session.info().state).toBe("error"))
    await new Promise((r) => setTimeout(r, 300))
    expect(s.sdk.queries.length).toBe(before)
  })
})
