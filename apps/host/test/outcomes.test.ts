// D-076: cost per accepted change includes the rework (undone hunks and reruns). D-100: an estimate is an interval
// with its sample size, and says there is not enough history under five. D-078: a score per model from Verified
// against Contradicted claims. D-090: time per task against the owner's own baseline.
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import type { AuditRecord } from "@gatehouse/shared/audit"
import { claimCalibration, costPerOutcome, estimate, outcomesReport, sessionOutcomes } from "../src/outcomes.js"
import type { UsageTotals } from "../src/usage.js"

let seq = 0
const rec = (o: { event?: string; tool?: string; session?: string; project?: string; outcome?: string; input?: Record<string, unknown>; toolUseId?: string }): AuditRecord =>
  ({
    seq: ++seq,
    ts: "2026-11-12T10:00:00.000Z",
    session: o.session ?? "s1",
    project: o.project ?? "shop",
    event: o.event ?? "decision",
    tool: o.tool ?? "Bash",
    ...(o.toolUseId ? { toolUseId: o.toolUseId } : {}),
    inputJson: JSON.stringify(o.input ?? {}),
    verdict: { outcome: o.outcome ?? "allow", ruleId: "r", reason: "x", risk: 10, decidedBy: "rules", policyHash: "h" },
  }) as unknown as AuditRecord
const use = (costUsd: number, durationMs: number, project = "shop", results = 1): UsageTotals & { project: string } => ({
  costUsd,
  durationMs,
  results,
  project,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheCreationTokens: 0,
  turns: 0,
})

describe("cost per outcome (D-076)", () => {
  it("divides the whole cost, rework included, by the changes that stayed", () => {
    const records = [
      ...Array.from({ length: 4 }, (_, i) => rec({ tool: "Edit", toolUseId: `e${i}`, input: { file_path: "a.ts" } })),
      rec({ event: "hunk_undone", tool: "checkpoint" }),
      rec({ event: "tool_failed", input: { command: "npm test" } }),
      rec({ tool: "Bash", toolUseId: "b1", input: { command: "npm test" } }),
      rec({ tool: "Bash", toolUseId: "b2", input: { command: "npm test" } }),
    ]
    const c = costPerOutcome(sessionOutcomes(records, { s1: use(3, 60000) }))
    expect(c).toMatchObject({ edits: 4, undone: 1, reruns: 1, accepted: 3, costPerAccepted: 1 })
    // Without the undone hunk the same cost would be 0.75 a change: the rework is in the figure.
    expect(c.costPerAccepted).toBeGreaterThan(3 / 4)
    expect(c.reworkShare).toBe(0.4)
  })

  it("counts each file put back, and no cost per change when none stayed", () => {
    const records = [rec({ tool: "Write", toolUseId: "w1" }), rec({ event: "files_undone", tool: "checkpoint", input: { paths: ["a", "b"] } })]
    const c = costPerOutcome(sessionOutcomes(records, { s1: use(2, 1000) }))
    expect(c.accepted).toBe(0)
    expect(c.costPerAccepted).toBeUndefined()
  })
})

describe("estimates from history (D-100)", () => {
  it("shows an interval and its sample size", () => {
    expect(estimate([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toEqual({ n: 10, enough: true, low: 1, mid: 5, high: 9 })
  })

  it("says there is not enough history with fewer than five samples", () => {
    expect(estimate([1, 2, 3, 4])).toEqual({ n: 4, enough: false })
  })
})

describe("claim calibration (D-078)", () => {
  it("scores each model from Verified against Contradicted claims", () => {
    const claim = (session: string, outcome: string) => rec({ event: "claim_verified", tool: "claims", session, input: { kind: "tests", outcome } })
    const c = claimCalibration(
      [claim("s1", "verified"), claim("s1", "verified"), claim("s1", "verified"), claim("s1", "contradicted"), claim("s2", "contradicted"), claim("s2", "unverified")],
      (s) => (s === "s1" ? "claude-opus" : "claude-sonnet"),
    )
    expect(c).toEqual({ "claude-opus": { verified: 3, contradicted: 1, score: 0.75 }, "claude-sonnet": { verified: 0, contradicted: 1, score: 0 } })
  })
})

describe("measured time (D-090)", () => {
  it("gives the project's time per task against the baseline across every project", () => {
    const usage: Record<string, UsageTotals & { project: string }> = {}
    for (let i = 1; i <= 5; i++) usage[`a${i}`] = use(1, i * 120000, "shop", 2)
    for (let i = 1; i <= 5; i++) usage[`b${i}`] = use(1, i * 600000, "atlas", 1)
    const r = outcomesReport("shop", [], usage, () => undefined)
    expect(r.measured.project).toEqual({ n: 5, enough: true, low: 1, mid: 3, high: 5 })
    expect(r.measured.baseline).toMatchObject({ n: 10, enough: true })
    expect(r.estimates.cost).toMatchObject({ n: 5, enough: true })
  })

  it("stays on this computer: nothing the phone or a push channel is sent reads it", () => {
    const src = path.resolve(import.meta.dirname, "../src")
    const files = (fs.readdirSync(src, { recursive: true }) as string[]).filter((x) => /^(phone|push|relay)/.test(x) && x.endsWith(".ts"))
    expect(files.length).toBeGreaterThan(2)
    for (const f of files) expect(fs.readFileSync(path.join(src, f), "utf8"), f).not.toMatch(/outcomes/)
  })
})
