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
    // REV-041 M2: only Claude Code's own refusal at the start (after Codehouse's "could not bring back"), never the phrase
    // inside another message, such as a plugin's or a file's name.
    expect(settingsStillLoading(`Codehouse could not bring this session back: ${LOADING}`)).toBe(true)
    expect(settingsStillLoading("Claude Code is still loading your organisation's settings.")).toBe(true)
    expect(settingsStillLoading(`The kill switch stopped it: plugin "${LOADING}" was refused`)).toBe(false)
    expect(settingsStillLoading(`Refused by the floor: C:/x/Claude Code is still loading your organization's settings.txt`)).toBe(false)
  })

  // REV-041 H1, M1, L2: Close or Stop ends tries again pending at once; nothing starts afterwards.
  it("ends a start's tries again at once when you close or stop it, and starts nothing after", async () => {
    const real = s.deps.queryFn
    let tries = 0
    s.deps.settingsBackoffMs = [60_000, 60_000, 60_000]
    s.deps.queryFn = (() => {
      tries++
      throw new Error(LOADING)
    }) as unknown as typeof real
    try {
      for (const how of ["close", "stop"] as const) {
        tries = 0
        const id = how === "close" ? "01a2cc00-0000-7000-8000-00000000c105" : "01a2cc00-0000-7000-8000-0000000057a0"
        const opts = { cwd: s.repo, restore: { id, createdAt: "2026-12-31T10:00:00Z", wasRunning: false } }
        const shown: string[] = []
        const seen = (i: { id: string; state: string }) => i.id === id && shown.push(i.state)
        s.manager.on("session", seen)
        s.manager.expect(opts)
        const started = s.manager.start(opts).then(() => "started", (e: Error) => e.message)
        await vi.waitFor(() => expect(tries).toBe(1))
        const t0 = Date.now()
        if (how === "close") await s.manager.closeByYou(id)
        else expect(s.manager.cancelRetries(id)).toBe(true)
        expect(await started).not.toBe("started")
        expect(Date.now() - t0).toBeLessThan(5_000)
        await new Promise((r) => setTimeout(r, 100))
        expect(tries).toBe(1)
        s.manager.off("session", seen)
        // Closed: put away as ended, so it is not kept to bring back; never shown as failed.
        if (how === "close") expect(shown.at(-1)).toBe("ended")
      }
    } finally {
      s.deps.queryFn = real
      delete s.deps.settingsBackoffMs
    }
  }, 60_000)

  // REV-041 H1, H2: a running session refused for the settings, closed while it waits to start again, is not started
  // again and ends (so it is not kept to bring back at the next start).
  it("does not start a session again that you closed while it waited, and ends it", async () => {
    s.sdk.turn = async (api) => api.say("Done.")
    s.deps.settingsBackoffMs = [60_000, 60_000, 60_000]
    try {
      const session = await s.manager.start({ cwd: s.repo })
      const before = s.sdk.queries.length
      s.sdk.queries.at(-1)?.crash(LOADING)
      await vi.waitFor(() => expect(session.info().state).toBe("error"))
      await s.manager.closeByYou(session.id)
      expect(session.info().state).toBe("ended")
      await new Promise((r) => setTimeout(r, 300))
      expect(s.sdk.queries.length).toBe(before)
      expect(s.manager.get(session.id)).toBe(session)
    } finally {
      delete s.deps.settingsBackoffMs
    }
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

  // R-473 (Everworld, 31 Dec): before, a session with no message waiting was left ended, and could not be closed.
  it("starts a session with no message waiting again too, asking nothing", async () => {
    s.sdk.turn = async (api) => api.say("Done.")
    const session = await s.manager.start({ cwd: s.repo })
    const before = s.sdk.queries.length
    s.sdk.queries.at(-1)?.crash(LOADING)
    await vi.waitFor(() => expect(s.sdk.queries.length).toBe(before + 1), { timeout: 15_000 })
    const again = s.manager.get(session.id)
    expect(again).toBeDefined()
    expect(again).not.toBe(session)
    await vi.waitFor(() => expect(again?.info().state).toBe("idle"), { timeout: 15_000 })
    expect(s.sdk.queries.at(-1)?.prompts ?? []).toEqual([])
    await again?.close()
  }, 30_000)

  // R-473: a start Claude Code refuses while loading the settings (a new session, a routine run, a restore) is tried
  // again after each wait; anything else fails at once.
  it("tries a refused start again, then gives up with the reason", async () => {
    const real = s.deps.queryFn
    let refusals = 2
    s.deps.settingsBackoffMs = [20, 20, 20]
    s.deps.queryFn = ((...a: Parameters<typeof real>) => {
      if (refusals-- > 0) throw new Error(LOADING)
      return real(...a)
    }) as typeof real
    const logged = s.logs.length
    try {
      const ok = await s.manager.start({ cwd: s.repo })
      expect(refusals).toBe(-1)
      expect(s.logs.slice(logged).filter((l) => /still loading the organisation's settings; trying again/.test(l))).toHaveLength(2)
      await ok.close()
      // Refused every time: three tries again, then the reason.
      refusals = 99
      await expect(s.manager.start({ cwd: s.repo })).rejects.toThrow(/still loading/)
      expect(refusals).toBe(95)
      // Anything else is not tried again.
      s.deps.queryFn = (() => {
        throw new Error("Claude Code process exited with code 1")
      }) as unknown as typeof real
      await expect(s.manager.start({ cwd: s.repo })).rejects.toThrow(/code 1/)
    } finally {
      s.deps.queryFn = real
      delete s.deps.settingsBackoffMs
    }
  }, 60_000)
})
