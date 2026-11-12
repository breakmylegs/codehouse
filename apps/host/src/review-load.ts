/**
 * D-089, a review load meter (Frontier build, Wave 4). How long the change in hand would take a person to review
 * properly, from its files, its lines and its risk (what the local analysis found and the riskiest decision in it); and
 * a warning when the session is producing more to review per hour than the reviewing time you have (Settings, Sessions,
 * Review capacity, in minutes an hour).
 */
export interface ReviewEstimate {
  minutes: number
  /** In words: what the estimate is made of. */
  basis: string
}

/** About 40 added and 80 removed lines a minute, half a minute a file to find one's way, and more for risk. */
export function estimateReview(o: { files: Array<{ added: number; removed: number; binary?: boolean }>; risk: number; findings: number }): ReviewEstimate {
  const text = o.files.filter((f) => !f.binary)
  const added = text.reduce((n, f) => n + f.added, 0)
  const removed = text.reduce((n, f) => n + f.removed, 0)
  const base = o.files.length * 0.5 + added / 40 + removed / 80
  const weight = 1 + Math.min(100, Math.max(0, o.risk)) / 100 + o.findings * 0.1
  const minutes = o.files.length ? Math.max(1, Math.round(base * weight)) : 0
  return {
    minutes,
    basis: `${o.files.length} file${o.files.length === 1 ? "" : "s"}, ${added} line${added === 1 ? "" : "s"} added and ${removed} removed${o.risk ? `, risk up to ${o.risk}` : ""}${o.findings ? `, ${o.findings} finding${o.findings === 1 ? "" : "s"}` : ""}`,
  }
}

/** Whether the change since `since` makes more review per hour than the capacity; undefined when there is no capacity set. */
export function overCapacity(est: ReviewEstimate, since: string, now: number, capacityPerHour: number | undefined): string | undefined {
  if (!capacityPerHour || capacityPerHour <= 0 || !est.minutes) return undefined
  const hours = Math.max(1 / 6, (now - Date.parse(since)) / 3_600_000)
  const rate = est.minutes / hours
  if (rate <= capacityPerHour) return undefined
  return `This session is making about ${Math.round(rate)} minutes of review an hour, more than the ${capacityPerHour} you set. Slow it down, or review in parts.`
}
