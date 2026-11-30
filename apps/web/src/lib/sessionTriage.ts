import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import type { NeedsYou } from "./needsYou"

/**
 * E-006 (enhancements rank 6, 30 Nov; ADR 0041): one list across every session, in the order you deal with them.
 * Needs you (a request waiting, or a session stopped, failed or possibly stuck), Ready for review (it finished work
 * since you last looked at it), Working, and Completed (finished, and you have looked since). With many sessions the
 * bottleneck is review, so a finished session is not "done" until you have seen it.
 */
export type TriageGroup = "needs" | "review" | "working" | "done"

export interface TriageRow {
  session: SessionInfo
  group: TriageGroup
  /** Why it needs you, when it does. */
  why?: string
  /** When it last changed. */
  at: string
}

export const GROUP_TITLE: Record<TriageGroup, string> = {
  needs: "Needs you",
  review: "Ready for review",
  working: "Working",
  done: "Completed",
}

/** The most completed sessions listed; the rest are on Sessions. */
export const DONE_SHOWN = 20

/** When a session last changed: its activeAt, or when it began on an older Host. */
export const changedAt = (s: SessionInfo): string => s.activeAt ?? s.createdAt

export function triage(sessions: Record<string, SessionInfo>, attention: NeedsYou[], viewed: Record<string, string>): TriageRow[] {
  const why = new Map(attention.map((a) => [a.sessionId, a.text]))
  const rows: TriageRow[] = []
  for (const s of Object.values(sessions)) {
    if (s.archived || s.state === "ended") continue
    const at = changedAt(s)
    if (s.pendingApprovals > 0) rows.push({ session: s, group: "needs", why: s.pendingApprovals === 1 ? "1 request waiting for you" : `${s.pendingApprovals} requests waiting for you`, at })
    else if (why.has(s.id)) rows.push({ session: s, group: "needs", why: why.get(s.id)!, at })
    else if (s.state === "running" || s.state === "starting" || s.state === "waiting") rows.push({ session: s, group: "working", at })
    // Finished work you have not looked at since: it changed after it began, and after you last opened it.
    else if (at > s.createdAt && at > (viewed[s.id] ?? "")) rows.push({ session: s, group: "review", at })
    else rows.push({ session: s, group: "done", at })
  }
  const order: TriageGroup[] = ["needs", "review", "working", "done"]
  rows.sort((a, b) => {
    const g = order.indexOf(a.group) - order.indexOf(b.group)
    if (g) return g
    // Needs you and Working: the one waiting longest first. Review and Completed: the newest first.
    return a.group === "needs" || a.group === "working" ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at)
  })
  let done = 0
  return rows.filter((r) => r.group !== "done" || ++done <= DONE_SHOWN)
}

/** When you last looked at each session, kept in this window's storage. */
const KEY = "codehouse.viewed"

export function readViewed(): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}")
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}

/** Marks a session looked at now; keeps the newest 500. */
export function markViewed(id: string, now = new Date()): Record<string, string> {
  const all = { ...readViewed(), [id]: now.toISOString() }
  const kept = Object.fromEntries(
    Object.entries(all)
      .sort(([, a], [, b]) => b.localeCompare(a))
      .slice(0, 500),
  )
  try {
    localStorage.setItem(KEY, JSON.stringify(kept))
  } catch {
    // Full or unavailable: the list still works for this window's life.
  }
  return kept
}
