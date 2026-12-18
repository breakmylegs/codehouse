// @vitest-environment jsdom
// UX audit, 18 Dec (personas 4, 3): one decision explained in plain text for a report: what, when, who decided, by
// which rule and policy, and its place in the chain the Export lets anyone check.
import { describe, expect, it } from "vitest"
import { explainRecord } from "../src/surfaces/Audit"

const H = (c: string) => c.repeat(64)

describe("explaining one audit record", () => {
  it("names the decision, the rule, the policy and its place in the chain", () => {
    const text = explainRecord({
      seq: 42,
      ts: "2026-12-18T10:00:00.000Z",
      session: "s1",
      event: "evaluate_permission",
      channel: "approver",
      tool: "Bash",
      project: "shop",
      inputJson: '{"command":"git push origin main"}',
      verdict: { outcome: "escalate", ruleId: "git-remote", reason: "It sends code away.", risk: 80, decidedBy: "rules", policyHash: H("a") },
      latencyMs: 3,
      hash: H("b"),
      prevHash: H("c"),
    })
    expect(text).toContain("Codehouse audit record 42")
    expect(text).toContain("When: 2026-12-18T10:00:00.000Z")
    expect(text).toMatch(/Decision: Asked you, risk 80, decided by rules/)
    expect(text).toContain("Rule: git-remote")
    expect(text).toContain(`Policy version: ${"a".repeat(16)}`)
    expect(text).toContain(`Chain: this record ${"b".repeat(16)}, the one before ${"c".repeat(16)}`)
    expect(text).toContain('git push origin main')
    expect(text.split("\n").length).toBeGreaterThan(8)
  })
})
