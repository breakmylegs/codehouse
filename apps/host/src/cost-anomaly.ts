/**
 * E-035 (enhancements rank 35, 3 Dec; ADR 0071): a calm notice when a session spends at several times its project's
 * usual rate per turn, which catches a runaway loop or a blown-up context before a budget alert would. A notice only:
 * budgets never stop work unless switched on (ADR 0030), and this stops nothing.
 *
 * The usual rate is the median cost per turn of the project's other sessions over the last 30 days, from the usage
 * report, once there are at least five; a session is told once, when after three turns or more it runs at three times
 * that or more.
 */
import type { UsageReport } from "./usage.js"

export const MIN_BASELINE = 5
export const MIN_TURNS = 3
export const RATIO = 3

export interface Spend {
  costUsd: number
  turns: number
}

/** Each session's spend in the report, with its project. */
export function spendBySession(report: Pick<UsageReport, "days">): Map<string, Spend & { project: string }> {
  const out = new Map<string, Spend & { project: string }>()
  for (const cells of Object.values(report.days))
    for (const [id, cell] of Object.entries(cells)) {
      const was = out.get(id) ?? { project: cell.project, costUsd: 0, turns: 0 }
      out.set(id, { project: cell.project, costUsd: was.costUsd + cell.total.costUsd, turns: was.turns + cell.total.turns })
    }
  return out
}

/** The project's usual cost per turn (the median of its other sessions), or nothing with too few to say. */
export function usualRate(spend: Map<string, Spend & { project: string }>, project: string, except: string): number | undefined {
  const rates = [...spend]
    .filter(([id, s]) => id !== except && s.project === project && s.turns > 0 && s.costUsd > 0)
    .map(([, s]) => s.costUsd / s.turns)
    .sort((a, b) => a - b)
  if (rates.length < MIN_BASELINE) return undefined
  const m = Math.floor(rates.length / 2)
  return rates.length % 2 ? rates[m] : (rates[m - 1]! + rates[m]!) / 2
}

/** The notice for a session running well above its project's usual rate, or nothing. */
export function anomaly(now: Spend, usual: number | undefined): string | undefined {
  if (usual === undefined || usual <= 0 || now.turns < MIN_TURNS) return undefined
  const rate = now.costUsd / now.turns
  const times = rate / usual
  if (times < RATIO) return undefined
  const money = (n: number) => `$${n < 0.1 ? n.toFixed(3) : n.toFixed(2)}`
  return `This session is spending about ${money(rate)} a turn, ${Math.round(times)} times this project's usual ${money(usual)}. It may be going round in circles or carrying a very large context: worth a look.`
}
