/**
 * E-005 (enhancements rank 5, 30 Nov; ADR 0039): reviewing a plan. Notes on parts of it go back to Claude as one
 * structured "keep planning" message (a deny with a message, so no new permission path), and a revised plan shows
 * what changed since the one before it in the same session. Desktop only: the phone cannot edit (invariant 11).
 */

export type NoteKind = "comment" | "remove" | "replace"

export interface PlanNote {
  kind: NoteKind
  /** The part of the plan the note is about, as selected. */
  quote: string
  /** Your comment, or the text to put in its place. Empty for a removal. */
  text: string
}

const QUOTE_MAX = 400

const quoted = (s: string) => {
  const one = s.replace(/\s+/g, " ").trim()
  return `"${one.length > QUOTE_MAX ? `${one.slice(0, QUOTE_MAX)}...` : one}"`
}

/** The message Keep planning sends: each note in order, then the overall note. Empty when there is nothing to say. */
export function planFeedback(notes: PlanNote[], overall: string): string {
  const lines = notes
    .filter((n) => n.quote.trim() && (n.kind === "remove" || n.text.trim()))
    .map((n, i) => {
      const at = quoted(n.quote)
      if (n.kind === "remove") return `${i + 1}. Remove ${at}.`
      if (n.kind === "replace") return `${i + 1}. Replace ${at} with: ${n.text.trim()}`
      return `${i + 1}. On ${at}: ${n.text.trim()}`
    })
  const o = overall.trim()
  if (!lines.length && !o) return ""
  return [
    "Keep planning: revise the plan with these notes and present it again. Do not start the work yet.",
    ...(lines.length ? ["", "Notes on parts of the plan:", ...lines] : []),
    ...(o ? ["", "Overall:", o] : []),
  ].join("\n")
}

export interface DiffLine {
  kind: "same" | "added" | "removed"
  text: string
}

/** Lines added, removed and kept from one plan to the next (longest common subsequence; plans are short). */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split("\n")
  const b = after.split("\n")
  // Past this many cells, a plain "everything changed" is shown rather than spending the window's time.
  if (a.length * b.length > 4_000_000)
    return [...a.map((text) => ({ kind: "removed" as const, text })), ...b.map((text) => ({ kind: "added" as const, text }))]
  const n = a.length
  const m = b.length
  const lcs: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]! })
      i++
      j++
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) out.push({ kind: "removed", text: a[i++]! })
    else out.push({ kind: "added", text: b[j++]! })
  }
  while (i < n) out.push({ kind: "removed", text: a[i++]! })
  while (j < m) out.push({ kind: "added", text: b[j++]! })
  return out
}

/** The plans each session has shown, newest last, kept for this window's life (and a reload, in sessionStorage). */
const KEY = "codehouse.plans"
const KEEP = 5

type Seen = Record<string, Array<{ id: string; text: string }>>

function load(): Seen {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "{}")
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Seen) : {}
  } catch {
    return {}
  }
}

/** Records a plan card as seen, and gives the plan shown before it in the same session, if any. */
export function seePlan(sessionId: string, requestId: string, text: string): string | undefined {
  const seen = load()
  const list = Array.isArray(seen[sessionId]) ? seen[sessionId].filter((p) => p && typeof p.id === "string" && typeof p.text === "string") : []
  const at = list.findIndex((p) => p.id === requestId)
  const before = (at >= 0 ? list.slice(0, at) : list).at(-1)?.text
  if (at < 0) {
    seen[sessionId] = [...list, { id: requestId, text }].slice(-KEEP)
    try {
      sessionStorage.setItem(KEY, JSON.stringify(seen))
    } catch {
      // Full or unavailable: the diff is a convenience, so the plan is still shown.
    }
  }
  return before !== undefined && before !== text ? before : undefined
}
