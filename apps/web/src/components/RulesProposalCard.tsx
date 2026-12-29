import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"

interface Proposal {
  id: string
  from: { session: string; project?: string }
  reason: string
  reviewLine: string
  at: string
  check: {
    loads: boolean
    errors: string[]
    loosens: string[]
    tightens: string[]
    cases: Array<{ tool: string; expect: string; got: string; rule: string; ok: boolean }>
  }
}

interface View {
  proposal: Proposal | null
  previous: { at: string; replacedBy: string } | null
  waitingForPhone?: boolean
}

/**
 * R-311 (owner's guidance through Everworld Games, 29 Dec): a rules change a session proposed, checked by the engine, for
 * you alone to approve or reject. With a phone paired, its passkey confirms an approval too. The file it replaced can be
 * put back with one tap.
 */
export function RulesProposalCard() {
  const [v, setV] = useState<View | undefined>()
  const [busy, setBusy] = useState(false)
  const [phrase, setPhrase] = useState<string | undefined>()
  const [typed, setTyped] = useState("")
  const load = useCallback(async () => {
    const r = await api<View>("GET", "/api/rules-proposal")
    if (r.ok && r.data) setV(r.data)
  }, [])
  useEffect(() => {
    void load()
    const t = setInterval(() => void load(), 30_000)
    return () => clearInterval(t)
  }, [load])
  if (!v || (!v.proposal && !v.previous)) return null

  const act = async (url: string, body: object, done: string) => {
    setBusy(true)
    try {
      const r = await api<View & { regression?: { phrase: string } }>("POST", url, body)
      if (r.status === 409 && r.data?.regression) {
        setPhrase(r.data.regression.phrase)
        toast.error(r.error ?? "It would allow calls that were held before. Type the phrase to go ahead.", { id: "rules-proposal" })
      } else if (!r.ok) toast.error(r.error ?? "That did not work.", { id: "rules-proposal" })
      else {
        setPhrase(undefined)
        setTyped("")
        toast(r.data?.waitingForPhone ? "Confirm it on your phone with your passkey." : done, { id: "rules-proposal" })
      }
    } finally {
      setBusy(false)
      void load()
    }
  }
  const p = v.proposal
  const failed = p ? p.check.cases.filter((c) => !c.ok).length : 0
  return (
    <section className="panel grid gap-3 p-4" aria-label="A rules change waits for you">
      {p ? (
        <>
          <h2 className="m-0 text-base font-semibold">A rules change waits for you</h2>
          <p className="m-0 text-sm">
            From {p.from.project ? `a session in ${p.from.project}` : "a session"}: {p.reason}
          </p>
          <p className="m-0 text-sm font-semibold">{p.reviewLine}</p>
          {!p.check.loads ? (
            <p className="m-0 text-sm" role="alert">
              It does not load, so it cannot be approved: {p.check.errors.slice(0, 3).join("; ")}
            </p>
          ) : (
            <>
              <div className="grid gap-1 text-sm">
                <span className="font-semibold">It loosens ({p.check.loosens.length})</span>
                {p.check.loosens.length ? (
                  <ul className="m-0 pl-5">
                    {p.check.loosens.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                ) : (
                  <span>Nothing.</span>
                )}
                <span className="font-semibold">It tightens ({p.check.tightens.length})</span>
                {p.check.tightens.length ? (
                  <ul className="m-0 pl-5">
                    {p.check.tightens.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                ) : (
                  <span>Nothing.</span>
                )}
                {p.check.cases.length ? (
                  <span>
                    Engine check: {p.check.cases.length - failed} of {p.check.cases.length} cases as expected
                    {failed ? `; ${failed} not (${p.check.cases.filter((c) => !c.ok).slice(0, 3).map((c) => `${c.tool} expected ${c.expect}, got ${c.got} by ${c.rule}`).join("; ")})` : ""}.
                  </span>
                ) : (
                  <span>No engine check cases were sent with it.</span>
                )}
              </div>
              {phrase ? (
                <label className="grid gap-1 text-sm">
                  It would allow calls that were refused or asked about before. Type <strong className="mono">{phrase}</strong> to approve anyway.
                  <input className="field mono w-48" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Phrase" />
                </label>
              ) : null}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !p.check.loads || (phrase !== undefined && typed !== phrase)}
              onClick={() => void act("/api/rules-proposal/approve", { id: p.id, ...(phrase ? { confirm: typed } : {}) }, "The rules change is applied.")}
            >
              Approve
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void act("/api/rules-proposal/reject", { id: p.id }, "The rules change was not applied.")}>
              Reject
            </button>
          </div>
        </>
      ) : null}
      {v.previous ? (
        <p className="m-0 flex flex-wrap items-center gap-2 text-sm">
          The rules file from before the last approved change is kept.
          <button type="button" className="btn" disabled={busy} onClick={() => void act("/api/rules-proposal/rollback", phrase ? { confirm: typed } : {}, "Your rules are back as they were.")}>
            Undo the last change
          </button>
        </p>
      ) : null}
    </section>
  )
}
