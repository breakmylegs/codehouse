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
})
