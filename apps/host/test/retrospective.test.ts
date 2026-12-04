// E-049: the weekly retrospective: this week beside last, what to tighten and what could be loosened (only pointed
// to, never done), in full for the desktop and as counts only for push channels; once a week.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import type { Analytics, RuleStats } from "../src/analytics.js"
import { DigestScheduler } from "../src/digest.js"
import type { Outcomes } from "../src/outcomes.js"
import { retrospective, weekKey, type Week } from "../src/retrospective.js"

const rule = (ruleId: string, o: Partial<RuleStats>): RuleStats => ({ ruleId, evaluated: 0, escalated: 0, approved: 0, denied: 0, timedOut: 0, approvalRate: undefined, medianWaitMs: undefined, ...o })
function week(o: { evaluations: number; asked: number; approved: number; denied: number; rules?: RuleStats[]; changes: number; costUsd: number; undos: number; failed: number }): Week {
  return {
    analytics: {
      from: "",
      to: "",
      evaluations: o.evaluations,
      byOutcome: { allow: o.evaluations - o.asked, deny: 0, escalate: o.asked },
      escalationRate: o.evaluations ? o.asked / o.evaluations : 0,
      judgeAllowed: 0,
      byRule: o.rules ?? [],
      human: { answered: o.approved + o.denied, approved: o.approved, denied: o.denied, timedOut: 0 },
      byChannel: { desktop: 0, phone: 0 },
      timeToDecideMs: { count: 0, p50: undefined, p90: undefined, max: undefined },
      perDay: [],
    } as Analytics,
    outcomes: {
      from: "",
      to: "",
      total: { costUsd: o.costUsd, changes: o.changes, ...(o.changes ? { costPerChange: o.costUsd / o.changes } : {}), undos: o.undos, failedTestRuns: o.failed, estimate: {} as never },
      projects: [],
    } as Outcomes,
  }
}

describe("E-049: the weekly retrospective", () => {
  it("compares the week with the last one, and says what to tighten and what could be loosened", () => {
    const r = retrospective(
      week({
        evaluations: 200,
        asked: 20,
        approved: 12,
        denied: 8,
        changes: 10,
        costUsd: 25,
        undos: 2,
        failed: 3,
        rules: [
          rule("force-push", { denied: 4 }),
          rule("npm-install", { approved: 6 }),
          rule("curl-pipe", { denied: 3, approved: 1 }),
          // Approved often, but once denied or left to time out: not offered for loosening.
          rule("git-push", { approved: 9, denied: 1 }),
          rule("docker-run", { approved: 7, timedOut: 1 }),
        ],
      }),
      week({ evaluations: 100, asked: 30, approved: 25, denied: 5, changes: 5, costUsd: 20, undos: 1, failed: 0 }),
    )
    expect(r.text).toContain("You were asked 20 times (down from 30): 12 approved, 8 denied.")
    expect(r.text).toContain("90% of 200 calls went through without you (up from 70%).")
    expect(r.text).toContain("10 changes kept for $25.00, $2.50 each (down from $4.00).")
    expect(r.text).toContain("2 changes undone and 3 failed test runs (up from 1).")
    expect(r.tighten).toEqual([
      "force-push: you denied all 4. A deny rule would stop asking you (What Claude may do).",
      "More work was undone or failed its tests than last week (5). Locked tests or a lower autonomy cap may help.",
    ])
    expect(r.loosen).toEqual(["npm-install: you approved all 6. Insights, Suggested rules can make it automatic; that asks you to confirm it."])
    // Push channels: counts only, no rule names.
    expect(r.counts).toBe("This week: asked 20 (30 last week), 90% without you, 10 changes kept, 5 undone or failed. 2 to tighten, 1 could be loosened. The rest is in Codehouse.")
    for (const name of ["force-push", "npm-install", "curl-pipe"]) expect(r.counts).not.toContain(name)
  })

  it("goes out once a week, from its Monday", async () => {
    expect(weekKey(new Date(2026, 11, 3, 12))).toBe("2026-11-30")
    expect(weekKey(new Date(2026, 11, 6, 23))).toBe("2026-11-30")
    expect(weekKey(new Date(2026, 11, 7, 0, 1))).toBe("2026-12-07")
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-retro-"))
    try {
      let now = new Date(2026, 11, 1, 9)
      let sent = 0
      const s = new DigestScheduler({ time: () => "08:00", stateFile: path.join(dir, "r.json"), key: weekKey, now: () => now, send: async () => (sent++, true) })
      expect(await s.check()).toBe(true)
      now = new Date(2026, 11, 3, 9)
      expect(await s.check()).toBe(false)
      now = new Date(2026, 11, 8, 9)
      expect(await s.check()).toBe(true)
      expect(sent).toBe(2)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
