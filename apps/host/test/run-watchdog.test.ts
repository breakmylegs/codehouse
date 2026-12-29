// N3 (Everworld, 29 Dec): a routine run with no progress for a while, or running too long, is stopped and recorded so
// its routine goes on; a run that progresses, or ends, is left alone.
import { describe, expect, it } from "vitest"
import { RunWatchdog } from "../src/run-watchdog.js"

function setup() {
  let now = 0
  const states = new Map<string, string>()
  const stopped: string[] = []
  const recorded: Array<{ sessionId: string; why: string; minutes: number }> = []
  const w = new RunWatchdog({
    state: (id) => states.get(id),
    stop: async (id) => void (stopped.push(id), states.set(id, "ended")),
    record: async (e) => void recorded.push(e),
    now: () => now,
    idleMs: 15 * 60_000,
    maxMs: 60 * 60_000,
  })
  return { w, states, stopped, recorded, at: (min: number) => (now = min * 60_000) }
}

describe("the routine-run watchdog", () => {
  it("stops a run with no progress for 15 minutes, and one past 60, and records why", async () => {
    const s = setup()
    s.w.watch("stuck", "r1")
    s.w.watch("busy", "r1")
    s.states.set("stuck", "waiting")
    s.states.set("busy", "running")
    for (let m = 1; m <= 14; m++) {
      s.at(m)
      s.w.onRecord({ session: "busy" })
      expect(await s.w.check()).toEqual([])
    }
    s.at(15)
    s.w.onRecord({ session: "busy" })
    expect(await s.w.check()).toEqual(["stuck"])
    expect(s.recorded[0]).toMatchObject({ sessionId: "stuck", why: "idle", minutes: 15 })
    // Busy all along, but past the most a run may go on.
    for (let m = 16; m <= 59; m++) {
      s.at(m)
      s.w.onRecord({ session: "busy" })
      await s.w.check()
    }
    s.at(60)
    expect(await s.w.check()).toEqual(["busy"])
    expect(s.recorded[1]).toMatchObject({ sessionId: "busy", why: "too-long" })
  })

  it("R-368: a run with its own cap (an interval routine's two hours) goes on past the default 60 minutes", async () => {
    const s = setup()
    s.w.watch("long", "r1", 120 * 60_000)
    s.states.set("long", "running")
    for (let m = 1; m <= 119; m++) {
      s.at(m)
      s.w.onRecord({ session: "long" })
      expect(await s.w.check()).toEqual([])
    }
    s.at(120)
    expect(await s.w.check()).toEqual(["long"])
  })

  it("lets go of a run that ended or finished its turn", async () => {
    const s = setup()
    s.w.watch("done", "r1")
    s.states.set("done", "idle")
    s.at(30)
    expect(await s.w.check()).toEqual([])
    s.states.set("done", "running")
    s.at(90)
    expect(await s.w.check()).toEqual([])
    expect(s.stopped).toEqual([])
  })
})
