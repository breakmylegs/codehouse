/**
 * O56, feature 5 (owner, 25 Nov; ADR 0031): the activity feed and the daily digest. CNW keeps what happened across the
 * computers, by day: a request newly waiting, a session that finished, stopped or stalled, a pull request opened, a
 * computer gone offline or out of date. Only the metadata (when, which computer, which session, what kind, which
 * project), never a transcript, a command or a title, for 30 days, and an owner or admin can switch it off (which also
 * forgets what was kept). The digest is counts only.
 */
export const ACTIVITY_KINDS = ["waiting", "finished", "pr", "error", "stalled", "offline", "outdated"] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]
export const KEEP_DAYS = 30
export const MAX_ENTRIES = 5000

export interface ActivityEntry {
  /** ISO time. */
  at: string
  computer: string
  kind: ActivityKind
  session?: string
  project?: string
}

export interface ActivityFile {
  /** Kept unless an owner or admin switched it off. */
  on?: boolean
  entries: ActivityEntry[]
  /** The daily digest: the channel told, and the hour (0 to 23, UTC, as the entries' times are). Absent: no digest. */
  digest?: { channel: string; hour: number }
  /** The last day a digest was sent for, YYYY-MM-DD. */
  digestSent?: string
}

export const isOn = (f: ActivityFile) => f.on !== false

const clip = (v: unknown, max: number) => (typeof v === "string" && v ? v.slice(0, max) : undefined)

/** Adds entries, dropping any older than 30 days and the oldest past 5000; only the metadata is kept. */
export function addActivity(f: ActivityFile, add: ActivityEntry[], now: number): ActivityFile {
  if (!isOn(f) || !add.length) return f
  const since = new Date(now - KEEP_DAYS * 86_400_000).toISOString()
  const clean = add.map((e) => ({
    at: e.at,
    computer: e.computer.slice(0, 100),
    kind: e.kind,
    ...(clip(e.session, 100) ? { session: clip(e.session, 100) } : {}),
    ...(clip(e.project, 80) ? { project: clip(e.project, 80) } : {}),
  }))
  return { ...f, entries: [...f.entries.filter((e) => e.at >= since), ...clean].slice(-MAX_ENTRIES) }
}

/** The entries over the last n days, newest first, for the computers a person sees. */
export function recent(f: ActivityFile, days: number, now: number, sees: (computer: string) => boolean): ActivityEntry[] {
  const since = new Date(now - Math.max(1, Math.min(KEEP_DAYS, days)) * 86_400_000).toISOString()
  return f.entries.filter((e) => e.at >= since && sees(e.computer)).reverse()
}

/** One day's counts by kind, for the digest: counts only, never a name. */
export function dayCounts(f: ActivityFile, day: string): Record<ActivityKind, number> {
  const out = Object.fromEntries(ACTIVITY_KINDS.map((k) => [k, 0])) as Record<ActivityKind, number>
  for (const e of f.entries) if (e.at.slice(0, 10) === day) out[e.kind]++
  return out
}

const WORDS: Record<ActivityKind, [string, string]> = {
  waiting: ["request waited on you", "requests waited on you"],
  finished: ["session finished", "sessions finished"],
  pr: ["pull request opened", "pull requests opened"],
  error: ["session stopped with an error", "sessions stopped with an error"],
  stalled: ["session stalled", "sessions stalled"],
  offline: ["computer went offline", "times a computer went offline"],
  outdated: ["computer fell out of date", "computers fell out of date"],
}

/** The digest's text: yesterday's counts, or a line saying it was quiet. */
export function digestText(counts: Record<ActivityKind, number>): string {
  const parts = ACTIVITY_KINDS.filter((k) => counts[k] > 0).map((k) => `${counts[k]} ${WORDS[k][counts[k] === 1 ? 0 : 1]}`)
  return parts.length ? `${parts.join(", ")}.` : "A quiet day: nothing waited, finished or stopped."
}

/** Whether a digest is due: switched on, past its hour, and not sent for yesterday yet. Returns yesterday's date. */
export function digestDue(f: ActivityFile, now: Date): string | undefined {
  if (!f.digest || !isOn(f)) return undefined
  if (now.getUTCHours() < f.digest.hour) return undefined
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1)).toISOString().slice(0, 10)
  return f.digestSent === day ? undefined : day
}
