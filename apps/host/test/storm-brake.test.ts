import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { StormBrake, stormLimit, STORM_WINDOW_MS } from "../src/storm-brake.js"
import { buildStack, type Stack } from "./stack.js"

describe("E-017: the escalation storm brake", () => {
  it("trips once at the limit within five minutes, and counts nothing older", () => {
    let now = 0
    const b = new StormBrake({ limit: () => 3, now: () => now })
    expect(b.note("Bash", "git-remote")).toBe(false)
    now = STORM_WINDOW_MS + 1
    expect(b.note("Bash", "git-remote")).toBe(false)
    expect(b.note("WebFetch", "tainted-fetch")).toBe(false)
    expect(b.tripped).toBeUndefined()
    expect(b.note("Bash", "git-remote")).toBe(true)
    expect(b.note("Bash", "git-remote")).toBe(false)
    const s = b.take()
    expect(s).toMatchObject({ count: 3, kinds: [{ what: "Bash (git-remote)", n: 2 }, { what: "WebFetch (tainted-fetch)", n: 1 }] })
    expect(s?.words).toMatch(/^3 requests to you in 1 minute, mostly Bash \(git-remote\) 2, WebFetch \(tainted-fetch\) 1\./)
    expect(b.tripped).toBeUndefined()
    expect(b.note("Bash", "x")).toBe(false)
  })

  it("is on at 8 unless switched off, and keeps a chosen limit between 3 and 50", () => {
    expect(stormLimit(undefined)).toBe(8)
    expect(stormLimit({ off: true, limit: 5 })).toBeUndefined()
    expect(stormLimit({ limit: 1 })).toBe(3)
    expect(stormLimit({ limit: 500 })).toBe(50)
    const off = new StormBrake({ limit: () => undefined })
    for (let i = 0; i < 20; i++) expect(off.note("Bash", "x")).toBe(false)
  })
})

describe("E-017: a session that sends a storm of requests", () => {
  let s: Stack
  beforeAll(async () => {
    s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000, config: { stormBrake: { limit: 3 } } })
  }, 120_000)
  afterAll(() => s?.stop())

  it(
    "is paused at the end of its turn, recorded with what it asked, and starts again only when you start it",
    async () => {
      s.sdk.turn = async (api) => {
        for (let i = 0; i < 3; i++) {
          const call = api.callTool("Bash", { command: `pip install storm-pkg-${i}` }, { toolUseId: `storm-${i}` })
          await s.waitForPending()
          s.broker.resolve(s.pendingId(), { kind: "decision", decision: "deny" }, "desktop")
          await call
        }
      }
      const session = await s.manager.start({ cwd: s.repo, mode: "default" })
      const paused = new Promise<void>((resolve) => session.on("state", (i) => i.paused && resolve()))
      session.prompt("go")
      await paused
      expect(session.info().paused).toMatchObject({ reason: "storm" })
      const rec = s.records().find((r) => r.event === "storm_brake")
      expect(rec).toMatchObject({ verdict: expect.objectContaining({ ruleId: "storm-brake" }) })
      expect(await session.resume("limit-reset")).toBe(false)
      expect(await session.resume("you")).toBe(true)
      expect(session.info().paused).toBeUndefined()
    },
    180_000,
  )
})
