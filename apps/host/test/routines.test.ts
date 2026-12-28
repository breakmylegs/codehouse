// B34: routines start as normal sessions on their days and times, once a day at most, through every check.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it, vi } from "vitest"
import {
  checkRoutine,
  isDue,
  routineSessionOptions,
  RoutineScheduler,
  RoutineStore,
  type Routine,
} from "../src/routines.js"

// Mac fork: a full folder in this system's own form (C:\dev\shop is /dev/shop on a Mac).
const F = (p: string) => (process.platform === "win32" ? p : p.replace(/^[A-Za-z]:/, "").replace(/\\/g, "/"))

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-routines-"))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
// Wednesday 4 November 2026, local time.
const at = (h: number, m: number, day = 4) => new Date(2026, 10, day, h, m)
const morning: Routine = {
  id: "r1",
  name: "Triage",
  folder: F("C:/dev/shop"),
  prompt: "Look at the new issues and sort them.",
  time: "07:30",
  days: ["mon", "tue", "wed", "thu", "fri"],
  enabled: true,
}

describe("a routine", () => {
  it("is due on its days, from its time and for an hour after, once a day", () => {
    expect(isDue(morning, at(7, 29))).toBe(false)
    expect(isDue(morning, at(7, 30))).toBe(true)
    expect(isDue(morning, at(8, 15))).toBe(true)
    expect(isDue(morning, at(8, 31))).toBe(false)
    expect(isDue(morning, at(7, 30, 7))).toBe(false) // Saturday
    expect(isDue({ ...morning, lastRun: "2026-11-04" }, at(7, 45))).toBe(false)
    expect(isDue({ ...morning, enabled: false }, at(7, 45))).toBe(false)
  })

  it("is refused without a full folder, a prompt, a time or a day", () => {
    expect(() => checkRoutine({ ...morning, folder: "shop" })).toThrow(/full folder path/)
    expect(() => checkRoutine({ ...morning, prompt: " " })).toThrow(/prompt/)
    expect(() => checkRoutine({ ...morning, time: "7:30" })).toThrow(/time/)
    expect(() => checkRoutine({ ...morning, days: [] })).toThrow(/day/)
  })

  it("a one-off that has run runs again once given a new time, and an edit that keeps its time does not re-arm it (R-304)", async () => {
    const store = new RoutineStore(path.join(dir, "rearm.json"))
    const first = await store.put({ ...morning, id: undefined, days: [], once: "2026-11-04T09:00" })
    await store.ran(first.id, at(9, 1))
    expect(isDue(store.list()[0]!, at(9, 30))).toBe(false)
    // A new prompt alone: still done.
    await store.put({ ...store.list()[0]!, prompt: "Another prompt." })
    expect(store.list()[0]!.lastRun).toBe("2026-11-04")
    // A new time: due at it, the same day.
    await store.put({ ...store.list()[0]!, once: "2026-11-04T11:37" })
    expect(store.list()[0]!.lastRun).toBeUndefined()
    expect(isDue(store.list()[0]!, at(11, 40))).toBe(true)
    // A routine on days keeps its day whatever is changed, so an edit never runs it twice a day.
    const daily = await store.put({ ...morning, id: undefined, name: "Daily" })
    await store.ran(daily.id, at(7, 31))
    await store.put({ ...store.list().find((r) => r.id === daily.id)!, time: "08:00" })
    expect(store.list().find((r) => r.id === daily.id)!.lastRun).toBe("2026-11-04")
  })

  it("starts once at its time, is not tried again that day if the start fails, and is kept on disk", async () => {
    const file = path.join(dir, "routines.json")
    fs.writeFileSync(file, JSON.stringify({ version: 1, routines: [], newer: { kept: true } }))
    const store = new RoutineStore(file)
    const saved = await store.put(morning)
    let now = at(7, 31)
    const start = vi.fn(async () => {
      throw new Error("the kill switch is engaged")
    })
    const s = new RoutineScheduler({ store, start, log: () => undefined, now: () => now })
    await s.check()
    await s.check()
    expect(start).toHaveBeenCalledTimes(1)
    expect(start).toHaveBeenCalledWith(
      expect.objectContaining({ id: saved.id, prompt: morning.prompt }),
    )
    // The next working day it runs again.
    now = at(7, 35, 5)
    await s.check()
    expect(start).toHaveBeenCalledTimes(2)
    const onDisk = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>
    expect(onDisk.newer).toEqual({ kept: true })
    expect(new RoutineStore(file).list()[0]).toMatchObject({
      name: "Triage",
      lastRun: "2026-11-05",
    })
    expect(await store.remove(saved.id)).toBe(true)
    expect(store.list()).toEqual([])
  })

  it("keeps its runs for the review inbox, newest first and the latest 50, and runs in a worktree when asked (G23)", async () => {
    const file = path.join(dir, "runs.json")
    const store = new RoutineStore(file)
    const saved = await store.put({ ...morning, worktree: true, phone: true })
    expect(saved).toMatchObject({ worktree: true, phone: true })
    expect(checkRoutine({ ...morning, phone: "yes" as never })).not.toHaveProperty("phone")
    expect(checkRoutine({ ...morning, worktree: "yes" as never })).not.toHaveProperty("worktree")
    for (let i = 0; i < 52; i++)
      await store.noteRun({
        routineId: saved.id,
        name: "Triage",
        sessionId: `s${i}`,
        at: `2026-11-09T0${i % 10}:00:00Z`,
        ...(i % 2 ? { branch: `codehouse/${i}` } : {}),
      })
    const again = new RoutineStore(file)
    expect(again.list()[0]?.worktree).toBe(true)
    expect(routineSessionOptions(again.list()[0]!)).toEqual({
      cwd: morning.folder,
      mode: "default",
      worktree: {},
      unattended: true,
    })
    // R-278: a routine's session is one no one is watching, for unattended.refuse.
    expect(routineSessionOptions(morning)).toEqual({ cwd: morning.folder, mode: "default", unattended: true })
    const runs = again.runs()
    expect(runs).toHaveLength(50)
    expect(runs[0]).toMatchObject({ sessionId: "s51", branch: "codehouse/51" })
    expect(runs.at(-1)?.sessionId).toBe("s2")
  })
})
