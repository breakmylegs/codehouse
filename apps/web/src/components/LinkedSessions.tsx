import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"
import { titleOf } from "../lib/sessionActions"
import { useSessionList } from "../store"

/**
 * Owner, 9 Dec (ADR 0088): a session's linked sessions, on its Details panel. You link two long-running sessions here,
 * each link with a line saying what it is for; each side addresses the other by its link name. The thread shows each
 * request with its reference and state. Requests ask you each time unless you let a link's through.
 */
// Owner, 26 Dec (R-222): queued (held by a busy session) is not received; "delivered" is what a Host before it says.
type RequestState = "sent" | "queued" | "received" | "delivered" | "in_progress" | "done" | "blocked" | "needs_info"
interface LinkView {
  id: string
  name: string
  other: { cwd: string; title: string }
  purpose: string
  autoRequests: boolean
  origin: string
  unread: number
  open: number
  side: "a" | "b"
  thread: {
    messages: Array<{ seq: number; from: "a" | "b"; kind: "request" | "report"; ref: string; status?: string; text: string; at: string }>
    requests: Array<{ ref: string; from: "a" | "b"; text: string; state: RequestState; summary?: string; at: string }>
  }
}
export const STATE_WORD: Record<RequestState, string> = {
  sent: "Sent, not yet received",
  queued: "Queued, not yet received",
  received: "Received",
  delivered: "Delivered",
  in_progress: "In progress",
  done: "Done",
  blocked: "Blocked",
  needs_info: "Needs information",
}

export function LinkedSessions({ session }: { session: SessionInfo }) {
  const [links, setLinks] = useState<LinkView[]>()
  const [self, setSelf] = useState(false)
  const [adding, setAdding] = useState(false)
  const [to, setTo] = useState("")
  const [purpose, setPurpose] = useState("")
  const [openThread, setOpenThread] = useState<string>()
  const others = useSessionList().filter((s) => s.id !== session.id && s.kind !== "chat" && s.state !== "ended")

  const load = useCallback(async () => {
    const r = await api<{ links: LinkView[]; selfLinking: boolean }>("GET", `/api/links?session=${encodeURIComponent(session.id)}`)
    if (r.ok && r.data) {
      setLinks(r.data.links)
      setSelf(r.data.selfLinking)
    }
  }, [session.id])
  useEffect(() => {
    void load()
    const t = setInterval(() => void load(), 5000)
    return () => clearInterval(t)
  }, [load])

  async function add() {
    const r = await api("POST", "/api/links", { from: session.id, to, purpose })
    if (!r.ok) return void toast.error(r.error ?? "The sessions were not linked")
    setAdding(false)
    setTo("")
    setPurpose("")
    void load()
  }
  async function unlink(id: string) {
    const r = await api("DELETE", `/api/links/${encodeURIComponent(id)}?session=${encodeURIComponent(session.id)}`)
    if (!r.ok) return void toast.error(r.error ?? "The link was not removed")
    void load()
  }
  async function setAuto(id: string, on: boolean) {
    const r = await api("PUT", `/api/links/${encodeURIComponent(id)}`, { autoRequests: on })
    if (!r.ok) return void toast.error(r.error ?? "Not changed")
    void load()
  }
  async function setSelfLinking(on: boolean) {
    const r = await api("PUT", "/api/links/self", { session: session.id, on })
    if (!r.ok) return void toast.error(r.error ?? "Not changed")
    setSelf(on)
  }
  async function view(id: string) {
    setOpenThread((cur) => (cur === id ? undefined : id))
    await api("POST", `/api/links/${encodeURIComponent(id)}/seen`, {})
    void load()
  }

  return (
    <section aria-label="Linked sessions" className="grid gap-2">
      <h3 className="m-0 text-[13px] font-semibold">Linked sessions</h3>
      {links === undefined ? null : links.length === 0 ? (
        <p className="m-0 text-[13px] text-mut">
          Not linked to any session. Link one so they can send each other requests (which ask you) and reports.
        </p>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {links.map((l) => (
            <li key={l.id} className="grid gap-1 rounded border border-line p-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-[13.5px]">{l.name}</strong>
                {l.unread ? (
                  <span className="text-[12.5px] text-mut">
                    {l.unread} new message{l.unread === 1 ? "" : "s"} in the thread
                  </span>
                ) : null}
                <span className="text-[12.5px] text-mut">{l.open ? `${l.open} open request${l.open === 1 ? "" : "s"}` : "no open requests"}</span>
              </div>
              <span className="text-[12.5px] text-mut">{l.purpose || "No purpose given."}</span>
              <span className="flex flex-wrap gap-2">
                <button type="button" className="btn !min-h-7 !text-[12.5px]" aria-expanded={openThread === l.id} onClick={() => void view(l.id)}>
                  Thread
                </button>
                <label className="flex items-center gap-1 text-[12.5px]">
                  <input type="checkbox" checked={l.autoRequests} onChange={(e) => void setAuto(l.id, e.target.checked)} />
                  Let requests through without asking
                </label>
                <button type="button" className="btn !min-h-7 !text-[12.5px]" onClick={() => void unlink(l.id)}>
                  Unlink
                </button>
              </span>
              {openThread === l.id ? (
                l.thread.requests.length === 0 ? (
                  <p className="m-0 text-[12.5px] text-mut">Nothing sent on this link yet.</p>
                ) : (
                  <ol className="m-0 grid list-none gap-1 p-0" aria-label={`Thread with ${l.name}`}>
                    {l.thread.requests.map((r) => (
                      <li key={r.ref} className="grid gap-0.5 text-[12.5px]">
                        <span>
                          <strong>{r.ref}</strong> {r.from === l.side ? "you asked" : `${l.name} asked`}:{" "}
                          <span className="linked-state" data-state={r.state}>
                            {STATE_WORD[r.state]}
                          </span>
                        </span>
                        <span className="text-mut">{r.text.slice(0, 300)}</span>
                        {r.summary ? <span>Latest report: {r.summary.slice(0, 300)}</span> : null}
                      </li>
                    ))}
                  </ol>
                )
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <div className="grid gap-1.5">
          <label className="grid gap-0.5 text-[12.5px]">
            Session to link
            <select className="field" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Choose a session</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {titleOf(o)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-0.5 text-[12.5px]">
            What the link is for (one line)
            <input className="field" maxLength={200} value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          </label>
          <span className="flex gap-2">
            <button type="button" className="btn btn-primary !min-h-7" disabled={!to} onClick={() => void add()}>
              Link
            </button>
            <button type="button" className="btn !min-h-7" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </span>
        </div>
      ) : (
        <button type="button" className="btn !min-h-7 justify-self-start !text-[12.5px]" disabled={others.length === 0} onClick={() => setAdding(true)}>
          Link a session
        </button>
      )}
      <label className="flex items-center gap-1 text-[12.5px]">
        <input type="checkbox" checked={self} onChange={(e) => void setSelfLinking(e.target.checked)} />
        This session may link itself without asking first
      </label>
      <button
        type="button"
        className="btn !min-h-7 justify-self-start !text-[12.5px]"
        onClick={() => void api("POST", "/api/links/declined/clear", {}).then(() => toast.success("Declined links may be suggested again"))}
      >
        Let declined links be suggested again
      </button>
    </section>
  )
}
