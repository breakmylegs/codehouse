import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import { useEffect, useState } from "react"
import { STATUS_FIELDS, statusParts, type StatusField } from "../lib/statusLine"
import { useNow } from "../lib/useNow"
import { send, useStore } from "../store"

/** The line of what you chose to see under the session bar. Nothing is drawn until you choose something. */
export function StatusLine({ session }: { session: SessionInfo }) {
  const fields = useStore((s) => s.statusFields)
  const usage = useStore((s) => s.usage?.bySession?.[session.id])
  const now = useNow(30_000)
  const branch = useBranch(session, fields.includes("branch"))
  if (!fields.length) return null
  const parts = statusParts(
    fields,
    {
      cwd: session.cwd,
      ...(branch ? { branch } : {}),
      ...(session.contextPct !== undefined ? { contextPct: session.contextPct } : {}),
      ...(usage ? { costUsd: usage.costUsd, turns: usage.turns } : {}),
      createdAt: session.createdAt,
    },
    now,
  )
  if (!parts.length) return null
  return (
    <p className="composer-summary m-0 px-1 tabular-nums" aria-label="Status line">
      {parts.join("  |  ")}
    </p>
  )
}

/** The session's branch: its worktree's, or the repository's as the details panel reads it, again after each turn. */
function useBranch(session: SessionInfo, wanted: boolean): string | undefined {
  const [branch, setBranch] = useState<string>()
  const idle = session.state === "idle"
  const own = session.worktree?.branch
  useEffect(() => {
    if (!wanted || own || !idle) return
    let gone = false
    void send({ type: "session_details", sessionId: session.id }).then((r) => {
      const b = (r.data as { repo?: { branch?: string } } | undefined)?.repo?.branch
      if (!gone && r.ok) setBranch(b)
    })
    return () => {
      gone = true
    }
  }, [wanted, own, idle, session.id])
  return own ?? branch
}

/** /statusline: choose what the line shows, in every pane at once. */
export function StatusLinePanel({ onClose }: { onClose: () => void }) {
  const fields = useStore((s) => s.statusFields)
  const setFields = useStore((s) => s.setStatusFields)
  const toggle = (id: StatusField, on: boolean) =>
    setFields(STATUS_FIELDS.map((f) => f.id).filter((f) => (f === id ? on : fields.includes(f))))
  return (
    <section aria-label="Status line" className="panel grid gap-2 p-3 text-[14px]">
      <h3 className="m-0 text-[15px]">Status line</h3>
      <p className="m-0 text-[13px] text-mut">
        A line under the session bar, in every session. Choose nothing to have no line.
      </p>
      <fieldset className="m-0 grid gap-1 border-0 p-0">
        <legend className="sr-only">What it shows</legend>
        {STATUS_FIELDS.map((f) => (
          <label key={f.id} className="flex items-center gap-2">
            <input type="checkbox" checked={fields.includes(f.id)} onChange={(e) => toggle(f.id, e.target.checked)} />
            {f.label}
          </label>
        ))}
      </fieldset>
      <div>
        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </div>
    </section>
  )
}
