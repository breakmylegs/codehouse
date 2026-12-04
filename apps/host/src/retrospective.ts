/**
 * E-049 (enhancements rank 49): the weekly retrospective. Once a week, how this week went beside last week: how often
 * you were asked and what you decided, how much went through without you, cost per change, and work undone or tests
 * that failed; then what to tighten and what could be loosened. Loosening is only ever pointed to: Insights, Suggested
 * rules makes a rule, and that asks for the typed confirmation and the wait (D-024). The desktop gets it in full; push
 * channels get counts only (invariant 9).
 */
import type { Analytics } from "./analytics.js"
import type { Outcomes } from "./outcomes.js"

export interface Week {
  analytics: Analytics
  outcomes: Outcomes
}

export interface Retrospective {
  /** For the desktop's Notices: in full, rule names included. */
  text: string
  /** For push channels: numbers only, no rule, project or command. */
  counts: string
  tighten: string[]
  loosen: string[]
}

const n = (x: number, one: string, many = `${one}s`) => `${x} ${x === 1 ? one : many}`
const pct = (x: number) => `${Math.round(x * 100)}%`
const usd = (x: number) => `$${x.toFixed(2)}`

/** "up from 3" or "down from 9" or "the same as last week". */
function against(now: number, was: number, show: (x: number) => string = String): string {
  if (now === was) return "the same as last week"
  return `${now > was ? "up" : "down"} from ${show(was)}`
}

/** A rule is a tightening candidate when you denied it this often and approved none of it. */
export const TIGHTEN_AT = 3
/** And a loosening candidate when you approved it this often and denied none. */
export const LOOSEN_AT = 5

export function retrospective(week: Week, last: Week): Retrospective {
  const a = week.analytics
  const b = last.analytics
  const asked = a.byOutcome.escalate
  const without = a.evaluations ? 1 - a.escalationRate : 0
  const withoutBefore = b.evaluations ? 1 - b.escalationRate : 0
  const t = week.outcomes.total
  const tb = last.outcomes.total
  const failures = t.undos + t.failedTestRuns
  const failuresBefore = tb.undos + tb.failedTestRuns

  const lines = [
    `You were asked ${n(asked, "time")} (${against(asked, b.byOutcome.escalate)}): ${a.human.approved} approved, ${a.human.denied} denied${a.human.timedOut ? `, ${a.human.timedOut} timed out` : ""}.`,
    a.evaluations
      ? `${pct(without)} of ${n(a.evaluations, "call")} went through without you (${withoutBefore ? against(Math.round(without * 100), Math.round(withoutBefore * 100), (x) => `${x}%`) : "none last week"}).`
      : "No calls this week.",
    t.changes
      ? `${n(t.changes, "change")} kept for ${usd(t.costUsd)}${t.costPerChange !== undefined ? `, ${usd(t.costPerChange)} each` : ""}${tb.costPerChange !== undefined && t.costPerChange !== undefined ? ` (${against(Math.round(t.costPerChange * 100), Math.round(tb.costPerChange * 100), (x) => usd(x / 100))})` : ""}.`
      : `No changes kept${t.costUsd ? `, ${usd(t.costUsd)} spent` : ""}.`,
    `${n(t.undos, "change")} undone and ${n(t.failedTestRuns, "failed test run")} (${against(failures, failuresBefore)}).`,
  ]

  const tighten = a.byRule
    .filter((r) => r.denied >= TIGHTEN_AT && r.approved === 0)
    .map((r) => `${r.ruleId}: you denied all ${r.denied}. A deny rule would stop asking you (What Claude may do).`)
  if (failures > failuresBefore && failures >= 3) tighten.push(`More work was undone or failed its tests than last week (${failures}). Locked tests or a lower autonomy cap may help.`)
  const loosen = a.byRule
    .filter((r) => r.approved >= LOOSEN_AT && r.denied === 0 && r.timedOut === 0)
    .map((r) => `${r.ruleId}: you approved all ${r.approved}. Insights, Suggested rules can make it automatic; that asks you to confirm it.`)

  const text = [
    "This week:",
    ...lines,
    tighten.length ? `To tighten: ${tighten.join(" ")}` : "Nothing to tighten.",
    loosen.length ? `Could be loosened: ${loosen.join(" ")}` : "",
  ]
    .filter(Boolean)
    .join(" ")
  const counts = `This week: asked ${asked} (${b.byOutcome.escalate} last week), ${pct(without)} without you, ${t.changes} changes kept, ${failures} undone or failed. ${tighten.length} to tighten, ${loosen.length} could be loosened. The rest is in Codehouse.`
  return { text, counts, tighten, loosen }
}

/** The Monday a week starts on, as a local day, so the retrospective goes out once a week. */
export function weekKey(now: Date): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
