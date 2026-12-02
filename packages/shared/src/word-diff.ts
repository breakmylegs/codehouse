import { diffLines, diffWordsWithSpace } from "diff"

/**
 * E-013 (enhancements rank 13, 2 Dec; ADR 0049): what changed inside a line, and lines that moved. A line diff shows a
 * one-word change as a whole line out and a whole line in, and a block moved as a delete and an add; this marks the
 * words that differ in a changed line, and a line that left one place and arrived in another as moved.
 *
 *  - A removed and an added line in the same stretch of changes are paired when they share at least half their words
 *    (or differ only in spacing); each then carries its words, the changed ones marked.
 *  - A removed line left unpaired that arrives, unchanged but for its indent, as an unpaired added line elsewhere is
 *    marked moved, both where it left and where it arrived. Lines too short to tell apart (`}`, `return`) never count.
 */
export type LineKind = "same" | "added" | "removed"

export interface WordPart {
  text: string
  changed: boolean
}

export interface MarkedLine {
  kind: LineKind
  text: string
  /** The words of a changed line, those that differ marked. */
  parts?: WordPart[]
  /** The line left here and arrived elsewhere (removed), or arrived from elsewhere (added). */
  moved?: boolean
}

/** Shorter than this, once trimmed, a line is too common to call a move. */
const MIN_MOVE = 8
/** Past these, a diff is shown as lines only: marking words would cost the window more than it gives. */
const MAX_LINES = 4000
const MAX_LINE = 2000

const words = (s: string): string[] => s.match(/[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? []

/** How alike two lines are: the share of their words they have in common (0 to 1). */
export function likeness(a: string, b: string): number {
  if (a.trim() === b.trim()) return 1
  const wa = words(a)
  const wb = words(b)
  if (!wa.length || !wb.length) return 0
  const left = new Map<string, number>()
  for (const w of wa) left.set(w, (left.get(w) ?? 0) + 1)
  let common = 0
  for (const w of wb) {
    const n = left.get(w) ?? 0
    if (n > 0) {
      common++
      left.set(w, n - 1)
    }
  }
  return (2 * common) / (wa.length + wb.length)
}

/** The words of an old and a new line, each side's own changes marked. */
export function wordParts(before: string, after: string): { removed: WordPart[]; added: WordPart[] } {
  const removed: WordPart[] = []
  const added: WordPart[] = []
  for (const c of diffWordsWithSpace(before, after)) {
    if (!c.added) removed.push({ text: c.value, changed: !!c.removed })
    if (!c.removed) added.push({ text: c.value, changed: !!c.added })
  }
  return { removed, added }
}

/** The text an Edit or MultiEdit request would replace, and what with: one pair per edit, at most 20. */
export function editPairs(tool: string, input: Record<string, unknown>): Array<{ oldText: string; newText: string }> {
  const one = (e: unknown) => {
    const o = e && typeof e === "object" ? (e as Record<string, unknown>) : {}
    return typeof o.old_string === "string" && typeof o.new_string === "string" ? [{ oldText: o.old_string, newText: o.new_string }] : []
  }
  if (tool === "Edit") return one(input)
  if (tool === "MultiEdit" && Array.isArray(input.edits)) return input.edits.flatMap(one).slice(0, 20)
  return []
}

export interface PatchLine extends MarkedLine {
  /** A hunk's heading (`@@ ... @@`) or a note such as "\ No newline at end of file", shown as it is. */
  head?: boolean
  /** The first character of an unchanged line (a space), or nothing for an empty one. */
  mark: string
}

/** A file's unified diff (git's), its headers left out, each line marked. */
export function patchLines(text: string): PatchLine[] {
  const raw = text.split("\n").filter((l) => !/^(diff --git|index |--- |\+\+\+ )/.test(l))
  const lines: PatchLine[] = raw.map((l) =>
    l.startsWith("+")
      ? { kind: "added", text: l.slice(1), mark: "+" }
      : l.startsWith("-")
        ? { kind: "removed", text: l.slice(1), mark: "-" }
        : l.startsWith(" ") || l === ""
          ? { kind: "same", text: l.slice(1), mark: l ? " " : "" }
          : { kind: "same", text: l, mark: "", head: true },
  )
  const marked = markDiff(lines)
  return lines.map((l, i) => ({ ...marked[i]!, mark: l.mark, ...(l.head ? { head: true } : {}) }))
}

/** Lines of a diff, with the words that changed and the lines that moved marked. */
export function markDiff(lines: Array<{ kind: LineKind; text: string }>): MarkedLine[] {
  const out: MarkedLine[] = lines.map((l) => ({ kind: l.kind, text: l.text }))
  if (out.length > MAX_LINES) return out
  const paired = new Set<number>()
  // Each stretch of changes between unchanged lines: pair its removed lines with its added ones, in order.
  for (let i = 0; i < out.length; ) {
    if (out[i]!.kind === "same") {
      i++
      continue
    }
    let end = i
    while (end < out.length && out[end]!.kind !== "same") end++
    const gone = [] as number[]
    const come = [] as number[]
    for (let k = i; k < end; k++) (out[k]!.kind === "removed" ? gone : come).push(k)
    let from = 0
    for (const g of gone) {
      for (let c = from; c < come.length; c++) {
        const a = out[g]!
        const b = out[come[c]!]!
        if (a.text.length > MAX_LINE || b.text.length > MAX_LINE || likeness(a.text, b.text) < 0.5) continue
        const p = wordParts(a.text, b.text)
        a.parts = p.removed
        b.parts = p.added
        paired.add(g).add(come[c]!)
        from = c + 1
        break
      }
    }
    i = end
  }
  // What is left over: a line that went from one place and came to another is a move.
  const arrivals = new Map<string, number[]>()
  out.forEach((l, k) => {
    const key = l.text.trim()
    if (l.kind !== "added" || paired.has(k) || key.length < MIN_MOVE) return
    arrivals.set(key, [...(arrivals.get(key) ?? []), k])
  })
  out.forEach((l, k) => {
    if (l.kind !== "removed" || paired.has(k)) return
    const there = arrivals.get(l.text.trim())
    const to = there?.shift()
    if (to === undefined) return
    l.moved = true
    out[to]!.moved = true
  })
  return out
}

/** An edit's old and new text as marked lines: E-013's diff, for the window and the phone alike. */
export function editLines(oldText: string, newText: string): MarkedLine[] {
  const plain = diffLines(oldText, newText).flatMap((p) =>
    p.value
      .replace(/\n$/, "")
      .split("\n")
      .map((text) => ({ kind: (p.added ? "added" : p.removed ? "removed" : "same") as LineKind, text })),
  )
  return markDiff(plain)
}
