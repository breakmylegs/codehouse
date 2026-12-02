import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { advise, MIN_GROUP, ratioWords, samplesFrom, type Sample } from "../src/advisor.js"
import { buildStack, type Stack } from "./stack.js"

const sample = (i: number, over: Partial<Sample>): Sample => ({
  session: `s${i}`,
  project: "shop",
  model: "claude-opus-5-5",
  effort: "high",
  costUsd: 3,
  changes: 1,
  verified: 1,
  contradicted: 0,
  ...over,
})
const many = (n: number, from: number, over: Partial<Sample>) => Array.from({ length: n }, (_, i) => sample(from + i, over))

describe("E-027: a model and effort suggested from your own history", () => {
  it("suggests a cheaper model and effort whose claims held up as well, against the one you use most", () => {
    const a = advise([...many(8, 0, { costUsd: 3 }), ...many(5, 100, { model: "claude-sonnet-5-5", costUsd: 1 })], "shop")
    expect(a.groups.map((g) => g.model)).toEqual(["claude-sonnet-5-5", "claude-opus-5-5"])
    expect(a.suggestion?.to).toMatchObject({ model: "claude-sonnet-5-5", effort: "high", samples: 5, costPerChange: 1 })
    expect(a.suggestion?.words).toBe(
      "Claude-sonnet-5-5 at high effort has had the same verified rate here (100% of 5 checked claims) at a third of the cost per change of claude-opus-5-5 at high effort, which you use most.",
    )
  })

  it("says nothing with too few sessions, worse claims, too small a saving, or no change made", () => {
    // Four sessions with plenty of checked claims: still too few sessions to judge by.
    expect(advise([...many(8, 0, {}), ...many(MIN_GROUP - 1, 100, { model: "m2", costUsd: 1, verified: 2 })], "shop").suggestion).toBeUndefined()
    expect(advise([...many(8, 0, {}), ...many(5, 100, { model: "m2", costUsd: 1, verified: 0, contradicted: 1 })], "shop").suggestion).toBeUndefined()
    expect(advise([...many(8, 0, {}), ...many(5, 100, { model: "m2", costUsd: 2.7 })], "shop").suggestion).toBeUndefined()
    expect(advise([...many(8, 0, {}), ...many(5, 100, { model: "m2", costUsd: 1, changes: 0 })], "shop").groups).toHaveLength(1)
    expect(advise(many(8, 0, {}), "other").groups).toEqual([])
  })

  it("builds each session's sample from the usage report and the audit log", () => {
    const report = {
      days: {
        "2026-12-01": { s1: { project: "shop", total: { costUsd: 2 }, models: {} } },
        "2026-12-02": { s1: { project: "shop", total: { costUsd: 1 }, models: {} }, s2: { project: "shop", total: { costUsd: 5 }, models: {} } },
      },
    } as never
    const rec = (session: string, event: string, input: Record<string, unknown> = {}) => ({ session, event, inputJson: JSON.stringify(input) })
    const s = samplesFrom(report, [
      rec("s1", "session_settings", { model: "claude-sonnet-5-5", effort: "medium" }),
      rec("s1", "commit_lineage_noted"),
      rec("s1", "commit_lineage_noted"),
      rec("s1", "claim_verified", { outcome: "verified" }),
      rec("s1", "claim_verified", { outcome: "contradicted" }),
      rec("s1", "claim_verified", { outcome: "verified", flaky: true }),
      rec("s2", "commit_lineage_noted"),
    ])
    // s2 never recorded what it worked at, so it is not a sample.
    expect(s).toEqual([{ session: "s1", project: "shop", model: "claude-sonnet-5-5", effort: "medium", costUsd: 3, changes: 2, verified: 1, contradicted: 1 }])
  })

  it("words a ratio plainly", () => {
    expect(ratioWords(1, 3)).toBe("a third of")
    expect(ratioWords(1, 2)).toBe("half")
    expect(ratioWords(2, 3)).toBe("two thirds of")
    expect(ratioWords(0.8, 1)).toBe("80% of")
  })
})

describe("E-027: a session records what it works at", () => {
  let s: Stack
  beforeAll(async () => {
    s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
  }, 120_000)
  afterAll(() => s?.stop())

  it(
    "when its first message is sent, and when its model changes",
    async () => {
      s.sdk.turn = async () => undefined
      const session = await s.manager.start({ cwd: s.repo, mode: "default", model: "claude-sonnet-5-5" })
      const done = new Promise<void>((resolve) => session.on("message", (m) => m.type === "result" && resolve()))
      session.prompt("go")
      await done
      await session.setModel("claude-opus-5-5")
      await new Promise((r) => setTimeout(r, 100))
      const mine = s.records().filter((r) => r.session === session.id && r.event === "session_settings")
      // The first is the model the session reported when it started; the second, the one you chose after.
      const models = mine.map((r) => (JSON.parse(r.inputJson ?? "{}") as { model?: string; mode?: string }).model)
      expect(models).toHaveLength(2)
      expect(typeof models[0]).toBe("string")
      expect(models[1]).toBe("claude-opus-5-5")
      expect(JSON.parse(mine[0]!.inputJson ?? "{}")).toMatchObject({ mode: "default" })
    },
    180_000,
  )
})
