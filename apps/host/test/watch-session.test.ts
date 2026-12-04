// E-048: "Tell me when this one finishes": a session you asked to hear about tells the desktop, the phone and the push
// channels once, when its turn ends, with the project only; then it is forgotten.
import { describe, expect, it } from "vitest"
import { watchedResult, type Watched } from "../src/watch-session.js"
import { buildStack } from "./stack.js"

function fake(watched: boolean) {
  const events: Array<{ type: string; data: Record<string, unknown> }> = []
  const s: Watched & { events: typeof events; on: boolean } = {
    on: watched,
    events,
    get watched() {
      return this.on
    },
    project: "shop",
    watch(on) {
      this.on = on
    },
    emit(_e, ev) {
      events.push(ev)
    },
  }
  return s
}

describe("E-048: tell me when this one finishes", () => {
  it("tells once when the watched session's turn ends, and nothing for others", async () => {
    const told: string[] = []
    const tell = { phone: async (t: string, _b: string, p: string) => told.push(`phone ${t} ${p}`), note: async (t: string, _b: string, p: string) => told.push(`note ${t} ${p}`) }
    const s = fake(true)
    expect(watchedResult(s, { type: "assistant" }, tell)).toBe(false)
    expect(watchedResult(s, { type: "result", subtype: "success" }, tell)).toBe(true)
    expect(s.events).toEqual([{ type: "watch_done", data: { failed: false } }])
    expect(told).toEqual(["phone Turn finished shop", "note turn finished shop"])
    expect(s.watched).toBe(false)
    // Once only.
    expect(watchedResult(s, { type: "result" }, tell)).toBe(false)
    const f = fake(true)
    watchedResult(f, { type: "result", is_error: true }, tell)
    expect(f.events[0]!.data).toEqual({ failed: true })
    expect(watchedResult(fake(false), { type: "result" }, tell)).toBe(false)
  })

  it("is a session's own flag, in its info until it is told", async () => {
    const st = await buildStack({ hardTimeoutMs: 20_000 })
    try {
      const session = await st.manager.start({ cwd: st.repo })
      expect(session.info()).not.toHaveProperty("watched")
      session.watch(true)
      expect(session.info()).toMatchObject({ watched: true })
      session.watch(false)
      expect(session.info()).not.toHaveProperty("watched")
      await session.close()
    } finally {
      await st.stop()
    }
  }, 60_000)
})
