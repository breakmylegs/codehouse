import type { MarkedLine } from "../lib/wordDiff"

/**
 * E-013: one line of a diff, its changed words marked and a moved line labelled. The marks are a border as well as a
 * colour, and a screen reader hears "moved", so neither depends on colour alone.
 */
export function DiffLineText({ line }: { line: MarkedLine }) {
  return (
    <>
      {line.moved ? (
        <span className="diff-moved" title={line.kind === "removed" ? "Moved from here to elsewhere in the change" : "Moved here from elsewhere in the change"}>
          <span aria-hidden="true">moved</span>
          <span className="sr-only">{line.kind === "removed" ? "Moved from here: " : "Moved here: "}</span>
        </span>
      ) : null}
      {line.parts
        ? line.parts.map((p, i) =>
            p.changed ? (
              <mark key={i} className="diff-word" data-kind={line.kind}>
                {p.text}
              </mark>
            ) : (
              <span key={i}>{p.text}</span>
            ),
          )
        : line.text}
    </>
  )
}
