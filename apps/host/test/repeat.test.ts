// /loop: your prompt repeated in a session, now and then every interval while it is idle, up to its limit; each run
// recorded first; Stop, the kill switch and the session's end stop it. Claude Code's own scheduling stays denied.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { repeatProblem } from "../src/sessions.js"
import { buildStack, type Stack } from "./stack.js"

let s: Stack
beforeAll(async () => {
  s = await buildStack({ hardTimeoutMs: 1500, phoneExpiryMs: 800 })
}, 60000)
afterAll(() => s.stop())
afterEach(() => vi.restoreAllMocks())

const runs = () => s.records().filter((r) => r.event === "repeat_run")
const idle = async (session: { info(): { state: string } }) => vi.waitFor(() => expect(session.info().state).toBe("idle"))

describe("a repeating prompt", () => {
  it("is sent at once and then each interval, recorded each time, and ends after its runs", async () => {
    s.sdk.turn = async (api) => api.say("Checked.")
    const session = await s.manager.start({ cwd: s.repo })
    await idle(session)
    const before = runs().length
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    try {
      await session.setRepeat({ prompt: "check the build", everySeconds: 60, max: 2 })
      await vi.waitFor(() => expect(s.sdk.queries.at(-1)?.prompts).toEqual(["check the build"]))
      expect(session.info().repeat).toMatchObject({ prompt: "check the build", everySeconds: 60, done: 1, max: 2 })
      await idle(session)
      await vi.advanceTimersByTimeAsync(60_000)
      await vi.waitFor(() => expect(s.sdk.queries.at(-1)?.prompts).toEqual(["check the build", "check the build"]))
      await vi.waitFor(() => expect(session.info().repeat).toBeUndefined())
    } finally {
      vi.useRealTimers()
    }
    expect(runs().length - before).toBe(2)
    expect(s.records().filter((r) => r.event === "settings_changed" && r.verdict.ruleId === "repeat-set").length).toBeGreaterThan(0)
  })

  it("waits while the session works, and stops with Stop or the kill switch", async () => {
    let release!: () => void
    s.sdk.turn = () => new Promise<void>((r) => (release = r))
    const session = await s.manager.start({ cwd: s.repo })
    await idle(session)
    session.prompt("a long job")
    await vi.waitFor(() => expect(session.info().state).toBe("running"))
    await session.setRepeat({ prompt: "and again", everySeconds: 60 })
    // Busy: once the run would have been recorded, nothing is sent yet, and it is still set.
    await new Promise((r) => setTimeout(r, 300))
    expect(s.sdk.queries.at(-1)?.prompts).toEqual(["a long job"])
    expect(session.info().repeat?.done).toBe(0)
    await session.stop()
    release()
    expect(session.info().repeat).toBeUndefined()

    s.sdk.turn = async (api) => api.say("ok")
    const other = await s.manager.start({ cwd: s.repo })
    await idle(other)
    vi.spyOn(s.kill, "isEngaged").mockReturnValue(true)
    await other.setRepeat({ prompt: "never sent", everySeconds: 60 })
    expect(other.info().repeat).toBeUndefined()
    expect(s.sdk.queries.at(-1)?.prompts ?? []).not.toContain("never sent")
  })

  // REV-046 M1: Stop now interrupts the turn only (R-479), so the repeat must end on an interrupt from you too; one from
  // the loop guard or a limit leaves it set.
  it("ends with an interrupt from you, as with Stop", async () => {
    let release!: () => void
    s.sdk.turn = () => new Promise<void>((r) => (release = r))
    const session = await s.manager.start({ cwd: s.repo })
    await idle(session)
    session.prompt("a long job")
    await vi.waitFor(() => expect(session.info().state).toBe("running"))
    await session.setRepeat({ prompt: "and again", everySeconds: 60 })
    expect(session.info().repeat).toBeDefined()
    await session.interrupt("loop")
    expect(session.info().repeat).toBeDefined()
    await session.interrupt("you")
    release()
    expect(session.info().repeat).toBeUndefined()
  })

  it("is refused when it cannot be recorded, and only with a prompt, an interval of 1 minute to a day, and 1 to 100 runs", async () => {
    const session = await s.manager.start({ cwd: s.repo })
    const original = s.audit.record.bind(s.audit)
    s.audit.record = async (e) => (e.tool === "repeat" ? false : original(e))
    try {
      await expect(session.setRepeat({ prompt: "x", everySeconds: 60 })).rejects.toThrow(/could not be recorded/)
    } finally {
      s.audit.record = original
    }
    expect(session.info().repeat).toBeUndefined()
    expect([
      repeatProblem({ prompt: " ", everySeconds: 60 }),
      repeatProblem({ prompt: "x", everySeconds: 30 }),
      repeatProblem({ prompt: "x", everySeconds: 60, max: 101 }),
      repeatProblem({ prompt: "x", everySeconds: 600, max: 5 }),
    ]).toEqual([expect.stringMatching(/prompt/), expect.stringMatching(/1 minute/), expect.stringMatching(/1 to 100/), undefined])
  })
})
