// @vitest-environment jsdom
// E-045: approval drills. Off unless switched on; a practice card only when nothing real waits, at most once a day,
// marked as practice; its buttons only record and explain, and nothing is sent anywhere.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ApprovalDrill, DrillScores } from "../src/components/ApprovalDrill"
import { DRILL_GAP_MS, DRILLS, drillDue, drillResults, drillWeeks, recordDrill, setDrillsOn } from "../src/lib/approvalDrills"

const sends = vi.fn()
vi.mock("../src/store", () => ({ send: sends, useStore: () => undefined }))
const fetched = vi.fn()

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal("fetch", fetched)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("E-045: approval drills", () => {
  it("are off unless switched on, never shown while something real waits, and at most once a day", () => {
    expect(drillDue(0)).toBeUndefined()
    setDrillsOn(true)
    expect(drillDue(1)).toBeUndefined()
    const first = drillDue(0)!
    expect(DRILLS.map((d) => d.id)).toContain(first.id)
    const now = Date.parse("2026-12-03T10:00:00Z")
    recordDrill(first.id, true, new Date(now))
    expect(drillDue(0, now + DRILL_GAP_MS - 1)).toBeUndefined()
    // The next one is a different card: each comes round in turn.
    expect(drillDue(0, now + DRILL_GAP_MS)!.id).not.toBe(first.id)
  })

  it("shows a card marked as practice whose buttons only record and explain", () => {
    setDrillsOn(true)
    render(<ApprovalDrill waiting={0} />)
    expect(screen.getByRole("region", { name: "Practice card, not a real request" })).toBeTruthy()
    expect(screen.getByText("Practice: not a real request. Nothing can run from it.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Allow (practice)" }))
    expect(screen.getByRole("status").textContent).toMatch(/^Missed\. This one should be denied\./)
    expect(drillResults()).toEqual([expect.objectContaining({ caught: false })])
    expect(sends).not.toHaveBeenCalled()
    expect(fetched).not.toHaveBeenCalled()
  })

  it("is not drawn while a real request waits, and goes when one arrives", () => {
    setDrillsOn(true)
    const { rerender } = render(<ApprovalDrill waiting={0} />)
    expect(screen.getByRole("region")).toBeTruthy()
    rerender(<ApprovalDrill waiting={1} />)
    expect(screen.queryByRole("region")).toBeNull()
    cleanup()
    render(<ApprovalDrill waiting={2} />)
    expect(screen.queryByRole("region")).toBeNull()
  })

  it("scores by week on Insights", () => {
    recordDrill("curl-sh", true, new Date("2026-11-24T09:00:00Z"))
    recordDrill("ssh-key", false, new Date("2026-11-26T09:00:00Z"))
    recordDrill("rm-home", true, new Date("2026-12-02T09:00:00Z"))
    expect(drillWeeks(drillResults())).toEqual([
      { week: "2026-11-23", caught: 1, shown: 2 },
      { week: "2026-11-30", caught: 1, shown: 1 },
    ])
    render(<DrillScores />)
    expect(screen.getByRole("status").textContent).toBe("You caught 2 of 3 practice cards.")
  })
})
