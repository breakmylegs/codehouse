/**
 * E-021 (enhancements rank 21, 2 Dec; ADR 0057): rules that silently do nothing. With base rules, packs, signed packs,
 * IT's managed rules and Group Policy all adding to the same lists, a rule can be written that never decides anything.
 * Read only: a suggested fix goes through the normal save and its checks.
 *
 * Only what is certain from the rules' shapes is reported. The engine's order (engine.ts): a floor or deny rule that
 * matches denies; any escalate rule that matches asks, the highest risk naming it; an allow rule decides only when
 * nothing asked. So a rule is covered by an earlier one when that rule matches every call it does:
 *
 *  - an escalate or allow rule covered by a floor or deny rule never decides anything;
 *  - an allow rule covered by an escalate rule never allows;
 *  - a rule covered by an earlier one of its own kind never names a decision (for escalate, unless its risk is higher);
 *  - an allow rule you wrote that matched nothing in the last 90 days is listed, so it can go (that only tightens).
 *
 * "Covers" is judged conservatively: every condition the earlier rule sets, the later sets as narrowly or more so, by
 * equal values (a command or glob is never compared by meaning, only by its text).
 */
import { matchAnyWildcard } from "./match.js"
import type { Rule, RulesFile } from "./types.js"

export type Section = "floor" | "deny" | "escalate" | "allow"
export type LintKind = "never-decides" | "overridden" | "redundant" | "unused"

export interface PolicyFinding {
  kind: LintKind
  ruleId: string
  section: Section
  /** Where the rule came from (base, yours, pack:..., shared:..., managed). */
  source?: string
  /** The rule that covers it. */
  by?: string
  bySection?: Section
  bySource?: string
  message: string
  fix: string
}

const ORDER: readonly Section[] = ["floor", "deny", "escalate", "allow"]
/** The keys that are not conditions. */
const NOT_CONDITIONS = new Set(["id", "risk", "message"])
const PROTECTED = new Set(["managed"])

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Whether every value of `narrow` is one of `wide`'s, by text. */
const subset = (narrow: readonly string[] | undefined, wide: readonly string[]) =>
  !!narrow?.length && narrow.every((x) => wide.includes(x))

/** Whether rule `e` matches every call rule `r` matches, judged from their shapes only. */
export function covers(e: Rule, r: Rule): boolean {
  const keys = new Set([...Object.keys(e), ...Object.keys(r)].filter((k) => !NOT_CONDITIONS.has(k)))
  if (![...keys].some((k) => (e as unknown as Record<string, unknown>)[k] !== undefined) && !e.tools) return false
  for (const k of keys) {
    const ev = (e as unknown as Record<string, unknown>)[k]
    const rv = (r as unknown as Record<string, unknown>)[k]
    if (ev === undefined) continue
    switch (k) {
      case "tools": {
        const wide = ev as string[]
        const narrow = rv as string[] | undefined
        if (wide.includes("*")) continue
        if (!narrow?.length || !narrow.every((t) => !t.includes("*") && matchAnyWildcard(wide, t, false))) return false
        continue
      }
      case "commands":
      case "pathGlobs":
        if (!subset(rv as string[] | undefined, ev as string[])) return false
        continue
      case "everySegmentMustMatch":
        if (ev === true && rv !== true) return false
        continue
      default:
        if (!same(ev, rv)) return false
    }
  }
  return true
}

const where = (s: Section) => (s === "floor" ? "floor" : s === "deny" ? "deny" : s === "escalate" ? "ask" : "allow")

function finding(kind: LintKind, r: Rule, section: Section, sources: Record<string, string>, e?: Rule, eSection?: Section): PolicyFinding {
  const source = sources[r.id]
  const bySource = e ? sources[e.id] : undefined
  const base = { kind, ruleId: r.id, section, ...(source ? { source } : {}), ...(e ? { by: e.id, bySection: eSection } : {}), ...(bySource ? { bySource } : {}) }
  switch (kind) {
    case "overridden":
      return {
        ...base,
        message: `${where(section)} rule ${r.id} never decides anything: ${bySource === "managed" ? "your organisation's" : "a shared pack's"} ${where(eSection!)} rule ${e!.id} matches every call it does.`,
        fix: `Remove ${r.id}, or narrow it to calls ${e!.id} does not cover. ${e!.id} itself can only be changed where it comes from.`,
      }
    case "never-decides":
      return {
        ...base,
        message: `${where(section)} rule ${r.id} never decides anything: the ${where(eSection!)} rule ${e!.id} matches every call it does, and ${where(eSection!)} comes first.`,
        fix: `Remove ${r.id}, or narrow ${e!.id} if it should not cover these calls.`,
      }
    case "redundant":
      return {
        ...base,
        message: `${where(section)} rule ${r.id} is never the one named: ${e!.id}, earlier in the same list, matches every call it does${section === "escalate" ? " at the same risk or higher" : ""}.`,
        fix: `Remove ${r.id}, or merge what it adds into ${e!.id}.`,
      }
    default:
      return {
        ...base,
        message: `allow rule ${r.id} matched nothing in the last 90 days.`,
        fix: `Remove ${r.id} if you no longer need it: that only makes Codehouse ask more.`,
      }
  }
}

/** What in these rules silently does nothing. `used` is the rule ids the audit log shows matched in the last 90 days. */
export function lintPolicy(
  rules: Pick<RulesFile, Section>,
  sources: Record<string, string> = {},
  opts: { used?: ReadonlySet<string> } = {},
): PolicyFinding[] {
  const out: PolicyFinding[] = []
  const flagged = new Set<string>()
  ORDER.forEach((section, si) => {
    rules[section].forEach((r, ri) => {
      // A stronger list first: a floor or deny rule over an ask or allow, an ask rule over an allow.
      for (const earlier of ORDER.slice(0, si)) {
        const e = rules[earlier].find((x) => covers(x, r))
        if (e) {
          const by = sources[e.id] ?? ""
          const kind: LintKind = (PROTECTED.has(by) || by.startsWith("shared:")) && !PROTECTED.has(sources[r.id] ?? "") ? "overridden" : "never-decides"
          out.push(finding(kind, r, section, sources, e, earlier))
          flagged.add(r.id)
          return
        }
      }
      // Its own list, before it.
      const e = rules[section].slice(0, ri).find((x) => covers(x, r) && (section !== "escalate" || (r.risk ?? 50) <= (x.risk ?? 50)))
      if (e) {
        out.push(finding("redundant", r, section, sources, e, section))
        flagged.add(r.id)
      }
    })
  })
  if (opts.used)
    for (const r of rules.allow)
      if (!flagged.has(r.id) && sources[r.id] === "yours" && !opts.used.has(r.id)) out.push(finding("unused", r, "allow", sources))
  return out
}
