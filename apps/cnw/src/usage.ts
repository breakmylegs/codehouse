/**
 * O56, feature 4 (owner, 25 Nov; ADR 0026): tokens and the API-equivalent cost across every computer, by computer,
 * project and model, from each computer's own usage report (its GET /api/usage/report, which its Usage page reads).
 * Totals only: no session titles, prompts or commands. Every figure is checked as it is read, so a computer that sends
 * something odd adds nothing rather than spoiling the sum.
 */

export interface Totals {
  costUsd: number
  tokens: number
}

export interface UsageLine extends Totals {
  key: string
  label: string
}

export interface FleetUsage {
  from: string
  to: string
  total: Totals
  byComputer: UsageLine[]
  byProject: UsageLine[]
  byModel: UsageLine[]
  /** Days a computer kept before it split usage by project and model: in the totals, in no project or model. */
  unsplit: Totals
  /** Computers that could not be asked (offline, or no answer): left out of every figure, and named. */
  missing: Array<{ id: string; label: string }>
  /** O56: how close each computer's signed-in account is to its plan limits, where it can say. */
  plans: PlanLine[]
}

export interface PlanLine {
  id: string
  label: string
  plan?: string
  limits: Array<{ label: string; percent: number }>
  /** Extra usage beyond the plan, as a share of what the organisation allows. */
  extraPercent?: number
}

/** A computer's /api/plan-usage answer, checked: undefined when it has no limits to show. */
export function planOf(id: string, label: string, raw: unknown): PlanLine | undefined {
  const u = raw && typeof raw === "object" ? (raw as { usage?: unknown }).usage : undefined
  if (!u || typeof u !== "object") return undefined
  const o = u as { plan?: unknown; limits?: unknown; extra?: unknown }
  const pct = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : undefined)
  const limits = (Array.isArray(o.limits) ? o.limits : [])
    .slice(0, 10)
    .map((l) => (l && typeof l === "object" ? (l as { label?: unknown; percent?: unknown }) : {}))
    .flatMap((l) => {
      const p = pct(l.percent)
      return p === undefined ? [] : [{ label: name(l.label, "Limit"), percent: p }]
    })
  const extra = o.extra && typeof o.extra === "object" ? pct((o.extra as { percent?: unknown }).percent) : undefined
  if (!limits.length && extra === undefined) return undefined
  return { id, label, ...(typeof o.plan === "string" && o.plan ? { plan: name(o.plan, "") } : {}), limits, ...(extra !== undefined ? { extraPercent: extra } : {}) }
}

export const RANGES = { 1: "Today", 7: "7 days", 30: "30 days" } as const
export type RangeDays = keyof typeof RANGES

/** The days asked for, as YYYY-MM-DD in UTC: today, or the last 7 or 30 days with today. */
export function rangeOf(days: RangeDays, now: number): { from: string; to: string } {
  const d = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  return { from: d(now - (days - 1) * 86_400_000), to: d(now) }
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(v, 1e12) : 0)

function totalsOf(t: unknown): Totals {
  const o = (t && typeof t === "object" ? t : {}) as Record<string, unknown>
  return { costUsd: num(o.costUsd), tokens: num(o.inputTokens) + num(o.outputTokens) + num(o.cacheReadTokens) + num(o.cacheCreationTokens) }
}

const add = (into: Map<string, UsageLine>, key: string, label: string, t: Totals) => {
  const line = into.get(key) ?? { key, label, costUsd: 0, tokens: 0 }
  line.costUsd += t.costUsd
  line.tokens += t.tokens
  into.set(key, line)
}

const name = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : fallback)

/** Adds up each computer's report; a computer whose report is undefined is named as missing. */
export function sumUsage(
  range: { from: string; to: string },
  reports: Array<{ id: string; label: string; report: unknown; plan?: unknown }>,
): FleetUsage {
  const plans = reports.flatMap((r) => planOf(r.id, r.label, r.plan) ?? [])
  const byComputer = new Map<string, UsageLine>()
  const byProject = new Map<string, UsageLine>()
  const byModel = new Map<string, UsageLine>()
  const unsplit: Totals = { costUsd: 0, tokens: 0 }
  const missing: FleetUsage["missing"] = []
  for (const { id, label, report } of reports) {
    if (!report || typeof report !== "object") {
      missing.push({ id, label })
      continue
    }
    const r = report as { days?: unknown; daysWithoutCells?: unknown }
    add(byComputer, id, label, { costUsd: 0, tokens: 0 })
    const days = r.days && typeof r.days === "object" ? (r.days as Record<string, unknown>) : {}
    for (const [day, cells] of Object.entries(days)) {
      if (day < range.from || day > range.to || !cells || typeof cells !== "object") continue
      for (const cell of Object.values(cells as Record<string, unknown>)) {
        const c = (cell && typeof cell === "object" ? cell : {}) as { project?: unknown; total?: unknown; models?: unknown }
        const t = totalsOf(c.total)
        add(byComputer, id, label, t)
        const project = name(c.project, "No project")
        add(byProject, project, project, t)
        const models = c.models && typeof c.models === "object" ? (c.models as Record<string, unknown>) : {}
        for (const [model, mt] of Object.entries(models)) add(byModel, name(model, "Unknown model"), name(model, "Unknown model"), totalsOf(mt))
      }
    }
    const old = r.daysWithoutCells && typeof r.daysWithoutCells === "object" ? (r.daysWithoutCells as Record<string, unknown>) : {}
    for (const [day, t] of Object.entries(old)) {
      if (day < range.from || day > range.to) continue
      const x = totalsOf(t)
      add(byComputer, id, label, x)
      unsplit.costUsd += x.costUsd
      unsplit.tokens += x.tokens
    }
  }
  const sorted = (m: Map<string, UsageLine>) => [...m.values()].sort((a, b) => b.costUsd - a.costUsd || b.tokens - a.tokens || a.label.localeCompare(b.label))
  const computers = sorted(byComputer)
  return {
    ...range,
    total: computers.reduce((s, l) => ({ costUsd: s.costUsd + l.costUsd, tokens: s.tokens + l.tokens }), { costUsd: 0, tokens: 0 }),
    byComputer: computers,
    byProject: sorted(byProject),
    byModel: sorted(byModel),
    unsplit,
    missing,
    plans,
  }
}
