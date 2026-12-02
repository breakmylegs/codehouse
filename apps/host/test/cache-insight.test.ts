import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { BREAK_MIN_TOKENS, CACHE_LIFETIME_MS, cacheInsight, type TurnCache } from "../src/cache-insight.js"
import { buildStack, type Stack } from "./stack.js"

const turn = (over: Partial<TurnCache> = {}): TurnCache => ({
  startedAt: 0,
  endedAt: 1_000,
  model: "claude-opus-5-5",
  input: 100,
  cacheRead: 50_000,
  cacheWrite: 500,
  ...over,
})

describe("E-019: the prompt cache, and what broke it", () => {
  it("gives the share of input read from the cache", () => {
    const r = cacheInsight([turn({ input: 100, cacheRead: 800, cacheWrite: 100 }), turn({ input: 0, cacheRead: 1_000, cacheWrite: 0 })])
    expect(r).toMatchObject({ turns: 2, readTokens: 1_800, writeTokens: 100, inputTokens: 100 })
    expect(r.share).toBeCloseTo(0.9)
    expect(cacheInsight([]).share).toBeUndefined()
  })

  it("names the cause of each turn that wrote the cache again, and never the first turn or ordinary growth", () => {
    const t0 = turn({ cacheRead: 0, cacheWrite: 40_000, endedAt: 1_000 })
    const model = turn({ startedAt: 2_000, endedAt: 3_000, model: "claude-sonnet-5-5", cacheRead: 0, cacheWrite: 40_000 })
    const instr = turn({ startedAt: 4_000, endedAt: 5_000, model: "claude-sonnet-5-5", cacheRead: 1_000, cacheWrite: 40_000, instructionsChanged: true })
    const idle = turn({ startedAt: 5_000 + CACHE_LIFETIME_MS + 120_000, endedAt: 5_000 + CACHE_LIFETIME_MS + 130_000, model: "claude-sonnet-5-5", cacheRead: 0, cacheWrite: 40_000 })
    const growth = turn({ startedAt: idle.endedAt + 1_000, endedAt: idle.endedAt + 2_000, model: "claude-sonnet-5-5", cacheRead: 0, cacheWrite: BREAK_MIN_TOKENS - 1 })
    const r = cacheInsight([t0, model, instr, idle, growth])
    expect(r.breaks.map((b) => b.cause)).toEqual(["model-switch", "instructions", "idle"])
    expect(r.breaks[2]).toMatchObject({ idleMinutes: 7, words: expect.stringContaining("7 minutes") })
  })

  it("costs a break from the price sheet's cache rates, and only where it has them", () => {
    const turns = [turn({ cacheRead: 0, cacheWrite: 10_000 }), turn({ startedAt: 2_000, cacheRead: 0, cacheWrite: 1_000_000, model: "claude-sonnet-5-5" })]
    const priced = cacheInsight(turns, [{ model: "claude-sonnet-5-5", cacheWritePerM: 3.75, cacheReadPerM: 0.3 }])
    expect(priced.breaks[0]?.usd).toBeCloseTo(3.45)
    expect(priced.breaksUsd).toBeCloseTo(3.45)
    const unpriced = cacheInsight(turns, [{ model: "claude-sonnet-5-5", inputPerM: 3 }])
    expect(unpriced.breaks[0]?.usd).toBeUndefined()
    expect(unpriced.breaksUsd).toBeUndefined()
  })
})

describe("E-019: a session keeps each turn's cache figures", () => {
  let s: Stack
  beforeAll(async () => {
    s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
  }, 120_000)
  afterAll(() => s?.stop())

  it(
    "from each result's own usage",
    async () => {
      s.sdk.turn = async () => undefined
      const session = await s.manager.start({ cwd: s.repo, mode: "default" })
      for (let i = 0; i < 2; i++) {
        const done = new Promise<void>((resolve) => session.on("message", (m) => m.type === "result" && resolve()))
        session.prompt(`go ${i}`)
        await done
      }
      const r = session.cacheReport()
      expect(r.turns).toBe(2)
      expect(r.inputTokens).toBe(200)
      expect(r.readTokens).toBeGreaterThan(0)
    },
    180_000,
  )
})
