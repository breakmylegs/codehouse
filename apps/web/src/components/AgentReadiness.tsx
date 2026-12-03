import { useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"
import { useSessionList } from "../store"

/** E-042: the score and its checks, as the Host gives them (apps/host/src/agent-readiness.ts). */
interface Readiness {
  project: string
  score: number
  checks: Array<{ id: string; label: string; weight: number; ok: boolean; detail: string }>
}

/**
 * E-042: how ready a session's project is for agents to work in, out of 100, with what to do about each gap, the
 * biggest first. Read only: it changes nothing.
 */
export function AgentReadiness() {
  const sessions = useSessionList().filter((s) => s.state !== "ended")
  const [chosen, setChosen] = useState<string>()
  const id = chosen ?? sessions[0]?.id
  const [r, setR] = useState<Readiness>()
  const [busy, setBusy] = useState(false)
  useEffect(() => setR(undefined), [id])
  if (!sessions.length) return null
  const look = async () => {
    if (!id) return
    setBusy(true)
    const got = await api<Readiness>("GET", `/api/insights/readiness?session=${encodeURIComponent(id)}`)
    setBusy(false)
    if (got.ok && got.data) setR(got.data)
    else toast.error(got.error ?? "The score could not be worked out.", { id: "readiness" })
  }
  const gaps = r ? r.checks.filter((c) => !c.ok).sort((a, b) => b.weight - a.weight) : []
  return (
    <section aria-label="Ready for agents" className="grid gap-2">
      <h2 className="m-0 text-[18px]">Ready for agents</h2>
      <p className="m-0 max-w-[720px] text-[13px] text-mut">
        A project set up for agents needs fewer approvals and gets better work: instructions, tests, lint and type checks a session can run, locked tests,
        its architecture written down, and an autonomy cap.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">
          <span className="text-[13px] text-mut">Session</span>
          <select className="field" value={id} onChange={(e) => setChosen(e.target.value)}>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title || s.project}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" disabled={busy} onClick={() => void look()}>
          {busy ? "Checking..." : "Check the project"}
        </button>
      </div>
      {r ? (
        <>
          <p className="m-0" role="status">
            <strong className="text-[20px]">{r.score}</strong> out of 100 for {r.project}
            {gaps.length ? `. ${gaps.length === 1 ? "1 thing" : `${gaps.length} things`} to do, the biggest first:` : ". Nothing to do."}
          </p>
          <ul className="m-0 grid list-none gap-1 p-0 text-[13px]">
            {[...gaps, ...r.checks.filter((c) => c.ok)].map((c) => (
              <li key={c.id} className="flex gap-2">
                <span aria-hidden="true" className={c.ok ? "text-ok" : "text-warn"}>
                  {c.ok ? "✓" : "○"}
                </span>
                <span>
                  <span className="font-semibold">
                    {c.label} ({c.ok ? `${c.weight} of ${c.weight}` : `0 of ${c.weight}`})
                  </span>
                  <span className="sr-only">{c.ok ? ", done" : ", to do"}</span>: {c.detail}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  )
}
