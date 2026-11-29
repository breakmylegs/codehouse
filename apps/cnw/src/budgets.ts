import type { FleetUsage } from "./usage.js"

/**
 * O56, feature 4 (owner, 25 Nov; ADR 0030): budgets that alert. Each is a limit at API prices, in US dollars, over today,
 * 7 days or 30 days, for every computer, one computer or one project. When the spend reaches it, the channels and
 * devices that chose "Budget reached" are told once for that period. A budget never stops anything: stopping work at a
 * budget would make a computer act, and is not built.
 */
export const BUDGET_PERIODS = [1, 7, 30] as const
export type BudgetPeriod = (typeof BUDGET_PERIODS)[number]

export interface Budget {
  id: string
  /** "all", or a computer ("computer:<id>"), or a project ("project:<name>"). */
  scope: string
  period: BudgetPeriod
  usd: number
}

export interface BudgetFile {
  budgets: Budget[]
  /** Per budget, the first day of the period it was last told about, so each period tells once. */
  told?: Record<string, string>
}

/** A budget as typed, checked; a message when it cannot be one. */
export function checkBudget(raw: unknown, computers: string[]): Omit<Budget, "id"> | string {
  const o = (raw && typeof raw === "object" ? raw : {}) as { scope?: unknown; period?: unknown; usd?: unknown }
  const period = Number(o.period)
  if (!(BUDGET_PERIODS as readonly number[]).includes(period)) return "A budget is for today, 7 days or 30 days."
  const usd = Number(o.usd)
  if (!Number.isFinite(usd) || usd <= 0 || usd > 1_000_000) return "A budget is an amount over $0, up to $1,000,000."
  const scope = typeof o.scope === "string" ? o.scope.trim() : ""
  if (scope === "all") return { scope, period: period as BudgetPeriod, usd: Math.round(usd * 100) / 100 }
  if (scope.startsWith("computer:") && computers.includes(scope.slice(9))) return { scope, period: period as BudgetPeriod, usd: Math.round(usd * 100) / 100 }
  if (/^project:[^\n]{1,80}$/.test(scope)) return { scope, period: period as BudgetPeriod, usd: Math.round(usd * 100) / 100 }
  return "Say what the budget is for: every computer, a paired computer, or a project."
}

/** What a budget's scope has spent in that period's usage. */
export function spentOn(b: Budget, u: FleetUsage): number {
  if (b.scope === "all") return u.total.costUsd
  if (b.scope.startsWith("computer:")) return u.byComputer.find((l) => l.key === b.scope.slice(9))?.costUsd ?? 0
  return u.byProject.find((l) => l.key === b.scope.slice(8))?.costUsd ?? 0
}

export interface BudgetReached {
  budget: Budget
  spent: number
  /** The first day of the period it is for. */
  from: string
}

/** The budgets reached in these periods' usage and not yet told about for that period. */
export function budgetsReached(file: BudgetFile, usage: Partial<Record<BudgetPeriod, FleetUsage>>): BudgetReached[] {
  const out: BudgetReached[] = []
  for (const b of file.budgets) {
    const u = usage[b.period]
    if (!u) continue
    const spent = spentOn(b, u)
    if (spent >= b.usd && file.told?.[b.id] !== u.from) out.push({ budget: b, spent, from: u.from })
  }
  return out
}

/** How a budget's scope reads, for a message and the page. */
export function scopeText(b: Pick<Budget, "scope">, labelOf: (computer: string) => string | undefined): string {
  if (b.scope === "all") return "every computer"
  if (b.scope.startsWith("computer:")) return labelOf(b.scope.slice(9)) ?? "a computer no longer paired"
  return `the project ${b.scope.slice(8)}`
}

export const periodText = (p: BudgetPeriod) => (p === 1 ? "today" : `the last ${p} days`)
