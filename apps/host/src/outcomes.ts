/**
 * Frontier build, Wave 5: what the work cost and what came of it, from the audit log and the usage figures on this
 * computer. Nothing is sent anywhere (D-090 runs locally only).
 *
 * D-076, cost per outcome: a session's cost divided by the changes that stayed (edits less the ones undone), so the
 * rework (undone edits and hunks, and commands run again after they failed) is inside the figure, not beside it.
 *
 * D-100, estimates from history: what a session in this project has cost and taken, as an interval (the 10th to the
 * 90th percentile) with the number of sessions behind it; with fewer than five, it says there is not enough history.
 *
 * D-078, claim calibration: per model, how often its "the tests pass" and the like were Verified against Contradicted.
 *
 * D-090, measured time: the time Claude took per task (per reply) in this project, as an interval, against the owner's
 * own baseline across every project.
 */
import fs from "node:fs"
import path from "node:path"
import { AuditRecord, listAuditFiles } from "@gatehouse/shared/audit"
import type { UsageTotals } from "./usage.js"

const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"])
const UNDO_EVENTS = new Set(["files_undone", "change_undone", "hunk_undone", "checkpoint_restored"])

/** The audit records of the last few files (a file a month), skipping damaged lines. */
export function recentAudit(auditDir: string | undefined, files = 3): AuditRecord[] {
  const out: AuditRecord[] = []
  if (!auditDir) return out
  for (const file of listAuditFiles(auditDir).slice(-files)) {
    let text = ""
    try {
      text = fs.readFileSync(path.join(auditDir, file), "utf8")
    } catch {
      continue
    }
    for (const raw of text.split("\n")) {
      if (!raw) continue
      try {
        const r = AuditRecord.safeParse(JSON.parse(raw))
        if (r.success) out.push(r.data)
      } catch {
        // a damaged line
      }
    }
  }
  return out
}

function inputOf(r: AuditRecord): Record<string, unknown> {
  try {
    const v = JSON.parse(r.inputJson) as unknown
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export interface SessionOutcome {
  session: string
  project: string
  costUsd: number
  durationMs: number
  replies: number
  edits: number
  undone: number
  reruns: number
  /** Edits that stayed: edits less the ones undone. */
  accepted: number
}

/** Each session's edits, undos and reruns from the audit, with its cost and time from the usage figures. */
export function sessionOutcomes(records: AuditRecord[], usage: Record<string, UsageTotals & { project: string }>): SessionOutcome[] {
  const by = new Map<string, SessionOutcome>()
  const get = (session: string, project: string) => {
    let o = by.get(session)
    if (!o) {
      const u = usage[session]
      o = { session, project: u?.project ?? project, costUsd: u?.costUsd ?? 0, durationMs: u?.durationMs ?? 0, replies: u?.results ?? 0, edits: 0, undone: 0, reruns: 0, accepted: 0 }
      by.set(session, o)
    }
    return o
  }
  for (const [session, u] of Object.entries(usage)) get(session, u.project)
  // A failed command, waiting to see whether it is run again in the same session.
  const failed = new Map<string, Set<string>>()
  for (const r of records) {
    const o = get(r.session, r.project ?? "")
    const input = inputOf(r)
    if (EDIT_TOOLS.has(r.tool) && r.verdict.outcome === "allow" && r.toolUseId) o.edits++
    else if (UNDO_EVENTS.has(r.event)) o.undone += Array.isArray(input.paths) ? Math.max(1, input.paths.length) : 1
    else if (r.event === "tool_failed" && typeof input.command === "string") (failed.get(r.session) ?? failed.set(r.session, new Set()).get(r.session)!).add(input.command)
    else if (r.tool === "Bash" && r.verdict.outcome === "allow" && r.toolUseId && typeof input.command === "string" && failed.get(r.session)?.delete(input.command)) o.reruns++
  }
  for (const o of by.values()) o.accepted = Math.max(0, o.edits - o.undone)
  return [...by.values()]
}

export interface CostPerOutcome {
  costUsd: number
  accepted: number
  edits: number
  undone: number
  reruns: number
  /** The whole cost, rework included, over the changes that stayed. */
  costPerAccepted?: number
  /** The share of the work that was rework: undone edits and reruns over all edits and reruns. */
  reworkShare: number
}

export function costPerOutcome(list: SessionOutcome[]): CostPerOutcome {
  const sum = (k: keyof SessionOutcome) => list.reduce((n, o) => n + (o[k] as number), 0)
  const costUsd = sum("costUsd")
  const accepted = sum("accepted")
  const edits = sum("edits")
  const undone = sum("undone")
  const reruns = sum("reruns")
  return {
    costUsd: round(costUsd, 4),
    accepted,
    edits,
    undone,
    reruns,
    ...(accepted ? { costPerAccepted: round(costUsd / accepted, 4) } : {}),
    reworkShare: edits + reruns ? round((Math.min(undone, edits) + reruns) / (edits + reruns), 3) : 0,
  }
}

export const MIN_SAMPLES = 5

export type Estimate = { n: number; enough: false } | { n: number; enough: true; low: number; mid: number; high: number }

/** The 10th, 50th and 90th percentiles (nearest rank) of the samples, with how many there are. */
export function estimate(samples: number[]): Estimate {
  const s = samples.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b)
  if (s.length < MIN_SAMPLES) return { n: s.length, enough: false }
  const at = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]!
  return { n: s.length, enough: true, low: at(0.1), mid: at(0.5), high: at(0.9) }
}

/** D-078: per model, Verified against Contradicted claims; unverified ones are not counted. */
export function claimCalibration(records: AuditRecord[], modelOf: (session: string) => string | undefined): Record<string, { verified: number; contradicted: number; score?: number }> {
  const out: Record<string, { verified: number; contradicted: number; score?: number }> = {}
  for (const r of records) {
    if (r.event !== "claim_verified") continue
    const input = inputOf(r)
    if (input.outcome !== "verified" && input.outcome !== "contradicted") continue
    const m = (out[(input.model as string | undefined) ?? modelOf(r.session) ?? "unknown"] ??= { verified: 0, contradicted: 0 })
    m[input.outcome]++
  }
  for (const m of Object.values(out)) m.score = round(m.verified / (m.verified + m.contradicted), 3)
  return out
}

export interface OutcomesReport {
  project: CostPerOutcome
  all: CostPerOutcome
  estimates: { cost: Estimate; minutes: Estimate }
  measured: { project: Estimate; baseline: Estimate }
  calibration: ReturnType<typeof claimCalibration>
}

/** Everything the Outcomes panel shows for one project. */
export function outcomesReport(
  project: string,
  records: AuditRecord[],
  usage: Record<string, UsageTotals & { project: string }>,
  modelOf: (session: string) => string | undefined,
): OutcomesReport {
  const list = sessionOutcomes(records, usage)
  const mine = list.filter((o) => o.project === project)
  const perTask = (o: SessionOutcome) => (o.replies ? o.durationMs / o.replies / 60000 : 0)
  return {
    project: costPerOutcome(mine),
    all: costPerOutcome(list),
    estimates: { cost: estimate(mine.map((o) => o.costUsd)), minutes: estimate(mine.map((o) => o.durationMs / 60000)) },
    measured: { project: estimate(mine.map(perTask)), baseline: estimate(list.map(perTask)) },
    calibration: claimCalibration(records, modelOf),
  }
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places
