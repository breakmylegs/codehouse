import { useEffect, useState } from "react"
import { send } from "../store"

interface MemoryView {
  claudeMd?: string
  auto: Array<{ name: string; text: string }>
}

/**
 * /memory: what this coding session is told to remember. The project's CLAUDE.md (add to it with # and a note in the
 * prompt box), and what Claude Code keeps in its own memory for this project and account. Read only, redacted.
 */
export function MemoryPanel({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [view, setView] = useState<MemoryView>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    void send({ type: "memory_read", sessionId }).then((r) => (r.ok ? setView(r.data as MemoryView) : setError(r.error?.message ?? "It could not be read.")))
  }, [sessionId])
  return (
    <section aria-label="Memory" className="panel grid gap-3 p-3 text-[14px]">
      <h3 className="m-0 text-[15px]">Memory</h3>
      {error ? (
        <p role="alert" className="m-0 text-sev">
          {error}
        </p>
      ) : !view ? (
        <p className="m-0 text-mut">Reading...</p>
      ) : (
        <>
          <div className="grid gap-1">
            <h4 className="m-0 text-[14px]">This project&apos;s CLAUDE.md</h4>
            <p className="m-0 text-[13px] text-mut">
              Every session here reads it. Type # and a note in the prompt box to add a line under Notes from you.
            </p>
            {view.claudeMd ? (
              <pre className="cmd max-h-[18em] overflow-auto text-[12.5px]" tabIndex={0} aria-label="CLAUDE.md">
                {view.claudeMd}
              </pre>
            ) : (
              <p className="m-0 text-mut">There is none yet. /init asks Claude to write one.</p>
            )}
          </div>
          <div className="grid gap-1">
            <h4 className="m-0 text-[14px]">What Claude remembers by itself</h4>
            {view.auto.length ? (
              view.auto.map((f) => (
                <details key={f.name}>
                  <summary className="mono cursor-pointer text-[13px]">{f.name}</summary>
                  <pre className="cmd max-h-[14em] overflow-auto text-[12.5px]" tabIndex={0}>
                    {f.text}
                  </pre>
                </details>
              ))
            ) : (
              <p className="m-0 text-mut">Nothing yet for this project on this account.</p>
            )}
          </div>
        </>
      )}
      <div>
        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </div>
    </section>
  )
}
