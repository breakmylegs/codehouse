// N25 (Everworld R-379): a held event loop is noted with how long, once per quiet period, so the next slow spell shows
// which process was stuck. Nothing is said while the loop keeps time.
import { afterEach, describe, expect, it, vi } from "vitest"
import { watchStalls } from "../src/node/stalls.js"

afterEach(() => vi.useRealTimers())

describe("watchStalls", () => {
  it("says nothing while the loop keeps time, and notes a held loop with its length, once per quiet period", () => {
    vi.useFakeTimers()
    let clock = 0
    const said: string[] = []
    const w = watchStalls("Host", (l) => said.push(l), { everyMs: 500, limitMs: 1_000, quietMs: 10_000, now: () => clock })
    const tick = (lateBy = 0) => {
      clock += 500 + lateBy
      vi.advanceTimersByTime(500)
    }
    for (let i = 0; i < 10; i++) tick()
    expect(said).toEqual([])
    // Held for 4 s: noted.
    tick(4_000)
    expect(said).toEqual(["stall: the Host's event loop was held for 4000 ms"])
    // Two more within the quiet period are counted, not said, and the next note gives the longest and the count.
    tick(2_000)
    tick(3_000)
    expect(said).toHaveLength(1)
    for (let i = 0; i < 4; i++) tick()
    tick(1_500)
    expect(said[1]).toBe("stall: the Host's event loop was held for 3000 ms (3 times since the last note)")
    // REV-018 F6: a stall during the quiet period is said once it ends, though the loop keeps time after it.
    tick(2_500)
    expect(said).toHaveLength(2)
    for (let i = 0; i < 25; i++) tick()
    expect(said[2]).toBe("stall: the Host's event loop was held for 2500 ms")
    w.stop()
  })

  // N36 (31 Dec): when stalls repeat, where the time goes is sampled, once, and not again until the gap has passed.
  it("samples where the time goes when stalls repeat, at most once per gap", () => {
    vi.useFakeTimers()
    let clock = 0
    const sampled: number[] = []
    const w = watchStalls("Host", () => undefined, {
      everyMs: 500,
      limitMs: 1_000,
      now: () => clock,
      profiling: { after: 3, forMs: 20_000, gapMs: 30 * 60_000, profile: async (ms) => void sampled.push(ms) },
    })
    const tick = (lateBy = 0) => {
      clock += 500 + lateBy
      vi.advanceTimersByTime(500)
    }
    tick(2_000)
    tick(2_000)
    expect(sampled).toEqual([])
    tick(2_000)
    expect(sampled).toEqual([20_000])
    // More stalls straight after: not sampled again within the gap.
    for (let i = 0; i < 6; i++) tick(2_000)
    expect(sampled).toHaveLength(1)
    // Stalls spread more than a minute apart never reach three in a minute.
    clock += 31 * 60_000
    tick(2_000)
    clock += 61_000
    tick(2_000)
    clock += 61_000
    tick(2_000)
    expect(sampled).toHaveLength(1)
    w.stop()
  })
})

describe("topSelfTime", () => {
  it("names the functions with the most time of their own, idle left out", async () => {
    const { topSelfTime } = await import("../src/node/stall-profile.js")
    const node = (id: number, functionName: string, url: string, lineNumber: number, hitCount: number) => ({ id, callFrame: { functionName, url, lineNumber }, hitCount })
    const top = topSelfTime({
      startTime: 0,
      endTime: 10_000_000,
      nodes: [
        node(1, "(idle)", "", -1, 500),
        node(2, "forEachLineBackward", "file:///C:/app/packages/shared/dist/audit/lines.js", 89, 300),
        node(3, "parse", "", -1, 150),
        node(4, "forEachLineBackward", "file:///C:/app/packages/shared/dist/audit/lines.js", 89, 50),
      ],
    })
    expect(top[0]).toEqual({ name: "forEachLineBackward", where: "audit/lines.js:90", ms: 3500, share: 35 })
    expect(top[1]).toMatchObject({ name: "parse", where: "(native)" })
    expect(top.some((t) => t.name === "(idle)")).toBe(false)
  })

  // N36 (1 Jan): the Host's time was in spawn; this says whose calls of it, by the two nearest functions of our own.
  it("says who called a native function, by the nearest functions of our own", async () => {
    const { callersOf } = await import("../src/node/stall-profile.js")
    const n = (id: number, functionName: string, url: string, lineNumber: number, hitCount: number, children: number[] = []) => ({ id, callFrame: { functionName, url, lineNumber }, hitCount, children })
    const who = callersOf(
      {
        startTime: 0,
        endTime: 10_000_000,
        nodes: [
          n(1, "(root)", "", -1, 0, [2, 6]),
          n(2, "scanSessions", "file:///C:/app/dist/main.mjs", 99, 0, [3]),
          n(3, "run", "file:///C:/app/dist/main.mjs", 10, 0, [4]),
          n(4, "execFile", "node:child_process", 1, 0, [5]),
          n(5, "spawn", "", -1, 60),
          n(6, "checkpoint", "file:///C:/app/dist/main.mjs", 500, 0, [7]),
          n(7, "spawn", "", -1, 40),
        ],
      },
      "spawn",
    )
    expect(who).toEqual([
      { caller: "run (dist/main.mjs:11) < scanSessions (dist/main.mjs:100)", ms: 6000 },
      { caller: "checkpoint (dist/main.mjs:501)", ms: 4000 },
    ])
  })

  it("samples this process for real and says so in one line", async () => {
    const { profileFor } = await import("../src/node/stall-profile.js")
    const said: string[] = []
    const busy = setInterval(() => {
      const until = Date.now() + 20
      while (Date.now() < until) Math.sqrt(Math.random())
    }, 25)
    await profileFor(300, (l) => said.push(l), "test")
    clearInterval(busy)
    expect(said).toHaveLength(1)
    expect(said[0]).toMatch(/^stall profile: the test over 0 s, by time of its own: /)
  })
})
