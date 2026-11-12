// D-099: every sentence of the stakeholder summary links to evidence; claims without evidence are withheld and
// listed; the output is redacted.
import { describe, expect, it } from "vitest"
import type { EvidencePack } from "../src/evidence.js"
import { assemble, stakeholderSummary, summaryText } from "../src/stakeholder.js"

const sha = "c".repeat(64)
const link = (seq: number) => ({ seq, hash: String(seq).padStart(64, "0") })
const pack = (over: Partial<EvidencePack> = {}): EvidencePack => ({
  v: 1,
  session: "s1",
  project: "shop",
  createdAt: "2026-11-12T10:00:00.000Z",
  range: { from: { ref: "r", label: "Before billing", createdAt: "2026-11-12T09:00:00.000Z" }, commit: "abcdef1234567890" },
  head: link(99),
  decisions: [{ ...link(3), at: "", event: "human_decision", tool: "Bash", summary: "git push", outcome: "deny", ruleId: "git-push", decidedBy: "human-desktop", channel: "desktop", risk: 60 }],
  commands: [{ ...link(4), command: "npm test", result: "succeeded" }],
  claims: [
    { ...link(5), claim: { kind: "tests", outcome: "verified", command: "npm test" } },
    { ...link(6), claim: { kind: "build", outcome: "unverified" } },
  ],
  sealedChecks: { runs: 0, records: [] },
  dependencies: { added: 0, changed: 0, removed: 0 },
  findings: [],
  files: [{ path: "src/cart/total.ts", change: "modified", added: 12, removed: 3 }],
  assumptions: [{ id: "a1", text: "VAT is always 20%", at: "" }],
  notes: [],
  ...over,
})

describe("the stakeholder summary (D-099)", () => {
  it("links every sentence to evidence, and names the capability", () => {
    const s = stakeholderSummary(sha, pack(), [{ capability: "Checkout", files: ["src/cart/total.ts"] }])
    expect(s.sentences.length).toBeGreaterThan(3)
    for (const x of s.sentences) expect(x.evidence.pack).toBe(sha)
    expect(s.sentences.map((x) => x.text)).toContain("It affects Checkout (1 file).")
    expect(s.sentences.find((x) => x.text.includes("the tests pass"))!.evidence.records).toEqual([link(5)])
    expect(summaryText(s)).toMatch(/^The change in commit abcdef1234 touches 1 file, adding 12 lines and removing 3/)
  })

  it("withholds and lists the claims without evidence", () => {
    const s = stakeholderSummary(sha, pack())
    expect(s.withheld.map((w) => w.text)).toEqual(["Claude said the build succeeds.", "Claude assumed: VAT is always 20%"])
    expect(s.sentences.some((x) => x.text.includes("build"))).toBe(false)
    const a = assemble([{ text: "It is faster now." }, { text: "It ships today.", evidence: { pack: "", records: [] } }])
    expect(a.sentences).toEqual([])
    expect(a.withheld.map((w) => w.text)).toEqual(["It is faster now.", "It ships today."])
  })

  it("is redacted", () => {
    const secret = "ghp_" + "a".repeat(36)
    const s = stakeholderSummary(sha, pack({ assumptions: [{ id: "a1", text: `the token ${secret} still works`, at: "" }], range: { from: { ref: "r", label: `key ${secret}`, createdAt: "" } } }))
    expect(JSON.stringify(s)).not.toContain(secret)
    expect(summaryText(s)).not.toContain(secret)
  })
})
