/**
 * E-027 (enhancements rank 27, 2 Dec; ADR 0063): a model and effort suggested from your own history in a project.
 * Most people default to the biggest model; your own outcomes are the better guide. Advice only: it never changes a
 * session's model or effort.
 *
 * A sample is a session of the project that made at least one accepted change (D-030's commit_lineage_noted): its
 * cost per change (D-076), at the model and effort it worked at (recorded as session_settings), and how many of its
 * claims were verified or contradicted when checked (D-009, D-078). Sessions are grouped by model and effort; a group
 * counts with at least five samples. The suggestion is the cheapest group whose verified rate is as good as the group
 * you use most (within two points), at four fifths of its cost or less.
 */
import type { AuditRecord } from "@gatehouse/shared/audit"
import type { UsageReport } from "./usage.js"

export const MIN_GROUP = 5

type Rec = Pick<AuditRecord, "event" | "session" | "inputJson">

export interface Sample {
  session: string
  project: string
  model: string
  effort: string
  costUsd: number
  changes: number
  verified: number
  contradicted: number
}

export interface Group {
  model: string
  effort: string
  /** Sessions that made a change. */
  samples: number
  /** The median of each session's cost per change. */
  costPerChange: number
  /** Verified out of the claims checked, when at least five were. */
  verifiedRate?: number
  checked: number
}

export interface Advice {
  project: string
  groups: Group[]
  suggestion?: { from: Group; to: Group; words: string }
}

const input = (r: Rec): Record<string, unknown> => {
  try {
    const v = JSON.parse(r.inputJson ?? "{}") as unknown
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Each session's sample, from the usage report (cost, project) and the audit log (settings, changes, claims). */
export function samplesFrom(report: Pick<UsageReport, "days">, records: readonly Rec[]): Sample[] {
  const cost = new Map<string, { project: string; usd: number }>()
  for (const cells of Object.values(report.days))
    for (const [session, cell] of Object.entries(cells)) {
      const was = cost.get(session)
      cost.set(session, { project: cell.project, usd: (was?.usd ?? 0) + cell.total.costUsd })
    }
  const settings = new Map<string, { model: string; effort: string }>()
  const changes = new Map<string, number>()
  const claims = new Map<string, { verified: number; contradicted: number }>()
  for (const r of records) {
    if (r.event === "session_settings") {
      const i = input(r)
      settings.set(r.session, { model: typeof i.model === "string" && i.model ? i.model.slice(0, 80) : "default", effort: typeof i.effort === "string" && i.effort ? i.effort.slice(0, 20) : "default" })
    } else if (r.event === "commit_lineage_noted") changes.set(r.session, (changes.get(r.session) ?? 0) + 1)
    else if (r.event === "claim_verified") {
      const i = input(r)
      if (i.flaky === true) continue
      const c = claims.get(r.session) ?? { verified: 0, contradicted: 0 }
      if (i.outcome === "verified") c.verified++
      else if (i.outcome === "contradicted") c.contradicted++
      claims.set(r.session, c)
    }
  }
  const out: Sample[] = []
  for (const [session, s] of settings) {
    const c = cost.get(session)
    if (!c) continue
    out.push({ session, project: c.project, ...s, costUsd: c.usd, changes: changes.get(session) ?? 0, ...(claims.get(session) ?? { verified: 0, contradicted: 0 }) })
  }
  return out
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

/** How one cost compares with another, in words: "a third of", "half", or "70% of". */
export function ratioWords(cheap: number, dear: number): string {
  const r = cheap / dear
  if (Math.abs(r - 1 / 3) < 0.04) return "a third of"
  if (Math.abs(r - 1 / 2) < 0.04) return "half"
  if (Math.abs(r - 2 / 3) < 0.04) return "two thirds of"
  if (Math.abs(r - 1 / 4) < 0.03) return "a quarter of"
  return `${Math.round(r * 100)}% of`
}

const name = (g: Pick<Group, "model" | "effort">) => `${g.model === "default" ? "the default model" : g.model} at ${g.effort === "default" ? "the default effort" : `${g.effort} effort`}`

export function advise(samples: readonly Sample[], project: string): Advice {
  const by = new Map<string, Sample[]>()
  for (const s of samples) {
    if (s.project !== project || s.changes < 1) continue
    const k = `${s.model} ${s.effort}`
    by.set(k, [...(by.get(k) ?? []), s])
  }
  const groups: Group[] = [...by.values()]
    .filter((l) => l.length >= MIN_GROUP)
    .map((l) => {
      const checked = l.reduce((n, s) => n + s.verified + s.contradicted, 0)
      const verified = l.reduce((n, s) => n + s.verified, 0)
      return {
        model: l[0]!.model,
        effort: l[0]!.effort,
        samples: l.length,
        costPerChange: median(l.map((s) => s.costUsd / s.changes)),
        ...(checked >= MIN_GROUP ? { verifiedRate: verified / checked } : {}),
        checked,
      }
    })
    .sort((a, b) => a.costPerChange - b.costPerChange)
  const from = [...groups].sort((a, b) => b.samples - a.samples || b.costPerChange - a.costPerChange)[0]
  const to =
    from?.verifiedRate === undefined
      ? undefined
      : groups.find((g) => g !== from && g.verifiedRate !== undefined && g.verifiedRate >= from.verifiedRate! - 0.02 && g.costPerChange <= 0.8 * from.costPerChange)
  if (!from || !to) return { project, groups }
  const same = to.verifiedRate! >= from.verifiedRate! + 0.02 ? "a better" : "the same"
  const words = `${name(to)} has had ${same} verified rate here (${Math.round(to.verifiedRate! * 100)}% of ${to.checked} checked claims) at ${ratioWords(to.costPerChange, from.costPerChange)} the cost per change of ${name(from)}, which you use most.`
  return { project, groups, suggestion: { from, to, words: words.charAt(0).toUpperCase() + words.slice(1) } }
}
