import clsx from "clsx"
import { useMemo, useState } from "react"
import { editLines } from "../lib/wordDiff"
import { DiffLineText } from "./DiffLineText"
import { MoreLines, shownLines } from "./MoreLines"

/**
 * An edit's text before and after, as lines with +/- markers as well as colour, so it reads in any theme and without
 * colour. E-013: the words that changed inside a line are marked, and a line that moved is labelled as moved.
 */
export function EditDiff({ oldText, newText, label = "Changes" }: { oldText: string; newText: string; label?: string }) {
  const [all, setAll] = useState(false)
  const lines = useMemo(() => editLines(oldText, newText).map((l, k) => ({ ...l, key: k })), [oldText, newText])
  return (
    <pre className="cmd max-h-96 overflow-auto !p-0" aria-label={label} tabIndex={0}>
      {shownLines(lines, all).map((l) => (
        <div
          key={l.key}
          data-kind={l.kind}
          className={clsx(
            "px-3",
            l.kind === "added" && "bg-hi",
            l.kind === "added" && !l.parts && !l.moved && "font-semibold",
            l.kind === "removed" && "text-sev",
            l.kind === "removed" && !l.parts && !l.moved && "line-through decoration-1",
          )}
        >
          <span aria-hidden="true" className="mr-2 inline-block w-3 select-none">
            {l.kind === "added" ? "+" : l.kind === "removed" ? "-" : " "}
          </span>
          <span className="sr-only">{l.kind === "added" ? "Added: " : l.kind === "removed" ? "Removed: " : "Unchanged: "}</span>
          <DiffLineText line={l} />
        </div>
      ))}
      <MoreLines total={lines.length} all={all} onShow={() => setAll(true)} />
    </pre>
  )
}
