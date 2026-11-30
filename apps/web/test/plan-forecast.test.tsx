// @vitest-environment jsdom
// E-007 (30 Nov; ADR 0042): when the 5-hour limit runs out at the present rate, and which sessions are spending it.
// Advice only: nothing is paused by it. Too few readings, or none rising, say nothing.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { forgetPlan, PlanMeter } from "../src/components/PlanMeter"
import { forecast, forecastText, recordReading, topShares } from "../src/lib/planForecast"
import { useStore, type UsageTotals } from "../src/store"

let usage: unknown = null
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string) => (url.startsWith("/api/plan-usage") ? { ok: true, status: 200, data: { usage } } : { ok: false, status: 404 })),
}))

const MIN = 60_000
const t = (costUsd: number): UsageTotals => ({ costUsd, inputTokens: 0, outputTokens: 0, turns: 1 })

beforeEach(() => {
  localStorage.clear()
  forgetPlan()
})
afterEach(cleanup)

describe("the 5-hour limit's forecast (E-007)", () => {
  it("says when it runs out at this rate, or that it lasts, and nothing from too little", () => {
    const now = Date.parse("2026-11-30T12:00:00Z")
    const reset = "2026-11-30T14:00:00Z"
    expect(forecast([{ at: now - 5 * MIN, percent: 10, resetsAt: reset }, { at: now, percent: 20, resetsAt: reset }], now)).toBeUndefined()
    expect(forecast([{ at: now - 30 * MIN, percent: 20, resetsAt: reset }, { at: now, percent: 20, resetsAt: reset }], now)).toBeUndefined()
    // 1% a minute from 40%: 60 minutes more, an hour before it resets.
    expect(forecast([{ at: now - 30 * MIN, percent: 10, resetsAt: reset }, { at: now, percent: 40, resetsAt: reset }], now)).toEqual({ kind: "before", at: now + 60 * MIN, resetsAt: Date.parse(reset) })
    expect(forecast([{ at: now - 60 * MIN, percent: 10, resetsAt: reset }, { at: now, percent: 20, resetsAt: reset }], now)).toEqual({ kind: "lasts", resetsAt: Date.parse(reset) })
    expect(forecastText({ kind: "lasts" })).toBe("At this rate it lasts until it resets.")
  })

  it("starts afresh with each window, and shares out what sessions spent since it began", () => {
    const reset = "2026-11-30T14:00:00Z"
    const n = Date.now()
    recordReading("k", { at: n - 2 * MIN, percent: 10, resetsAt: reset }, { a: t(5) })
    const kept = recordReading("k", { at: n - MIN, percent: 30, resetsAt: reset }, { a: t(9) })
    expect(kept.readings).toHaveLength(2)
    expect(kept.start).toEqual({ a: 5 })
    expect(recordReading("k", { at: n - MIN, percent: 30, resetsAt: reset }, undefined).readings).toHaveLength(2)
    const next = recordReading("k", { at: n, percent: 2, resetsAt: "2026-11-30T19:00:00Z" }, { a: t(9), b: t(1) })
    expect(next.readings).toHaveLength(1)
    expect(next.start).toEqual({ a: 9, b: 1 })
    expect(topShares({ a: 0, b: 0, c: 4 }, { a: t(6), b: t(2), c: t(4) })).toEqual([
      { id: "a", share: 75 },
      { id: "b", share: 25 },
    ])
  })

  it("shows it in the meter's panel, with the sessions spending most", async () => {
    const now = Date.now()
    const reset = new Date(now + 120 * MIN).toISOString()
    localStorage.setItem("codehouse.planReadings", JSON.stringify({ "main|5-hour limit": { readings: [{ at: now - 30 * MIN, percent: 10, resetsAt: reset }], start: { a: 0, b: 0 } } }))
    useStore.setState({
      usage: { bySession: { a: t(6), b: t(2) } },
      sessions: { a: { id: "a", title: "Billing fix" } as never, b: { id: "b", project: "docs" } as never },
    })
    usage = { limits: [{ label: "5-hour limit", percent: 40, resetsAt: reset, group: "session" }], at: new Date(now).toISOString() }
    render(<PlanMeter account="main" idle />)
    fireEvent.click(await screen.findByRole("button", { name: /Plan usage: 5-hour limit 40% used/ }))
    const note = within(screen.getByRole("group", { name: "Your plan limits" })).getByText(/At this rate you reach the limit at/)
    expect(note.textContent).toContain("Billing fix 75%, docs 25%")
    expect(note).toHaveAttribute("data-forecast", "before")
  })
})
