import { useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"

interface SyncStatus {
  on: boolean
  paired: boolean
  lastAt?: string
  lastError?: string
  proposal?: { kind: "rules"; from: string; changedAt: string; content: string }
}

const when = (iso: string) => new Date(iso).toLocaleString()

/**
 * E-003 (ADR 0040): Settings, Neighbourhood Watch, "Keep your rules in step". The same passphrase on each of your
 * computers seals your rules end to end; Neighbourhood Watch carries only ciphertext. A change from your other computer
 * that only holds or refuses more is applied at once; anything that could allow more waits here for you.
 */
export function RulesSyncPanel() {
  const [s, setS] = useState<SyncStatus>()
  const [pass, setPass] = useState("")
  const [busy, setBusy] = useState(false)
  const [regression, setRegression] = useState<{ phrase: string; total: number }>()
  const [typed, setTyped] = useState("")
  const load = async () => {
    const r = await api<SyncStatus>("GET", "/api/sync")
    if (r.ok && r.data) setS(r.data)
  }
  useEffect(() => {
    void load()
    const t = setInterval(() => void load(), 15_000)
    return () => clearInterval(t)
  }, [])

  if (!s) return null

  async function turnOn(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const r = await api<SyncStatus>("PUT", "/api/sync", { passphrase: pass })
    setBusy(false)
    if (!r.ok || !r.data) return void toast.error(r.error ?? "It could not be turned on.", { id: "sync" })
    setPass("")
    setS(r.data)
    toast("Your rules are kept in step through Neighbourhood Watch.", { id: "sync" })
  }

  async function accept(confirm?: string) {
    setBusy(true)
    const r = await api<SyncStatus>("POST", "/api/sync/accept", confirm ? { confirm } : {})
    setBusy(false)
    const reg = (r.detail as { regression?: { phrase: string; total: number } } | undefined)?.regression
    if (!r.ok && reg) return setRegression(reg)
    if (!r.ok || !r.data) return void toast.error(r.error ?? "They could not be applied.", { id: "sync" })
    setRegression(undefined)
    setTyped("")
    setS(r.data)
    toast("Applied your rules from your other computer.", { id: "sync" })
  }

  return (
    <div className="grid gap-2 border-t border-line pt-3">
      <strong>Keep your rules in step with your other computers</strong>
      <p className="m-0 text-xs text-mut">
        Your rules go through Neighbourhood Watch sealed with your passphrase, which never leaves this computer, so the
        server only ever holds what it cannot read. A change from your other computer that only holds or refuses more is
        applied here at once; anything that could allow more waits below for you. Your Claude sign-in and tokens never go.
      </p>
      {!s.on ? (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => void turnOn(e)}>
          <input
            className="field min-w-[16rem]"
            type="password"
            autoComplete="new-password"
            aria-label="Sync passphrase"
            placeholder="The same passphrase on each computer"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
          />
          <button type="submit" className="btn" disabled={busy || pass.length < 12}>
            Keep in step
          </button>
        </form>
      ) : (
        <>
          <p className="m-0 text-sm" role="status">
            {s.lastError ? <span className="text-sev">{s.lastError}</span> : s.lastAt ? `In step. Last looked ${when(s.lastAt)}.` : "Looking for the first time."}
          </p>
          {s.proposal ? (
            <div className="panel grid gap-2 p-3" role="alert">
              <p className="m-0">
                Your rules from <strong>{s.proposal.from}</strong> ({when(s.proposal.changedAt)}) could allow more than yours
                here, so they wait for you.
              </p>
              <details>
                <summary className="cursor-pointer text-sm">Their rules</summary>
                <pre className="cmd mt-2 max-h-72 overflow-auto text-xs" tabIndex={0}>
                  {s.proposal.content}
                </pre>
              </details>
              {regression ? (
                <div className="grid gap-1">
                  <p className="m-0 text-sm text-sev">
                    They would allow {regression.total === 1 ? "1 past request" : `${regression.total} past requests`} that
                    were held or refused. Type <span className="mono">{regression.phrase}</span> to apply them anyway.
                  </p>
                  <input className="field" aria-label="Type the phrase to apply them" value={typed} onChange={(e) => setTyped(e.target.value)} />
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn"
                  disabled={busy || (regression !== undefined && typed !== regression.phrase)}
                  onClick={() => void accept(regression ? typed : undefined)}
                >
                  Apply them here
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={async () => {
                    const r = await api<SyncStatus>("POST", "/api/sync/discard", {})
                    if (r.ok && r.data) setS(r.data)
                    setRegression(undefined)
                  }}
                >
                  Keep mine
                </button>
              </div>
            </div>
          ) : null}
          <button
            type="button"
            className="btn w-fit"
            onClick={async () => {
              if (!confirm("Stop keeping your rules in step? This computer forgets the sync key; your rules stay as they are.")) return
              const r = await api<SyncStatus>("DELETE", "/api/sync")
              if (r.ok && r.data) setS(r.data)
            }}
          >
            Stop keeping in step
          </button>
        </>
      )}
    </div>
  )
}
