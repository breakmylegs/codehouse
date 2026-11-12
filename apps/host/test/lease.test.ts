// D-023, the scope lease: an approved plan names the paths and command families of its lease; in Auto a write outside
// it escalates, one inside does not, and in Manual the lease does not apply.
import { describe, expect, it, vi } from "vitest"
import { createCanUseTool, type CanUseDeps } from "../src/canuse.js"
import { LEASE_RULE, leaseFrom, outsideLease } from "../src/lease.js"

const PLAN = "## Plan\n1. Change the total in `src/cart/total.ts`.\n2. Add tests in test/cart.test.ts.\n3. Run npm test.\n"
const ROOT = "C:/dev/shop"

describe("the scope lease (D-023)", () => {
  it("takes its paths and command families from the approved plan", () => {
    const lease = leaseFrom(PLAN)
    expect(lease.paths).toEqual(expect.arrayContaining(["src/cart/total.ts", "src/cart", "test/cart.test.ts", "test"]))
    expect(lease.families).toEqual(["npm"])
    expect(outsideLease(lease, ROOT, "Write", { file_path: `${ROOT}/src/cart/discount.ts`, content: "x" })).toBeUndefined()
    expect(outsideLease(lease, ROOT, "Write", { file_path: `${ROOT}/src/payments/charge.ts`, content: "x" })).toMatch(/src\/payments\/charge\.ts is not among/)
    expect(outsideLease(lease, ROOT, "Bash", { command: "npm test" })).toBeUndefined()
    expect(outsideLease(lease, ROOT, "Bash", { command: "curl https://x.test" })).toMatch(/curl is not one of the command families/)
  })

  it("escalates a write outside the lease in Auto, and not in Manual", async () => {
    const lease = leaseFrom(PLAN)
    for (const [mode, asks] of [
      ["auto", true],
      ["default", false],
    ] as const) {
      const request = vi.fn(async () => ({ outcome: "deny", channel: "desktop", waitedMs: 1 }))
      const deps = {
        sessionId: "s1",
        cwd: ROOT,
        project: "shop",
        approver: { evaluate: async () => ({ outcome: "allow", ruleId: "edit-workspace-source", reason: "ok", risk: 10, decidedBy: "rules", policyHash: "h" }) },
        broker: { request },
        audit: { record: async () => true },
        kill: () => false,
        policy: () => undefined,
        engine: {},
        pwsh: undefined,
        decided: new Set<string>(),
        extreme: () => false,
        notifyAutoApproved: () => undefined,
        log: () => undefined,
        mode: () => mode,
        lease: () => lease,
      } as unknown as CanUseDeps
      const r = await createCanUseTool(deps)("Write", { file_path: `${ROOT}/src/payments/charge.ts`, content: "x" }, { toolUseID: "t1", signal: new AbortController().signal } as never)
      if (asks) expect((request.mock.calls[0] as unknown as [{ verdict: { ruleId: string } }])[0].verdict.ruleId).toBe(LEASE_RULE)
      else expect(r?.behavior).toBe("allow")
    }
  })
})
