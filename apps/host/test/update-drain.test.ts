// N34 (Everworld R-406, owner FI-113): before Codehouse restarts for an update, running tool calls get up to two minutes
// to finish; a session mid-call is not cut short before that, and each session's wait is logged.
import { describe, expect, it } from "vitest"
import { drainToolCalls } from "../src/update-drain.js"

describe("draining tool calls before an update restart", () => {
  it("waits for each running call to finish, logging each session's wait, and stops waiting once none is running", async () => {
    let t = 0
    const running = new Map([
      ["a", 1],
      ["b", 2],
      ["idle", 0],
    ])
    const logged: string[] = []
    const r = await drainToolCalls(120_000, {
      sessions: () => [...running].map(([id, inFlight]) => ({ id, inFlight })),
      log: (l) => logged.push(l),
      now: () => t,
      sleep: async (ms) => {
        t += ms
        if (t === 5_000) running.set("a", 0)
        if (t === 30_000) running.set("b", 0)
      },
    })
    expect(r).toEqual({ sessions: 2, waitedSeconds: { a: 5, b: 30 }, cut: 0, tookSeconds: 30 })
    expect(logged.some((l) => l.includes("session a finished its tool calls after 5 s"))).toBe(true)
  })

  it("does not cut a session short before the cap, and leaves one still running at the cap to carry on after the restart", async () => {
    let t = 0
    const logged: string[] = []
    const r = await drainToolCalls(120_000, {
      sessions: () => [{ id: "long", inFlight: 1 }],
      log: (l) => logged.push(l),
      now: () => t,
      sleep: async (ms) => void (t += ms),
    })
    // It waited the whole two minutes for the call, then gave up waiting (it does not stop the call itself).
    expect(r.tookSeconds).toBe(120)
    expect(r.cut).toBe(1)
    expect(logged.at(-1)).toMatch(/still had a tool call running at the 120 s mark; it carries on after the restart/)
  })

  it("stops waiting when asked to (Cancel, Later, or automatic installs turned off: REV-024 L1)", async () => {
    let t = 0
    const stop = new AbortController()
    const r = await drainToolCalls(120_000, {
      sessions: () => [{ id: "long", inFlight: 1 }],
      log: () => undefined,
      now: () => t,
      signal: stop.signal,
      sleep: async (ms) => {
        t += ms
        if (t === 3_000) stop.abort("Cancel")
      },
    })
    expect(r.tookSeconds).toBe(3)
  })

  it("does not wait at all when nothing is running", async () => {
    const r = await drainToolCalls(120_000, { sessions: () => [{ id: "x", inFlight: 0 }], log: () => undefined, sleep: async () => expect.unreachable() })
    expect(r).toMatchObject({ sessions: 0, cut: 0 })
  })
})
