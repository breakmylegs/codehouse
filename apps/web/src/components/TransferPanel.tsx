import { useCallback, useEffect, useState } from "react"
import { api } from "../lib/api"

/**
 * ADR 0090 (owner, 15 Dec): Bring in from another computer, without toggles. Choose a computer paired with the same
 * Neighbourhood Watch and what to bring; it serves by itself, secrets after one Allow there. What could add what Claude
 * can do here (MCP servers, skills, settings that loosen, rules that allow more) waits below for you to accept.
 */
type Peer = { id: string; label: string; online: boolean; hasKey: boolean; inStep?: string[] }
type Item = { kind: string; what: string; files: string[] }
type Proposal = { id: string; from: string; at: string; items: Item[] }
type Transfer = { id: string; direction: "in" | "out"; other: string; kinds: string[]; secrets: boolean; check: string; state: string; at: string }
type InStepPeer = { lastAt?: string; lastError?: string; sent?: number }
type State = { peers: Peer[]; peersError?: string; transfers: Transfer[]; proposals: Proposal[]; kinds: string[]; inStep?: Record<string, InStepPeer> }

export const KIND_WORDS: Record<string, string> = {
  settings: "Settings, connector settings included",
  rules: "Your rules and remembered rules",
  prompts: "Prompt library",
  projects: "Projects",
  memory: "Memory",
  skills: "Skills",
  mcp: "MCP servers",
  sessions: "Sessions, with their conversations and briefs",
}

export function TransferPanel() {
  const [s, setS] = useState<State>()
  const [from, setFrom] = useState("")
  const [kinds, setKinds] = useState<string[]>([])
  const [secrets, setSecrets] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [asked, setAsked] = useState<{ check: string }>()

  const load = useCallback(async () => {
    const r = await api<State>("GET", "/api/transfer")
    if (r.ok && r.data) {
      setS(r.data)
      setKinds((k) => (k.length ? k : r.data!.kinds))
    } else setError(r.error)
  }, [])
  useEffect(() => {
    void load()
    const t = setInterval(() => void load(), 5000)
    return () => clearInterval(t)
  }, [load])

  async function keepInStep(on: boolean) {
    setError(undefined)
    const r = await api("PUT", "/api/transfer/in-step", { peer: from, kinds, on })
    if (!r.ok) return setError(r.error ?? "It could not be changed.")
    void load()
  }

  async function bringIn() {
    setBusy(true)
    setError(undefined)
    const r = await api<{ id: string; check: string }>("POST", "/api/transfer/request", { from, kinds, secrets })
    setBusy(false)
    if (!r.ok || !r.data) return setError(r.error ?? "It could not be asked for.")
    setAsked({ check: r.data.check })
    void load()
  }

  const peers = s?.peers ?? []
  const chosen = peers.find((p) => p.id === from)
  return (
    <div className="grid gap-3">
      <p className="m-0 text-[13px] text-mut">
        Bring settings, rules, MCP servers, sessions and the rest in from another computer paired with the same Neighbourhood Watch. It
        sends by itself; secrets only after one Allow on that computer. What could add what Claude can do here waits below for you.
        Your Claude sign-in never moves.
      </p>
      {s?.peersError ? <p className="m-0 text-[13px] text-sev">{s.peersError}</p> : null}
      {peers.length ? (
        <fieldset className="grid gap-1 border-0 p-0">
          <legend className="text-[13px] font-semibold">From</legend>
          {peers.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-[13px]">
              <input type="radio" name="transfer-from" value={p.id} checked={from === p.id} disabled={!p.online} onChange={() => setFrom(p.id)} />
              {p.label}
              <span className="text-mut">
                {p.online ? "" : "(not connected: open Codehouse there)"}
                {p.inStep?.length ? " kept in step" : ""}
              </span>
            </label>
          ))}
        </fieldset>
      ) : s && !s.peersError ? (
        <p className="m-0 text-[13px] text-mut">No other computer is paired with this Neighbourhood Watch yet.</p>
      ) : null}
      {peers.length ? (
        <fieldset className="grid gap-1 border-0 p-0">
          <legend className="text-[13px] font-semibold">What to bring in</legend>
          {(s?.kinds ?? []).map((k) => (
            <label key={k} className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={kinds.includes(k)} onChange={(e) => setKinds((x) => (e.target.checked ? [...x, k] : x.filter((y) => y !== k)))} />
              {KIND_WORDS[k] ?? k}
            </label>
          ))}
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={secrets} onChange={(e) => setSecrets(e.target.checked)} />
            Secrets too (Slack, ntfy, tokens, the GitHub sign-in, SSH keys), after an Allow on that computer
          </label>
          <button type="button" className="btn btn-primary justify-self-start" disabled={!from || busy || (!kinds.length && !secrets)} onClick={() => void bringIn()}>
            {busy ? "Asking..." : "Bring in"}
          </button>
          {chosen ? (
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={Boolean(chosen.inStep?.length)} disabled={!kinds.length} onChange={(e) => void keepInStep(e.target.checked)} />
              Keep in step with {chosen.label}: every few minutes each sends the other what changed (what is ticked, never secrets)
            </label>
          ) : null}
          {chosen?.inStep?.length && s?.inStep?.[chosen.id] ? (
            <p className="m-0 text-[12.5px] text-mut" role="status">
              {s.inStep[chosen.id]!.lastError ? `Last try: ${s.inStep[chosen.id]!.lastError}` : s.inStep[chosen.id]!.lastAt ? `Last sent ${new Date(s.inStep[chosen.id]!.lastAt!).toLocaleTimeString()}, ${s.inStep[chosen.id]!.sent ?? 0} file(s) sent` : "Nothing has changed to send yet."}
            </p>
          ) : null}
        </fieldset>
      ) : null}
      {asked ? (
        <p className="m-0 text-[13px]" role="status">
          Asked. The check is <strong className="mono" aria-label="The transfer's check">{asked.check}</strong>: the other computer shows the same one if it asks you to allow secrets.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="m-0 text-[13px] text-sev">
          {error}
        </p>
      ) : null}

      {s?.proposals.length ? (
        <section aria-label="Waiting for you" className="grid gap-2">
          <h3 className="m-0 text-[14px]">Waiting for you</h3>
          {s.proposals.map((p) => (
            <div key={p.id} className="panel grid gap-2 p-3">
              <strong className="text-[13px]">From {p.from}</strong>
              <ul className="m-0 grid list-disc gap-1 pl-5 text-[13px]">
                {p.items.map((i) => (
                  <li key={i.kind}>
                    {i.what} <span className="text-mut">({i.files.length} file{i.files.length === 1 ? "" : "s"})</span>
                  </li>
                ))}
              </ul>
              <span className="flex gap-2">
                <button type="button" className="btn btn-primary !min-h-7" onClick={() => void api("POST", `/api/transfer/proposals/${encodeURIComponent(p.id)}/accept`, {}).then(() => load())}>
                  Accept
                </button>
                <button type="button" className="btn !min-h-7" onClick={() => void api("POST", `/api/transfer/proposals/${encodeURIComponent(p.id)}/discard`, {}).then(() => load())}>
                  Discard
                </button>
              </span>
            </div>
          ))}
        </section>
      ) : null}

      {s?.transfers.length ? (
        <section aria-label="Recent transfers" className="grid gap-1">
          <h3 className="m-0 text-[14px]">Recent</h3>
          <ul className="m-0 grid list-none gap-1 p-0 text-[12.5px]">
            {s.transfers.slice(0, 8).map((t) => (
              <li key={t.id}>
                {t.direction === "in" ? `From ${t.other}` : `To ${t.other}`}: {t.kinds.join(", ")}
                {t.secrets ? ", secrets" : ""} <span className="text-mut">({t.state}, check {t.check})</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
