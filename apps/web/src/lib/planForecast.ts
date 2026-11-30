/**
 * E-007 (enhancements rank 7, 30 Nov; ADR 0042): when the plan's 5-hour limit runs out at the present rate, and which
 * sessions are spending it. Worked out in the window from the meter's own readings (each limit's percentage and when it
 * resets) and the Host's per-session spend: advice only, nothing is paused by it.
 */
import type { UsageTotals } from "../store"

export interface Reading {
  at: number
  percent: number
  resetsAt?: string
}

/** A rate read over less than this is too noisy to say anything. */
export const MIN_SPAN_MS = 10 * 60_000
/** Readings older than this are dropped. */
const KEEP_MS = 6 * 60 * 60_000
const KEY = "codehouse.planReadings"

interface Kept {
  readings: Reading[]
  /** Each session's spend when this window's first reading was taken, for its share since. */
  start?: Record<string, number>
}

function load(): Record<string, Kept> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}")
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, Kept>) : {}
  } catch {
    return {}
  }
}

/**
 * Adds a reading for one limit and gives what is kept for it. A new window (its reset time moved on, or its percentage
 * fell) starts afresh, with each session's spend as it is now.
 */
export function recordReading(key: string, r: Reading, spend: Record<string, UsageTotals> | undefined, now = Date.now()): Kept {
  const all = load()
  const old = all[key]
  const last = old?.readings.at(-1)
  // The same reading again (the meter's cache answers more than one pane) changes nothing.
  if (old && last && last.at === r.at) return old
  const fresh = !old || !last || last.resetsAt !== r.resetsAt || r.percent < last.percent
  const start = fresh ? Object.fromEntries(Object.entries(spend ?? {}).map(([id, t]) => [id, t.costUsd])) : old.start
  const readings = [...(fresh ? [] : old.readings.filter((x) => now - x.at < KEEP_MS)), r].slice(-200)
  const kept: Kept = { readings, ...(start ? { start } : {}) }
  all[key] = kept
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // Full or unavailable: the forecast waits for readings in this window's life.
  }
  return kept
}

export type Forecast = { kind: "before"; at: number; resetsAt?: number } | { kind: "lasts"; resetsAt?: number }

/**
 * At the rate since this window's first reading, when it reaches 100%: "before" it resets, or it "lasts" until then.
 * Undefined with less than ten minutes of readings, or when nothing is being used.
 */
export function forecast(readings: Reading[], now = Date.now()): Forecast | undefined {
  const first = readings[0]
  const last = readings.at(-1)
  if (!first || !last || last.at - first.at < MIN_SPAN_MS) return undefined
  const rate = (last.percent - first.percent) / (last.at - first.at)
  const resetsAt = last.resetsAt ? Date.parse(last.resetsAt) : undefined
  const reset = resetsAt !== undefined && !Number.isNaN(resetsAt) ? resetsAt : undefined
  if (last.percent >= 100) return { kind: "before", at: Math.min(now, last.at), ...(reset ? { resetsAt: reset } : {}) }
  if (rate <= 0) return undefined
  const at = last.at + (100 - last.percent) / rate
  if (reset !== undefined && at >= reset) return { kind: "lasts", resetsAt: reset }
  return { kind: "before", at, ...(reset ? { resetsAt: reset } : {}) }
}

/** The sessions spending most since the window began, with their share of it; the top three. */
export function topShares(start: Record<string, number> | undefined, spend: Record<string, UsageTotals> | undefined): Array<{ id: string; share: number }> {
  if (!start || !spend) return []
  const used = Object.entries(spend)
    .map(([id, t]) => ({ id, d: t.costUsd - (start[id] ?? 0) }))
    .filter((x) => x.d > 0)
  const total = used.reduce((n, x) => n + x.d, 0)
  if (total <= 0) return []
  return used
    .sort((a, b) => b.d - a.d)
    .slice(0, 3)
    .map((x) => ({ id: x.id, share: Math.round((x.d / total) * 100) }))
}

const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })

/** The forecast in words, for the meter's panel. */
export function forecastText(f: Forecast): string {
  if (f.kind === "lasts") return `At this rate it lasts until it resets${f.resetsAt ? ` at ${clock(f.resetsAt)}` : ""}.`
  return `At this rate you reach the limit at ${clock(f.at)}${f.resetsAt ? `, before it resets at ${clock(f.resetsAt)}` : ""}.`
}
