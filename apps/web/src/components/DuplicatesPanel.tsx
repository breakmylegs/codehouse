import { useMemo } from "react"
import { toast } from "sonner"
import { duplicates } from "../lib/duplicates"
import { emptyTranscript } from "../lib/transcript"
import { useStore } from "../store"

const KIND: Record<string, string> = { read: "read again unchanged", search: "searched again", tests: "tests run again with nothing changed" }

/**
 * E-030: work this session did twice for nothing, roughly what it cost, and a CLAUDE.md line for each kind that would
 * save it in every session. Copy puts the lines on the clipboard; nothing is written to the project by itself.
 */
export function DuplicatesPanel({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const items = useStore((s) => s.transcripts[sessionId] ?? emptyTranscript()).items
  const d = useMemo(() => duplicates(items), [items])
  return (
    <section aria-label="Duplicate work" className="panel grid gap-2 p-3 text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[15px]">Duplicate work</h2>
        <button type="button" className="btn !min-h-7" onClick={onClose}>
          Close
        </button>
      </div>
      {!d.repeats.length ? (
        <p className="m-0 text-mut">Nothing in this conversation was done twice for nothing.</p>
      ) : (
        <>
          <p className="m-0">
            About {d.tokens.toLocaleString("en-GB")} tokens went on work done again with nothing changed in between.
          </p>
          <ul className="m-0 grid gap-1 pl-4">
            {d.repeats.slice(0, 12).map((r) => (
              <li key={`${r.kind}:${r.what}`}>
                <span className="mono">{r.what}</span>: {KIND[r.kind]} {r.times === 1 ? "once" : `${r.times} times`}, about{" "}
                {r.tokens.toLocaleString("en-GB")} tokens
              </li>
            ))}
          </ul>
          <h3 className="m-0 text-[13px] font-semibold">For the project's CLAUDE.md</h3>
          <pre className="cmd m-0 text-[12.5px]">{d.suggestions.map((s) => `- ${s}`).join("\n")}</pre>
          <span>
            <button
              type="button"
              className="btn !min-h-7"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(d.suggestions.map((s) => `- ${s}`).join("\n"))
                  .then(() => toast("Copied. Paste them into CLAUDE.md if you want them.", { id: "dupes" }))
                  .catch(() => toast.error("They could not be copied.", { id: "dupes" }))
              }
            >
              Copy the lines
            </button>
          </span>
        </>
      )}
    </section>
  )
}
