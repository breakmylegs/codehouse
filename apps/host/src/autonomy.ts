/**
 * D-019, earned-autonomy proposals (Frontier build, Wave 4). Each project's track record over the last 30 days, from
 * the audit log: the calls allowed, how many were undone afterwards, the floor's blocks, the sealed checks passed and the
 * claims verified. A project with enough allowed work, nothing undone, no floor hits and some checked claims or sealed
 * passes has earned a proposal to raise the default level by one step. The proposal never applies by itself: raising is
 * your own action on the desktop, through the same save as any loosening (D-024's typed phrase and ten-minute wait).
 */
import type { AuditRecord } from "@gatehouse/shared/audit"

export interface TrackRecord {
  project: string
  allowed: number
  undone: number
  floorHits: number
  sealedPasses: number
  verified: number
  earned: boolean
  /** Why, or why not yet, in words. */
  why: string
}

export const EARN = { days: 30, allowed: 50, verified: 3 } as const

const UNDO_EVENTS = new Set(["files_undone", "change_undone", "checkpoint_restored", "hunk_undone"])

export function trackRecords(records: AuditRecord[], now = Date.now()): TrackRecord[] {
  const since = now - EARN.days * 86_400_000
  const by = new Map<string, Omit<TrackRecord, "earned" | "why">>()
  for (const r of records) {
    if (!r.project || Date.parse(r.ts) < since) continue
    const t = by.get(r.project) ?? { project: r.project, allowed: 0, undone: 0, floorHits: 0, sealedPasses: 0, verified: 0 }
    if (r.verdict.decidedBy === "floor") t.floorHits++
    else if (UNDO_EVENTS.has(r.event)) t.undone++
    else if (/held_?out/i.test(r.event) && r.verdict.outcome === "allow") t.sealedPasses++
    else if (r.event === "claim_verified") {
      try {
        if ((JSON.parse(r.inputJson) as { outcome?: string }).outcome === "verified") t.verified++
      } catch {
        // not readable
      }
    } else if (r.verdict.outcome === "allow" && r.toolUseId) t.allowed++
    by.set(r.project, t)
  }
  return [...by.values()]
    .map((t) => {
      const short: string[] = []
      if (t.allowed < EARN.allowed) short.push(`${t.allowed} of ${EARN.allowed} allowed calls`)
      if (t.undone) short.push(`${t.undone} undone`)
      if (t.floorHits) short.push(`${t.floorHits} blocked by the floor`)
      if (t.verified + t.sealedPasses < EARN.verified) short.push(`${t.verified + t.sealedPasses} of ${EARN.verified} checked claims or sealed passes`)
      const earned = short.length === 0
      return {
        ...t,
        earned,
        why: earned
          ? `In the last ${EARN.days} days, ${t.allowed} calls were allowed and none undone, the floor blocked nothing, and ${t.verified} claims were verified and ${t.sealedPasses} sealed checks passed.`
          : `Not yet: ${short.join(", ")}.`,
      }
    })
    .sort((a, b) => Number(b.earned) - Number(a.earned) || b.allowed - a.allowed)
}
