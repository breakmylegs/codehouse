import { describe, expect, it } from "vitest"
import { anomaly, MIN_BASELINE, spendBySession, usualRate } from "../src/cost-anomaly.js"

const cell = (project: string, costUsd: number, turns: number) => ({ project, total: { costUsd, turns }, models: {} })
const report = (sessions: Record<string, [string, number, number]>) => ({
  days: { "2026-12-03": Object.fromEntries(Object.entries(sessions).map(([id, [p, c, t]]) => [id, cell(p, c, t)])) },
}) as never

describe("E-035: a session spending well above its project's usual rate", () => {
  it("is compared with the median cost per turn of the project's other sessions", () => {
    const spend = spendBySession(report({ a: ["shop", 1, 10], b: ["shop", 2, 10], c: ["shop", 1.5, 10], d: ["shop", 1, 10], e: ["shop", 3, 10], f: ["other", 100, 1], me: ["shop", 9, 3] }))
    expect(usualRate(spend, "shop", "me")).toBeCloseTo(0.15)
    expect(usualRate(spend, "other", "me")).toBeUndefined()
    const line = anomaly(spend.get("me")!, usualRate(spend, "shop", "me"))
    expect(line).toBe("This session is spending about $3.00 a turn, 20 times this project's usual $0.15. It may be going round in circles or carrying a very large context: worth a look.")
  })

  it("says nothing with too few sessions to judge by, too few turns, or a rate within three times", () => {
    expect(anomaly({ costUsd: 9, turns: 3 }, undefined)).toBeUndefined()
    expect(anomaly({ costUsd: 9, turns: 2 }, 0.15)).toBeUndefined()
    expect(anomaly({ costUsd: 1.3, turns: 3 }, 0.15)).toBeUndefined()
    const few = spendBySession(report(Object.fromEntries(Array.from({ length: MIN_BASELINE - 1 }, (_, i) => [`s${i}`, ["shop", 1, 10] as [string, number, number]]))))
    expect(usualRate(few, "shop", "me")).toBeUndefined()
  })

  it("adds up a session's spend over the days", () => {
    const s = spendBySession({ days: { "2026-12-02": { a: cell("shop", 1, 2) }, "2026-12-03": { a: cell("shop", 2, 3) } } } as never)
    expect(s.get("a")).toEqual({ project: "shop", costUsd: 3, turns: 5 })
  })
})
