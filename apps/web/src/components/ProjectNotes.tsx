import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"

/** What the Host keeps (apps/host/src/scratchpad.ts). */
interface Note {
  id: string
  at: string
  by: string
  text: string
  taint: "none" | "untrusted" | "injection"
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

/**
 * E-034: the notes the sessions working in this project, and you, have left for each other. A note written by a session
 * that had read untrusted content is marked so; a session that reads it is treated as having read that content.
 */
export function ProjectNotes({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [project, setProject] = useState("")
  const [notes, setNotes] = useState<Note[]>()
  const [text, setText] = useState("")
  const [error, setError] = useState<string>()
  const load = useCallback(async () => {
    const r = await api<{ project: string; notes: Note[] }>("GET", `/api/scratchpad?session=${encodeURIComponent(sessionId)}`)
    if (r.ok && r.data) {
      setProject(r.data.project)
      setNotes(r.data.notes)
      setError(undefined)
    } else setError(r.error ?? "The notes could not be read.")
  }, [sessionId])
  useEffect(() => {
    void load()
  }, [load])
  async function add() {
    const r = await api("POST", "/api/scratchpad", { session: sessionId, text })
    if (!r.ok) return void toast.error(r.error ?? "It was not added.", { id: "notes" })
    setText("")
    void load()
  }
  async function remove(id: string) {
    const r = await api("POST", "/api/scratchpad/remove", { session: sessionId, id })
    if (!r.ok) return void toast.error(r.error ?? "It was not removed.", { id: "notes" })
    void load()
  }
  return (
    <section aria-label="Project notes" className="panel grid gap-2 p-3 text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[15px]">Project notes{project ? `: ${project}` : ""}</h2>
        <button type="button" className="btn !min-h-7" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="m-0 text-mut">Shared by every session working in this project, and kept on this computer.</p>
      {error ? <p className="m-0 text-sev">{error}</p> : null}
      {notes && !notes.length ? <p className="m-0 text-mut">No notes yet.</p> : null}
      {notes?.length ? (
        <ul className="m-0 grid list-none gap-1 p-0">
          {[...notes].reverse().map((n) => (
            <li key={n.id} className="grid gap-0.5 border-b border-line pb-1">
              <span className="text-mut">
                {when(n.at)}, {n.by === "you" ? "you" : `session ${n.by.slice(0, 8)}`}
                {n.taint !== "none" ? <strong className="text-sev">, written after reading untrusted content</strong> : null}
              </span>
              <span className="whitespace-pre-wrap">{n.text}</span>
              <span>
                <button type="button" className="btn !min-h-7 !text-[12.5px]" onClick={() => void remove(n.id)} aria-label={`Remove the note from ${when(n.at)}`}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <label className="grid gap-1">
        <span>Add a note for the sessions</span>
        <textarea className="field" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <span>
        <button type="button" className="btn btn-primary !min-h-7" disabled={!text.trim()} onClick={() => void add()}>
          Add the note
        </button>
      </span>
    </section>
  )
}
