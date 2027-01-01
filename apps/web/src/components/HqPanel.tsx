/**
 * N35 (Everworld R-442, owner FI-128): "lets get HQ sorting out a single session on the codehouse view and under that
 * are multiple sessions that it needs including code house but they are viewable only in the Panel of that main session.
 * A similar view should be on CNW". Every session Everworld HQ manages, except its programme session, is listed here and
 * nowhere else: its workers, HQ's other sessions, and acquired businesses' sessions (today this Codehouse). Newest
 * activity first. Finished worker runs are archived (Earlier sessions), not listed.
 */
import { useState } from "react"
import { send, useStore, useHqSessions } from "../store"

/**
 * N35 (Everworld R-450, owner FI-127): people no longer type into a session Everworld HQ manages; Everworld directs it
 * through linked-session messages, which still arrive. On this computer's window the founder may unlock it for 15
 * minutes by typing UNLOCK (recorded, and it locks again by itself); never from CNW or the phone.
 */
export function HqLocked({ sessionId }: { sessionId: string }) {
  const [word, setWord] = useState("")
  const [error, setError] = useState<string>()
  const remote = import.meta.env.VITE_CODEHOUSE_REMOTE === "cnw"
  return (
    <div className="mx-auto my-2 w-full max-w-[var(--transcript-width,860px)] rounded-lg border p-3 text-[13px]" role="note">
      <p className="m-0">Everworld HQ manages this session, so it does not take typed prompts. Everworld directs it through its linked messages.</p>
      {remote ? null : (
        <form
          className="mt-2 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void send({ type: "hq_unlock", sessionId, confirm: "UNLOCK" }).then((r) => setError(r.ok ? undefined : (r.error?.message ?? "It could not be unlocked.")))
          }}
        >
          <label className="flex items-center gap-2">
            Type UNLOCK to type into it for 15 minutes
            <input className="field w-28" value={word} onChange={(e) => setWord(e.target.value)} aria-label="Type UNLOCK" />
          </label>
          <button type="submit" className="btn" disabled={word !== "UNLOCK"}>
            Unlock for 15 minutes
          </button>
          {error ? <span className="text-mut">{error}</span> : null}
        </form>
      )}
    </div>
  )
}

const KIND: Record<string, string> = { worker: "worker", hq: "HQ", acquired: "acquired" }
const STATE: Record<string, string> = { running: "Working", waiting: "Waiting on you", starting: "Starting", idle: "Idle", error: "Failed to start", ended: "Ended" }

const time = (iso: string | undefined) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "")
function ago(iso: string | undefined, now: number): string {
  if (!iso) return ""
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`
}

export function HqPanel({ onClose }: { onClose: () => void }) {
  const sessions = useHqSessions()
  const selectSession = useStore((s) => s.selectSession)
  const now = Date.now()
  const list = [...sessions].sort((a, b) => (b.activeAt ?? b.createdAt).localeCompare(a.activeAt ?? a.createdAt))
  return (
    <section className="hq-panel mx-auto my-2 w-full max-w-[var(--transcript-width,860px)] rounded-lg border p-3" aria-label="HQ-managed sessions">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="m-0 text-sm font-semibold">HQ-managed sessions ({list.length})</h2>
        <button type="button" className="btn" onClick={onClose}>
          Close
        </button>
      </div>
      {list.length === 0 ? (
        <p className="m-0 text-mut">None open. Finished worker runs are under Earlier sessions.</p>
      ) : (
        // R-496 (owner FI-149, "I want the codehouse app to show me what's going on in this session as a priority"):
        // the list scrolls within at most a third of the pane, and the heading with Close stays put above it, so the
        // session's own text always keeps its place. Without a limit, about a hundred open worker runs filled the pane.
        <ul className="m-0 grid max-h-[22vh] list-none gap-1 overflow-auto p-0" data-hq-list="">

          {list.map((s) => (
            <li key={s.id} className="flex items-center gap-3 text-[13px]">
              <span className="w-28 shrink-0">{s.error ? `${STATE.error}` : (STATE[s.state] ?? s.state)}</span>
              <span className="min-w-0 flex-1 truncate" title={s.cwd}>
                {s.title ?? s.project} <span className="text-mut">· {KIND[s.hq ?? ""] ?? ""}</span>
                {s.error ? <span className="text-mut"> · {s.error}</span> : null}
              </span>
              <span className="w-32 shrink-0 text-mut">started {time(s.createdAt)}</span>
              <span className="w-28 shrink-0 text-mut">{ago(s.activeAt ?? s.createdAt, now)}</span>
              <button type="button" className="btn" onClick={() => selectSession(s.id)}>
                Open
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
