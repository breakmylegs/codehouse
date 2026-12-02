import { useMemo } from "react"
import { emptyTranscript } from "../lib/transcript"
import { took, waterfall, type PartKind } from "../lib/waterfall"
import { useStore } from "../store"

const WORD: Record<PartKind, string> = { model: "Claude", tool: "Tools", you: "Waiting for you" }
const time = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })

/**
 * E-028: where each recent turn's time went, a bar per turn (the model, each tool, waiting for you) and its slowest
 * steps named in words, so the bar is never the only way to read it.
 */
export function TurnTimings({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const items = useStore((s) => s.transcripts[sessionId] ?? emptyTranscript()).items
  const decisions = useStore((s) => s.decisions)
  const turns = useMemo(() => waterfall(items, decisions).slice(-10).reverse(), [items, decisions])
  return (
    <section aria-label="Turn timings" className="panel grid gap-2 p-3 text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[15px]">Turn timings</h2>
        <button type="button" className="btn !min-h-7" onClick={onClose}>
          Close
        </button>
      </div>
      {!turns.length ? (
        <p className="m-0 text-mut">No turn has finished since this window opened. Times are kept only for turns seen as they happen.</p>
      ) : (
        <>
          <p className="m-0 flex flex-wrap gap-3 text-mut" aria-hidden="true">
            {(["model", "tool", "you"] as const).map((k) => (
              <span key={k} className="flex items-center gap-1">
                <span className="turn-key" data-kind={k} /> {WORD[k]}
              </span>
            ))}
          </p>
          <ol className="m-0 grid list-none gap-2 p-0">
            {turns.map((t) => (
              <li key={t.start} className="grid gap-1">
                <span>
                  <span className="mono">{time(t.start)}</span>, {took(t.ms)}. Slowest:{" "}
                  {t.slowest.filter((p) => p.ms > 0).map((p) => `${p.label} ${took(p.ms)}`).join(", ") || "nothing measurable"}.
                </span>
                <span className="turn-bar" aria-hidden="true">
                  {t.parts
                    .filter((p) => p.ms > 0)
                    .map((p, i) => (
                      <span key={i} data-kind={p.kind} style={{ flexGrow: p.ms }} title={`${p.label}: ${took(p.ms)}`} />
                    ))}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
