import { useState } from "react"
import { toast } from "sonner"
import { useSuggestions, type Suggestion } from "../lib/suggestions"
import { send, useStore } from "../store"

const EMPTY: Suggestion[] = []

/**
 * E-031: side tasks this session suggested, as cards above the prompt box. Start makes a new coding session in the
 * same folder, in Manual mode, that begins with the suggested prompt; Drop forgets it. Only your click starts anything.
 */
export function SuggestedTasks({ sessionId }: { sessionId: string }) {
  const list = useSuggestions((s) => s.bySession[sessionId] ?? EMPTY)
  const cwd = useStore((s) => s.sessions[sessionId]?.cwd)
  const [busy, setBusy] = useState<string>()
  if (!list.length || !cwd) return null
  async function start(s: Suggestion) {
    if (!cwd) return
    setBusy(s.id)
    // A session takes a while to start, as New session and the quick prompt allow for.
    const r = await send({ type: "create_session", cwd, mode: "default" }, 60_000)
    const id = (r.data as { sessionId?: string } | undefined)?.sessionId
    if (!r.ok || !id) {
      setBusy(undefined)
      toast.error(r.error?.message ?? "The session could not be started.", { id: "suggested" })
      return
    }
    const p = await send({ type: "prompt", sessionId: id, text: s.prompt })
    setBusy(undefined)
    if (!p.ok) return void toast.error(p.error?.message ?? "The session started, but the prompt was not sent.", { id: "suggested" })
    useSuggestions.getState().drop(sessionId, s.id)
    useStore.getState().selectSession(id)
    toast(`Started: ${s.title}`, { id: "suggested" })
  }
  return (
    <section aria-label="Suggested tasks" className="panel grid gap-1 p-2 text-[13px]">
      <p className="m-0 text-mut">
        {list.length === 1 ? "Claude suggested a task for later." : `Claude suggested ${list.length} tasks for later.`} Each starts as a session of
        its own only if you start it.
      </p>
      <ul className="m-0 grid list-none gap-1 p-0">
        {list.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1">
              <strong>{s.title}</strong>
              {s.why ? <span className="text-mut">: {s.why}</span> : null}
            </span>
            <button type="button" className="btn !min-h-7 !text-[12.5px]" disabled={busy !== undefined} onClick={() => void start(s)} aria-label={`Start: ${s.title}`}>
              {busy === s.id ? "Starting..." : "Start"}
            </button>
            <button type="button" className="btn !min-h-7 !text-[12.5px]" onClick={() => useSuggestions.getState().drop(sessionId, s.id)} aria-label={`Drop: ${s.title}`}>
              Drop
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
