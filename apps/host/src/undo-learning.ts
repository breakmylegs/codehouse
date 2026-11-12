/**
 * D-073, the undo-learning loop (Frontier build, Wave 5): when you undo changes of the same kind (files in the same
 * folder, of the same type) or refuse calls of the same kind (the same rule) three times or more, Codehouse proposes a
 * line for the project's CLAUDE.md, with the records behind it.
 *
 * Applying it writes the line and nothing else: the change is then one D-059 has not pinned, so no session there
 * starts or takes a turn until you read the diff and approve it, as with any change to what the project tells Claude.
 */
import fs from "node:fs"
import path from "node:path"
import type { AuditRecord } from "@gatehouse/shared/audit"
import { writeFileAtomic } from "@gatehouse/shared/node"

export const LESSON_THRESHOLD = 3
export const LESSONS_HEADING = "## Learned from undos and refusals"

const UNDO_EVENTS = new Set(["files_undone", "change_undone", "hunk_undone"])
/** Refusals that say something about what Claude should not try: a person's no, or the rules' and floor's deny. */
const DENY_EVENTS = new Set(["decision", "human_decision", "floor_deny"])

export interface Lesson {
  key: string
  kind: "undo" | "deny"
  count: number
  /** The line proposed for CLAUDE.md. */
  line: string
  evidence: Array<{ seq: number; ts: string; event: string; detail: string }>
}

function inputOf(r: AuditRecord): Record<string, unknown> {
  try {
    const v = JSON.parse(r.inputJson) as unknown
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** The folder and file type of a path inside the project, as a glob: src/db/migrations/*.sql. */
export function patternOf(cwd: string, file: string): string | undefined {
  const rel = path.relative(cwd, path.resolve(cwd, file)).replace(/\\/g, "/")
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return undefined
  const dir = path.posix.dirname(rel)
  const ext = path.posix.extname(rel)
  return `${dir === "." ? "" : `${dir}/`}*${ext}`
}

/** What each record says about the kind of thing undone or refused, if anything. */
function kindsOf(cwd: string, r: AuditRecord): Array<{ key: string; kind: "undo" | "deny"; detail: string; reason?: string }> {
  const input = inputOf(r)
  if (UNDO_EVENTS.has(r.event)) {
    const paths = Array.isArray(input.paths) ? input.paths.filter((p): p is string => typeof p === "string") : typeof input.path === "string" ? [input.path] : []
    const seen = new Set<string>()
    const out: Array<{ key: string; kind: "undo"; detail: string }> = []
    for (const p of paths) {
      const pattern = patternOf(cwd, p)
      if (pattern && !seen.has(pattern)) {
        seen.add(pattern)
        out.push({ key: `undo:${pattern}`, kind: "undo", detail: p.replace(/\\/g, "/") })
      }
    }
    return out
  }
  if (DENY_EVENTS.has(r.event) && r.verdict.outcome === "deny" && r.toolUseId)
    return [{ key: `deny:${r.tool}:${r.verdict.ruleId}`, kind: "deny", detail: `${r.tool}: ${r.verdict.reason}`.slice(0, 200), reason: r.verdict.reason }]
  return []
}

/** The lessons the project's records hold: three or more undos or refusals of one kind, not yet in CLAUDE.md. */
export function lessons(cwd: string, project: string, records: AuditRecord[], claudeMd = readClaudeMd(cwd)): Lesson[] {
  const groups = new Map<string, Lesson & { reason?: string }>()
  const here = path.resolve(cwd).toLowerCase()
  for (const r of records) {
    // An undo is recorded with the folder, not always the project's name.
    if (r.project !== project && !(r.cwd && path.resolve(r.cwd).toLowerCase() === here)) continue
    for (const k of kindsOf(cwd, r)) {
      const g = groups.get(k.key) ?? { key: k.key, kind: k.kind, count: 0, line: "", evidence: [], ...(k.reason ? { reason: k.reason } : {}) }
      g.count++
      if (g.evidence.length < 10) g.evidence.push({ seq: r.seq, ts: r.ts, event: r.event, detail: k.detail })
      groups.set(k.key, g)
    }
  }
  const out: Lesson[] = []
  for (const { reason, ...g } of groups.values()) {
    if (g.count < LESSON_THRESHOLD) continue
    const [, a, b] = g.key.split(":") as [string, string, string?]
    // The stem stays the same as the count grows, so a lesson already in CLAUDE.md is not proposed again.
    const stem = g.kind === "undo" ? `- Ask before changing files matching \`${a}\`` : `- Do not use ${a} in the way the rule \`${b}\` refuses`
    g.line =
      g.kind === "undo"
        ? `${stem}: changes there were undone ${g.count} times.`
        : `${stem} (refused ${g.count} times: ${(reason ?? "").replace(/\s+/g, " ").slice(0, 140)}).`
    if (claudeMd.includes(stem)) continue
    out.push(g)
  }
  return out.sort((x, y) => y.count - x.count || x.key.localeCompare(y.key))
}

export function readClaudeMd(cwd: string): string {
  try {
    return fs.readFileSync(path.join(cwd, "CLAUDE.md"), "utf8")
  } catch {
    return ""
  }
}

/** Adds the lesson's line under its heading in the project's CLAUDE.md, written atomically. */
export async function applyLesson(cwd: string, lesson: Lesson): Promise<void> {
  const file = path.join(cwd, "CLAUDE.md")
  const before = readClaudeMd(cwd)
  const eol = before.includes("\r\n") ? "\r\n" : "\n"
  let text: string
  const at = before.indexOf(LESSONS_HEADING)
  if (at >= 0) {
    const end = before.indexOf(eol + "## ", at + LESSONS_HEADING.length)
    const cut = end >= 0 ? end : before.replace(/\s+$/, "").length
    text = before.slice(0, cut).replace(/\s+$/, "") + eol + lesson.line + eol + before.slice(cut)
  } else {
    text = (before ? before.replace(/\s+$/, "") + eol + eol : "") + LESSONS_HEADING + eol + eol + lesson.line + eol
  }
  if (!text.endsWith(eol)) text += eol
  await writeFileAtomic(file, text)
}
