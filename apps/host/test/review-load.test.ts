// D-089, the review load meter: every pending change gets an estimate of the minutes to review it, from its files,
// lines and risk; a session making more review an hour than the capacity you set is warned about.
import { describe, expect, it } from "vitest"
import { estimateReview, overCapacity } from "../src/review-load.js"

describe("the review load meter (D-089)", () => {
  it("estimates the minutes to review a change from its files, lines and risk", () => {
    const small = estimateReview({ files: [{ added: 10, removed: 2 }], risk: 0, findings: 0 })
    expect(small).toEqual({ minutes: 1, basis: "1 file, 10 lines added and 2 removed" })
    const big = estimateReview({ files: Array.from({ length: 12 }, () => ({ added: 120, removed: 40 })), risk: 80, findings: 2 })
    expect(big.minutes).toBeGreaterThan(estimateReview({ files: Array.from({ length: 12 }, () => ({ added: 120, removed: 40 })), risk: 0, findings: 0 }).minutes)
    expect(big.basis).toBe("12 files, 1440 lines added and 480 removed, risk up to 80, 2 findings")
    expect(estimateReview({ files: [], risk: 0, findings: 0 }).minutes).toBe(0)
  })

  it("warns when the session makes more review an hour than your capacity, and not otherwise", () => {
    const est = { minutes: 90, basis: "x" }
    const now = Date.parse("2026-11-12T11:00:00Z")
    expect(overCapacity(est, "2026-11-12T10:00:00Z", now, 30)).toMatch(/about 90 minutes of review an hour, more than the 30 you set/)
    expect(overCapacity(est, "2026-11-12T08:00:00Z", now, 60)).toBeUndefined()
    expect(overCapacity(est, "2026-11-12T10:00:00Z", now, undefined)).toBeUndefined()
  })
})
