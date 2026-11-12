import { useEffect, useState } from "react"
import { send } from "../store"

/**
 * D-072 and D-069: what has gone wrong in this project and overall (loops, tool errors, failing tests, undos,
 * contradicted claims, denials), by model too, and the project's files most worth attention.
 */
type Counts = Record<string, number>
interface Data {
  taxonomy: { total: Counts; byProject: Record<string, Counts>; byModel: Record<string, Counts> }
  hotspots: Array<{ file: string; churn: number; complexity: number; failures: number; score: number }>
}

const CLASSES = ["loop", "tool error", "failing test", "undo", "contradicted claim", "denial"]

function Row({ name, counts }: { name: string; counts: Counts }) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="py-1 pr-2 text-left font-normal">
        {name}
      </th>
      {CLASSES.map((c) => (
        <td key={c} className="mono py-1 pr-2 text-right">
          {counts[c] ?? 0}
        </td>
      ))}
    </tr>
  )
}

export function Failures({ sessionId, project, onClose }: { sessionId: string; project: string; onClose: () => void }) {
  const [data, setData] = useState<Data>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    void send({ type: "failures", sessionId }).then((r) => (r.ok ? setData(r.data as Data) : setError(r.error?.message ?? "It could not be read")))
  }, [sessionId])
  return (
    <section aria-label="Failures and hotspots" className="panel grid gap-3 p-4 text-[13px]">
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-[17px]">Failures and hotspots</h2>
        <span className="text-mut">From the audit log, the last three months.</span>
        <button type="button" className="btn ml-auto !min-h-7" onClick={onClose}>
          Close
        </button>
      </div>
      {error ? (
        <p role="alert" className="m-0 text-sev">
          {error}
        </p>
      ) : !data ? (
        <p className="m-0 text-mut">Reading…</p>
      ) : (
        <>
          <table className="w-full border-collapse" aria-label="Failures by kind">
            <thead>
              <tr className="text-mut">
                <th className="py-1 pr-2 text-left font-normal">Where</th>
                {CLASSES.map((c) => (
                  <th key={c} className="py-1 pr-2 text-right font-normal">
                    {c[0]!.toUpperCase() + c.slice(1)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.taxonomy.byProject[project] ? <Row name={`This project (${project})`} counts={data.taxonomy.byProject[project]!} /> : null}
              <Row name="All projects" counts={data.taxonomy.total} />
              {Object.entries(data.taxonomy.byModel).map(([m, c]) => (
                <Row key={m} name={`Model ${m}`} counts={c} />
              ))}
            </tbody>
          </table>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">Hotspots in this project</h3>
            {data.hotspots.length ? (
              <ol className="m-0 grid gap-1 pl-5" aria-label="Hotspots">
                {data.hotspots.map((h) => (
                  <li key={h.file}>
                    <span className="mono">{h.file}</span>{" "}
                    <span className="text-mut">
                      changed {h.churn} times, {h.complexity} decision points, {h.failures} failures
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="m-0 text-mut">No file stands out yet.</p>
            )}
          </div>
          <Lessons sessionId={sessionId} />
        </>
      )}
    </section>
  )
}

interface Lesson {
  key: string
  kind: "undo" | "deny"
  count: number
  line: string
  evidence: Array<{ seq: number; ts: string; event: string; detail: string }>
}

/**
 * D-073: three or more undos or refusals of one kind propose a line for the project's CLAUDE.md, with the records
 * behind it. Adding it writes the line only; the change then waits for your approval like any other.
 */
function Lessons({ sessionId }: { sessionId: string }) {
  const [list, setList] = useState<Lesson[]>()
  const [busy, setBusy] = useState<string>()
  const [note, setNote] = useState<string>()
  const load = () => void send({ type: "undo_lessons", sessionId }).then((r) => setList(r.ok ? (r.data as { lessons?: Lesson[] } | undefined)?.lessons ?? [] : []))
  useEffect(load, [sessionId])
  const apply = async (key: string) => {
    setBusy(key)
    const r = await send({ type: "undo_lesson_apply", sessionId, key })
    setBusy(undefined)
    if (!r.ok) return setNote(r.error?.message ?? "It could not be added")
    setNote("Added to CLAUDE.md. Read the change and approve it before the next turn.")
    window.dispatchEvent(new CustomEvent("codehouse-instructions-changed", { detail: sessionId }))
    load()
  }
  return (
    <div className="grid gap-1">
      <h3 className="m-0 text-[13.5px] font-semibold">Lessons from what you undid or refused</h3>
      {!list ? (
        <p className="m-0 text-mut">Reading…</p>
      ) : list.length ? (
        <ul className="m-0 grid gap-2 pl-5" aria-label="Lessons">
          {list.map((l) => (
            <li key={l.key} className="grid gap-0.5">
              <span className="mono [overflow-wrap:anywhere]">{l.line}</span>
              <details>
                <summary className="cursor-pointer text-mut">The {l.evidence.length} records behind it</summary>
                <ul className="m-0 pl-5">
                  {l.evidence.map((e) => (
                    <li key={e.seq} className="text-mut">
                      {new Date(e.ts).toLocaleString()}: <span className="mono">{e.detail}</span>
                    </li>
                  ))}
                </ul>
              </details>
              <span>
                <button type="button" className="btn !min-h-7" disabled={busy !== undefined} onClick={() => void apply(l.key)}>
                  {busy === l.key ? "Adding…" : "Add to CLAUDE.md"}
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-mut">Nothing undone or refused three times in the same way.</p>
      )}
      {note ? (
        <p role="status" className="m-0">
          {note}
        </p>
      ) : null}
    </div>
  )
}
