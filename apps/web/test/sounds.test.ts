// @vitest-environment jsdom
// E-037: sound cues, off unless switched on, never in quiet hours or while you share your screen.
import { describe, expect, it } from "vitest"
import { inQuiet, mayPlay, readSounds, writeSounds } from "../src/lib/sounds"

const at = (iso: string) => new Date(iso)
const night = { start: "22:00", end: "07:00", tz: "UTC" }
const base = { on: true, now: at("2026-12-03T12:00:00Z"), sharing: false, focused: true }

describe("E-037: sound cues", () => {
  it("are off unless switched on, and kept for this window", () => {
    localStorage.clear()
    expect(readSounds()).toEqual({ on: false })
    writeSounds(true)
    expect(readSounds()).toEqual({ on: true })
    expect(mayPlay("needs-you", { ...base, on: false })).toBe(false)
  })

  it("never sound during quiet hours, across midnight, in their own time zone", () => {
    expect(inQuiet(at("2026-12-03T23:30:00Z"), night)).toBe(true)
    expect(inQuiet(at("2026-12-03T06:59:00Z"), night)).toBe(true)
    expect(inQuiet(at("2026-12-03T07:00:00Z"), night)).toBe(false)
    expect(inQuiet(at("2026-12-03T13:00:00Z"), { start: "12:00", end: "14:00", tz: "UTC" })).toBe(true)
    expect(inQuiet(at("2026-12-03T13:00:00Z"), { start: "12:00", end: "14:00", tz: "Asia/Tokyo" })).toBe(false)
    expect(mayPlay("needs-you", { ...base, now: at("2026-12-03T23:30:00Z"), quiet: night })).toBe(false)
  })

  it("never sound while you share your screen", () => {
    expect(mayPlay("needs-you", { ...base, sharing: true })).toBe(false)
  })

  it("sound for what needs you at once, and for a finished or failed turn only when you are away and it took a while", () => {
    expect(mayPlay("needs-you", base)).toBe(true)
    expect(mayPlay("finished", { ...base, durationMs: 120_000 })).toBe(false)
    expect(mayPlay("failed", { ...base, focused: false, durationMs: 120_000 })).toBe(true)
    expect(mayPlay("finished", { ...base, focused: false, durationMs: 1_000 })).toBe(false)
  })
})
