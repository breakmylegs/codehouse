import { editLines, editPairs, type MarkedLine } from "@gatehouse/shared/highlight"
import { useMemo } from "react"

/**
 * E-015 (enhancements rank 15, 2 Dec; ADR 0051): an Edit, MultiEdit or Write request drawn as the change it makes, the
 * way the computer draws it (E-013): lines out and in with - and +, the words that changed marked and a moved line
 * labelled. Read only (invariant 11), from the end to end encrypted detail only (invariant 9): nothing here is sent.
 */
export interface EditPair {
  oldText: string
  newText: string
}

/** What a request changes, or nothing when it is not an edit. A Write is all new lines. */
export function changesOf(tool: string, input: Record<string, unknown>): EditPair[] | undefined {
  if (tool === "Write") return typeof input.content === "string" ? [{ oldText: "", newText: input.content }] : undefined
  const pairs = editPairs(tool, input)
  return pairs.length ? pairs : undefined
}

/** Past this many lines, an edit is cut short on the phone, with the rest to read on the computer. */
const MAX_LINES = 300

function Lines({ lines, label }: { lines: MarkedLine[]; label: string }) {
  const shown = lines.slice(0, MAX_LINES)
  return (
    <div className="cmd change" role="group" aria-label={label}>
      {shown.map((l, i) => (
        <div key={i} data-kind={l.kind}>
          <span aria-hidden="true">{l.kind === "added" ? "+ " : l.kind === "removed" ? "- " : "  "}</span>
          <span className="sr-only">{l.kind === "added" ? "Added: " : l.kind === "removed" ? "Removed: " : "Unchanged: "}</span>
          {l.moved ? (
            <span className="diff-moved">
              <span aria-hidden="true">moved</span>
              <span className="sr-only">{l.kind === "removed" ? "Moved from here: " : "Moved here: "}</span>
            </span>
          ) : null}
          {l.parts
            ? l.parts.map((p, k) =>
                p.changed ? (
                  <mark key={k} className="diff-word" data-kind={l.kind}>
                    {p.text}
                  </mark>
                ) : (
                  <span key={k}>{p.text}</span>
                ),
              )
            : l.text || " "}
        </div>
      ))}
      {lines.length > shown.length ? (
        <p className="m-0 px-3 pt-1 font-sans text-[15px] text-mut">
          {(lines.length - shown.length).toLocaleString("en-GB")} more lines: read them on your computer.
        </p>
      ) : null}
    </div>
  )
}

export function Change({ path, pairs }: { path: string | undefined; pairs: EditPair[] }) {
  const all = useMemo(() => pairs.map((p) => editLines(p.oldText, p.newText)), [pairs])
  return (
    <div className="grid gap-2">
      {path ? <p className="m-0 mono text-[15px] [overflow-wrap:anywhere]">{path}</p> : null}
      {all.map((lines, i) => (
        <Lines key={i} lines={lines} label={all.length > 1 ? `The change, edit ${i + 1} of ${all.length}` : "The change"} />
      ))}
    </div>
  )
}
