// Editing a plan before approving it: only its text changes, the edited plan is checked again like any edit
// (invariant 10), it is what Claude carries on with, and the record keeps both.
import { describe, expect, it, vi } from "vitest"
import type { Verdict } from "@gatehouse/shared"
import { createCanUseTool, MAX_PLAN_EDIT, type CanUseDeps } from "../src/canuse.js"

const ok: Verdict = { outcome: "allow", ruleId: "plan-ok", reason: "ok", risk: 0, decidedBy: "rules", policyHash: "h" }

function setup(evaluate: (c: { input: Record<string, unknown> }) => Verdict = () => ok) {
  const request = vi.fn()
  const plans: string[] = []
  const records: Array<{ input: Record<string, unknown>; verdict: Verdict }> = []
  const canUse = createCanUseTool({
    sessionId: "s1",
    cwd: "/work/shop",
    project: "shop",
    approver: { evaluate: async (c: { input: Record<string, unknown> }) => evaluate(c) },
    broker: { request },
    audit: { record: async (r: { input: Record<string, unknown>; verdict: Verdict }) => (records.push(r), true) },
    kill: () => false,
    policy: () => undefined,
    engine: {},
    pwsh: undefined,
    decided: new Set<string>(),
    extreme: () => false,
    mode: () => "plan",
    onPlanApproved: (p: string) => plans.push(p),
    effects: async () => undefined,
    log: () => undefined,
  } as unknown as CanUseDeps)
  const approve = async (updatedInput?: Record<string, unknown>) => {
    request.mockResolvedValueOnce({ outcome: "allow", channel: "desktop", waitedMs: 1, ...(updatedInput ? { updatedInput } : {}) })
    return canUse("ExitPlanMode", { plan: "1. Edit src/a.ts" }, { toolUseID: "t1", signal: new AbortController().signal } as never)
  }
  return { approve, plans, records }
}

describe("a plan edited before it is approved", () => {
  it("is what Claude carries on with, and the record keeps the plan before and after", async () => {
    const t = setup()
    const r = await t.approve({ plan: "1. Edit src/a.ts\n2. Add a test" })
    expect(r).toMatchObject({ behavior: "allow", updatedInput: { plan: "1. Edit src/a.ts\n2. Add a test" } })
    expect(t.plans).toEqual(["1. Edit src/a.ts\n2. Add a test"])
    expect(t.records.at(-1)?.input).toMatchObject({ plan: "1. Edit src/a.ts\n2. Add a test", planBefore: "1. Edit src/a.ts", edited: true })
  })

  it("is blocked when the policy denies the edited plan, and nothing is approved", async () => {
    const t = setup(({ input }) =>
      String(input.plan).includes("rm -rf")
        ? { ...ok, outcome: "deny", ruleId: "no-rm", reason: "deletes everything" }
        : ok,
    )
    const r = await t.approve({ plan: "1. rm -rf /" })
    expect(r).toMatchObject({ behavior: "deny", message: expect.stringMatching(/edit of the plan was blocked: deletes everything \(rule no-rm\)/) })
    expect(t.plans).toEqual([])
    expect(t.records.at(-1)?.verdict).toMatchObject({ outcome: "deny", ruleId: "no-rm" })
  })

  it("may change only the plan's text, not empty and not too long", async () => {
    const t = setup()
    for (const bad of [{ plan: "x", other: 1 }, { plan: "  " }, { plan: 5 }, { plan: "x".repeat(MAX_PLAN_EDIT + 1) }])
      expect(await t.approve(bad)).toMatchObject({ behavior: "deny", message: expect.stringMatching(/Only the plan's text/) })
    expect(t.plans).toEqual([])
    expect(await t.approve({ plan: "1. Edit src/a.ts" })).toMatchObject({ behavior: "allow" })
    expect(t.records.at(-1)?.input.edited).toBeUndefined()
  })
})
