// @vitest-environment jsdom
// UX audit, 18 Dec (personas 4, 3): one decision explained in plain text for a report: what, when, who decided and
// why, and its place in the chain the Export lets anyone check. R-506: no risk, rule or policy version.
import { describe, expect, it } from "vitest"
import { explainRecord, summary, when } from "../src/surfaces/Audit"

const H = (c: string) => c.repeat(64)

describe("explaining one audit record", () => {
  it("names the decision, who decided, why and its place in the chain", () => {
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
    expect(text).toMatch(/Decision: Asked you, decided by rules/)
    expect(text).toContain("Why: It sends code away.")
    expect(text).not.toMatch(/risk|Rule:|Policy version/)
    expect(text).toContain(`Chain: this record ${"b".repeat(16)}, the one before ${"c".repeat(16)}`)
    expect(text).toContain('git push origin main')
    expect(text.split("\n").length).toBeGreaterThan(8)
  })
})

describe("an audit row (persona round, 20 Dec)", () => {
  const verdict = { outcome: "allow" as const, ruleId: "r", reason: "Codehouse started again after a crash.", risk: 0, decidedBy: "rules" }
  it("says what happened in words when there is no command, path or address", () => {
    expect(summary({ inputJson: JSON.stringify({ previousStart: "2026-12-18T16:00:00Z" }), verdict })).toBe("Codehouse started again after a crash.")
    expect(summary({ inputJson: JSON.stringify({ command: "npm test" }), verdict })).toBe("npm test")
  })
  it("shows the day for anything before today, and the year for another year", () => {
    const now = new Date(2026, 11, 20, 10, 0)
    expect(when(new Date(2026, 11, 20, 9, 5).toISOString(), now)).not.toMatch(/Dec/)
    expect(when(new Date(2026, 11, 18, 16, 47).toISOString(), now)).toMatch(/^18 Dec /)
    expect(when(new Date(2025, 11, 18, 16, 47).toISOString(), now)).toMatch(/^18 Dec 2025 /)
  })
})
