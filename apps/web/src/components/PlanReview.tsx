import { useEffect, useMemo, useState, type RefObject } from "react"
import { lineDiff, planFeedback, seePlan, type NoteKind, type PlanNote } from "../lib/planReview"

/**
 * E-005 (ADR 0039): under a plan card, what changed since the session's last plan, and notes on parts of this one.
 * Select text in the plan, choose Comment, Remove or Replace, add an overall note if you like, and Keep planning sends
 * them to Claude as one message (a deny with a message). Approving is unchanged. Desktop only.
 */
export function PlanReview({
  plan,
  sessionId,
  requestId,
  planRef,
  disabled,
  onKeepPlanning,
}: {
  plan: string
  sessionId: string
  requestId: string
  /** The element the plan is shown in, so only a selection inside it can be noted. */
  planRef: RefObject<HTMLElement | null>
  disabled: boolean
  onKeepPlanning: (message: string) => Promise<boolean>
}) {
  const [before, setBefore] = useState<string>()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState("")
  const [notes, setNotes] = useState<PlanNote[]>([])
  const [overall, setOverall] = useState("")

  useEffect(() => {
    setBefore(seePlan(sessionId, requestId, plan))
    setNotes([])
    setOverall("")
    setOpen(false)
  }, [sessionId, requestId, plan])

  // Only a selection inside the plan counts, kept as it was when made (pressing a button can clear it).
  useEffect(() => {
    if (!open) return
    const onChange = () => {
      const s = document.getSelection()
      const el = planRef.current
      const text = s?.toString() ?? ""
      if (el && s && s.rangeCount && text.trim() && el.contains(s.anchorNode) && el.contains(s.focusNode)) setSelected(text)
    }
    document.addEventListener("selectionchange", onChange)
    return () => document.removeEventListener("selectionchange", onChange)
  }, [open, planRef])

  const diff = useMemo(() => (before === undefined ? undefined : lineDiff(before, plan)), [before, plan])
  const changes = diff ? diff.filter((d) => d.kind !== "same").length : 0
  const message = planFeedback(notes, overall)

  const add = (kind: NoteKind) => {
    if (!selected.trim()) return
    setNotes((n) => [...n, { kind, quote: selected, text: "" }])
    setSelected("")
    document.getSelection()?.removeAllRanges()
  }
  const change = (i: number, text: string) => setNotes((n) => n.map((x, j) => (j === i ? { ...x, text } : x)))

  return (
    <div className="grid gap-3">
      {diff ? (
        <details className="panel p-3">
          <summary className="cursor-pointer">
            What changed since the last plan ({changes === 1 ? "1 line" : `${changes} lines`})
          </summary>
          <pre className="cmd mt-2 max-h-80 overflow-auto" tabIndex={0} aria-label="Changes since the last plan">
            {diff.map((d, i) => (
              <span key={i} className={d.kind === "added" ? "block text-ok" : d.kind === "removed" ? "block text-sev" : "block text-mut"}>
                {d.kind === "added" ? "+ " : d.kind === "removed" ? "- " : "  "}
                {d.text}
              </span>
            ))}
          </pre>
        </details>
      ) : null}

      {!open ? (
        <div>
          <button type="button" className="btn" disabled={disabled} onClick={() => setOpen(true)}>
            Add notes to the plan
          </button>
        </div>
      ) : (
        <div
          className="panel grid gap-3 p-3"
          aria-label="Notes on the plan"
          // The card's keys (Escape denies, Ctrl+Enter approves, letters open panels) never fire from here: writing a
          // note must not decide the plan. Escape only closes the notes, which are kept.
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === "Escape") setOpen(false)
          }}
        >
          <p className="m-0 text-sm text-mut">
            Select part of the plan above, then choose what to say about it. Keep planning sends your notes to Claude and
            asks for a revised plan.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn" disabled={!selected.trim()} onClick={() => add("comment")}>
              Comment
            </button>
            <button type="button" className="btn" disabled={!selected.trim()} onClick={() => add("remove")}>
              Remove
            </button>
            <button type="button" className="btn" disabled={!selected.trim()} onClick={() => add("replace")}>
              Replace
            </button>
            <span className="text-sm text-mut">{selected.trim() ? `Selected: ${selected.replace(/\s+/g, " ").trim().slice(0, 80)}` : "Nothing selected in the plan"}</span>
          </div>
          {notes.length ? (
            <ol className="m-0 grid gap-2 pl-5">
              {notes.map((n, i) => (
                <li key={i} className="grid gap-1">
                  <span className="text-sm">
                    <strong>{n.kind === "comment" ? "Comment on" : n.kind === "remove" ? "Remove" : "Replace"}</strong>{" "}
                    <span className="mono text-mut">{n.quote.replace(/\s+/g, " ").trim().slice(0, 160)}</span>
                  </span>
                  {n.kind !== "remove" ? (
                    <input
                      className="field"
                      aria-label={n.kind === "comment" ? `Your comment, note ${i + 1}` : `What to put in its place, note ${i + 1}`}
                      placeholder={n.kind === "comment" ? "Your comment" : "What to put in its place"}
                      value={n.text}
                      onChange={(e) => change(i, e.target.value)}
                    />
                  ) : null}
                  <div>
                    <button type="button" className="btn text-sm" onClick={() => setNotes((x) => x.filter((_, j) => j !== i))}>
                      Take this note out
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
          <label className="grid gap-1 text-sm">
            Overall note
            <textarea className="field" rows={3} value={overall} onChange={(e) => setOverall(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={disabled || !message} onClick={() => void onKeepPlanning(message)}>
              Keep planning
            </button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Close notes
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
