// FI-163 (2 Jan 2027): a line every ten minutes with the Host's program starts, CPU and event-loop lateness.
import { describe, expect, it } from "vitest"
import { pulseWords, startPulse } from "../src/host-pulse.js"

describe("the Host's pulse (FI-163)", () => {
  it("says the starts a minute, on the loop and off it, the CPU and how late the loop ran", () => {
    expect(pulseWords({ startsOnLoop: 4, startsOffThread: 16, perMinute: 2, cpuPercent: 3.25, p50Ms: 21, p99Ms: 480.4, maxMs: 9100 })).toBe(
      "pulse: 20 program starts (2.0 a minute; 4 on the event loop, 16 by the starter threads), Host CPU 3.3%, event loop late p50 21 ms, p99 480 ms, worst 9100 ms",
    )
  })

  it("logs a line each interval and stops when told", async () => {
    const lines: string[] = []
    const stop = startPulse((l) => lines.push(l), 50)
    await new Promise((r) => setTimeout(r, 180))
    stop()
    const n = lines.length
    expect(n).toBeGreaterThanOrEqual(2)
    expect(lines[0]).toMatch(/^pulse: \d+ program starts/)
    await new Promise((r) => setTimeout(r, 120))
    expect(lines.length).toBe(n)
  })
})
