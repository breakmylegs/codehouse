import { useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"

/** D-024: the Host's refusal of a loosening until the phrase is typed. */
export interface Loosening {
  changes: string[]
  phrase: string
  minutes: number
}

export const looseningIn = (detail: unknown): Loosening | undefined => (detail as { loosening?: Loosening } | undefined)?.loosening

export function LooseningConfirm({ loosening, busy, onConfirm }: { loosening: Loosening; busy: boolean; onConfirm: (phrase: string) => void }) {
  const [typed, setTyped] = useState("")
  return (
    <section aria-label="This loosens the rules" className="panel grid gap-2 p-4">
      <h2 className="m-0 text-sm font-semibold">This loosens the rules</h2>
      <ul className="m-0 grid list-none gap-1 p-0">
        {loosening.changes.map((c) => (
          <li key={c}>{c[0]!.toUpperCase() + c.slice(1)}.</li>
        ))}
      </ul>
      <p className="m-0 text-mut">
        Once confirmed it waits {loosening.minutes} minutes before it applies, and can be cancelled until then. Your phone is
        told.
      </p>
      <label className="grid gap-1">
        <span>
          To confirm, type <strong className="mono">{loosening.phrase}</strong>
        </span>
        <input className="field mono" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
      </label>
      <button type="button" className="btn justify-self-start" disabled={busy || typed !== loosening.phrase} onClick={() => onConfirm(typed)}>
        Confirm, and apply in {loosening.minutes} minutes
      </button>
    </section>
  )
}

/** The loosening that waits, if any, with Cancel. */
export function PendingLoosening() {
  const [p, setP] = useState<{ applyAt: string; changes: string[] } | null>(null)
  const load = () => void api<{ pending: { applyAt: string; changes: string[] } | null }>("GET", "/api/policy/pending").then((r) => setP(r.ok ? (r.data?.pending ?? null) : null))
  useEffect(() => {
    load()
    const t = setInterval(load, 30_000)
    return () => clearInterval(t)
  }, [])
  if (!p) return null
  return (
    <section role="status" aria-label="Waiting to loosen the rules" className="panel flex flex-wrap items-center gap-3 p-3 text-[13px]">
      <strong className="text-warn">Loosening at {new Date(p.applyAt).toLocaleTimeString("en-GB")}:</strong>
      <span className="min-w-0 flex-1">{p.changes.join("; ")}.</span>
      <button
        type="button"
        className="btn !min-h-7"
        onClick={async () => {
          const r = await api<{ cancelled: boolean }>("POST", "/api/policy/pending/cancel")
          if (r.ok && r.data?.cancelled) toast("Cancelled: the rules stay as they are.")
          load()
        }}
      >
        Cancel
      </button>
    </section>
  )
}
