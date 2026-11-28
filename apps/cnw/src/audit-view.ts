/**
 * O56, feature 6 (owner, 25 Nov; ADR 0027): the Server page's audit log, filtered by who, words and dates, and taken
 * away as CSV. Read only. A cell that a spreadsheet would run as a formula is made plain text first.
 */
export interface AuditEntry {
  at: string
  user: string
  action: string
  detail: string
}

export interface AuditFilter {
  /** Words looked for in who, what and the detail, any case. */
  q?: string
  /** Exactly this person. */
  user?: string
  /** From this day, YYYY-MM-DD, and up to and with this day. */
  from?: string
  to?: string
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The filter as asked for, checked: anything not of the right form is left out. */
export function filterOf(q: Record<string, unknown>): AuditFilter {
  const s = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined)
  const day = (v: unknown) => (typeof v === "string" && DAY.test(v) ? v : undefined)
  const f: AuditFilter = {}
  const words = s(q.q, 200)
  const user = s(q.user, 200)
  const from = day(q.from)
  const to = day(q.to)
  if (words) f.q = words
  if (user) f.user = user
  if (from) f.from = from
  if (to) f.to = to
  return f
}

export function filterAudit(entries: AuditEntry[], f: AuditFilter): AuditEntry[] {
  const words = f.q?.toLowerCase().split(/\s+/).filter(Boolean) ?? []
  return entries.filter((e) => {
    if (f.user && e.user !== f.user) return false
    const day = e.at.slice(0, 10)
    if (f.from && day < f.from) return false
    if (f.to && day > f.to) return false
    const text = `${e.user} ${e.action.replace(/-/g, " ")} ${e.action} ${e.detail}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })
}

/** One CSV cell: quoted, quotes doubled, and a leading = + - @ (or tab, return) made text so no spreadsheet runs it. */
export function csvCell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return `"${safe.replace(/"/g, '""')}"`
}

export function auditCsv(entries: AuditEntry[]): string {
  const lines = [["When (UTC)", "Who", "What", "Detail"].map(csvCell).join(",")]
  for (const e of entries) lines.push([e.at, e.user, e.action, e.detail].map(csvCell).join(","))
  return lines.join("\r\n") + "\r\n"
}
