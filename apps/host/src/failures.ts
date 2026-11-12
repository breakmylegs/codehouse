/**
 * D-072 and D-069 (Frontier build, Wave 5): what goes wrong, and where.
 *
 * D-072, the failure taxonomy: from the audit log, each failure in its class (a loop, a tool error, a failing test, an
 * undo, a contradicted claim, a denial), counted per project and per model.
 *
 * D-069, the hotspot map: the project's files ranked by how often agents changed them (churn), how branchy they are
 * (complexity, counted from the file's own decision points), and how often agents failed on them (errors, undos and
 * denials on that file), so the file most worth attention comes first.
 */
import fs from "node:fs"
import path from "node:path"
import type { AuditRecord } from "@gatehouse/shared/audit"

export type FailureClass = "loop" | "tool error" | "failing test" | "undo" | "contradicted claim" | "denial"
export const CLASSES: FailureClass[] = ["loop", "tool error", "failing test", "undo", "contradicted claim", "denial"]

const TEST_COMMAND = /\b(npm (run )?test|npx (vitest|jest)|vitest|jest|pytest|python -m pytest|dotnet test|go test|cargo test|mvn test|gradle test)\b/i
const UNDO = new Set(["files_undone", "change_undone", "hunk_undone", "checkpoint_restored"])

function inputOf(r: AuditRecord): Record<string, unknown> {
  try {
    const v = JSON.parse(r.inputJson) as unknown
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** The class of one record, or undefined when it is not a failure. */
export function classify(r: AuditRecord): FailureClass | undefined {
  const input = inputOf(r)
  if (r.event === "thrash_warned" || r.event === "thrash_paused") return "loop"
  if (r.event === "tool_failed") return TEST_COMMAND.test(String(input.command ?? "")) ? "failing test" : "tool error"
  if (UNDO.has(r.event)) return "undo"
  if (r.event === "claim_verified" && input.outcome === "contradicted") return input.kind === "tests" ? "failing test" : "contradicted claim"
  if (r.verdict.outcome === "deny" && r.toolUseId) return "denial"
  return undefined
}

export interface Taxonomy {
  total: Record<FailureClass, number>
  byProject: Record<string, Record<FailureClass, number>>
  byModel: Record<string, Record<FailureClass, number>>
}

const zero = (): Record<FailureClass, number> => Object.fromEntries(CLASSES.map((c) => [c, 0])) as Record<FailureClass, number>

export function taxonomy(records: AuditRecord[], modelOf: (session: string) => string | undefined): Taxonomy {
  const t: Taxonomy = { total: zero(), byProject: {}, byModel: {} }
  for (const r of records) {
    const c = classify(r)
    if (!c) continue
    t.total[c]++
    const p = r.project ?? "(no project)"
    ;(t.byProject[p] ??= zero())[c]++
    const m = (inputOf(r).model as string | undefined) ?? modelOf(r.session) ?? "unknown"
    ;(t.byModel[m] ??= zero())[c]++
  }
  return t
}

export interface Hotspot {
  file: string
  churn: number
  complexity: number
  failures: number
  score: number
}

const DECISIONS = /\b(if|else if|for|while|case|catch|switch)\b|&&|\|\||\?\s*[^:]+:/g

/** The project's files by churn, complexity and agent failures, highest first. */
export function hotspots(root: string, records: AuditRecord[], top = 10): Hotspot[] {
  const rel = (p: string) => {
    const r = path.relative(root, path.resolve(root, p)).replace(/\\/g, "/")
    return r && !r.startsWith("..") && !path.isAbsolute(r) ? r : undefined
  }
  const churn = new Map<string, number>()
  const failures = new Map<string, number>()
  for (const r of records) {
    const input = inputOf(r)
    const f = typeof input.file_path === "string" ? rel(input.file_path) : undefined
    if (!f) continue
    if (["Edit", "Write", "MultiEdit"].includes(r.tool) && r.verdict.outcome === "allow" && r.toolUseId) churn.set(f, (churn.get(f) ?? 0) + 1)
    if (classify(r)) failures.set(f, (failures.get(f) ?? 0) + 1)
  }
  const files = [...new Set([...churn.keys(), ...failures.keys()])]
  const out: Hotspot[] = files.map((file) => {
    let complexity = 1
    try {
      complexity += (fs.readFileSync(path.join(root, file), "utf8").match(DECISIONS) ?? []).length
    } catch {
      // gone
    }
    const c = churn.get(file) ?? 0
    const fl = failures.get(file) ?? 0
    // Churn and complexity grow it slowly; agent failures on the file weigh most.
    return { file, churn: c, complexity, failures: fl, score: Math.round((1 + c) * Math.log2(1 + complexity) * (1 + 2 * fl) * 10) / 10 }
  })
  return out.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file)).slice(0, top)
}
