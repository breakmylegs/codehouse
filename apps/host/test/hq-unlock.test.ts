// N35 (Everworld R-450): the founder's break-glass for an HQ-managed session: unlocked for 15 minutes, recorded first
// (no record, no unlock), and locked again by itself.
import { describe, expect, it } from "vitest"
import { HQ_UNLOCK_MS, HqUnlocks } from "../src/hq-unlock.js"

describe("unlocking an HQ-managed session for typing (N35)", () => {
  it("unlocks for 15 minutes once recorded, and locks again by itself", async () => {
    let now = 1_000_000
    const recorded: string[] = []
    const changed: string[] = []
    const u = new HqUnlocks({ audit: async (id) => (recorded.push(id), true), changed: (id) => changed.push(id), now: () => now })
    expect(u.until("s1")).toBeUndefined()
    const until = await u.unlock("s1")
    expect(until).toBe(new Date(1_000_000 + HQ_UNLOCK_MS).toISOString())
    expect(recorded).toEqual(["s1"])
    expect(changed).toEqual(["s1"])
    expect(u.until("s1")).toBe(until)
    now += HQ_UNLOCK_MS
    expect(u.until("s1")).toBeUndefined()
  })

  it("stays locked when the unlock cannot be recorded", async () => {
    const u = new HqUnlocks({ audit: async () => false, changed: () => undefined })
    await expect(u.unlock("s1")).rejects.toThrow(/stays locked/)
    expect(u.until("s1")).toBeUndefined()
  })
})
