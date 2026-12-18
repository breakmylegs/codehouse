import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"

/** ADR 0086: a secret exception as the Host lists it (apps/host/src/secret-exceptions-service.ts). */
export interface SecretExceptionView {
  id: string
  project: string
  paths: string[]
  via: string[]
  allow: Array<"reference" | "pipe" | "read-out">
  expires: string
  endsWithSession: boolean
  createdAt: string
  claimedBy?: string
  revokedAt?: string
  revokedWhy?: string
  state: "active" | "claimed" | "expired" | "revoked"
}

interface UseRow {
  at: string
  event: string
  session: string
  command?: string
  exceptions?: string[]
  uses?: Array<{ path: string; use: string; where: string }>
  approvedBy?: string
  id?: string
  masked?: number
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
const STATE: Record<SecretExceptionView["state"], string> = { active: "Active", claimed: "Active, in use by a session", expired: "Expired", revoked: "Revoked" }
const EMPTY = { id: "", project: "", paths: "", via: "", reference: true, pipe: true, readOut: false, hours: 24, endsWithSession: true }

/**
 * ADR 0086 (owner, 6 Dec): scoped, approved exceptions to the secrets-files floor rule. Made here only, at this computer.
 * A covered call is never allowed by itself: it asks you on the desktop, each time, in every mode.
 */
export function SecretExceptions() {
  const [list, setList] = useState<SecretExceptionView[]>()
  const [rejected, setRejected] = useState<Array<{ id: string; errors: string[] }>>([])
  const [uses, setUses] = useState<UseRow[]>([])
  const [draft, setDraft] = useState(EMPTY)
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const r = await api<{ exceptions: SecretExceptionView[]; rejected: Array<{ id: string; errors: string[] }> }>("GET", "/api/secret-exceptions")
    if (r.ok && r.data) {
      setList(r.data.exceptions)
      setRejected(r.data.rejected)
    }
    const u = await api<{ uses: UseRow[] }>("GET", "/api/secret-exceptions/uses")
    if (u.ok && u.data) setUses(u.data.uses)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const lines = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean)
  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const allow = [draft.reference && "reference", draft.pipe && "pipe", draft.readOut && "read-out"].filter(Boolean)
    const r = await api<SecretExceptionView>("POST", "/api/secret-exceptions", {
      id: draft.id.trim(),
      project: draft.project.trim(),
      paths: lines(draft.paths),
      via: lines(draft.via),
      allow,
      hours: draft.hours,
      endsWithSession: draft.endsWithSession,
    })
    setBusy(false)
    if (r.ok) {
      toast(`Secret exception ${draft.id.trim()} made.`)
      setDraft(EMPTY)
      setErrors([])
      void load()
    } else setErrors((r.data as { errors?: string[] } | undefined)?.errors ?? [r.error ?? "It could not be made."])
  }
  const revoke = async (id: string) => {
    const r = await api("POST", `/api/secret-exceptions/${encodeURIComponent(id)}/revoke`, {})
    if (r.ok) {
      toast(`Secret exception ${id} revoked.`)
      void load()
    } else toast.error(r.error ?? "It could not be revoked.")
  }

  return (
    <div className="grid max-w-[900px] gap-5">
      <section aria-labelledby="se-title" className="grid gap-2">
        <h2 id="se-title" className="m-0 text-[19px]">
          Secret exceptions
        </h2>
        <p className="m-0 text-[14px] text-mut">
          Secrets files (keys, .env, .pem and the like) are blocked by the floor. An exception lets one project name exact files, in a command form you
          choose, such as only inside <span className="mono">ssh pve</span>, for the uses you allow: a reference (listing, hashing, searching other files
          for the name), a pipe (the contents go into another program, never to the screen) or, only if you tick it, a read-out. A covered call is
          never run by itself: it asks you here, every time, in every mode, and its output is masked before Claude sees it. Anything else stays blocked.
        </p>
      </section>

      <section aria-labelledby="se-list" className="grid gap-2">
        <h3 id="se-list" className="m-0 text-[16px]">
          Exceptions
        </h3>
        {!list ? null : list.length === 0 ? (
          <p className="m-0 text-mut">None. Secrets files are blocked as usual.</p>
        ) : (
          <ul className="m-0 grid list-none gap-2 p-0">
            {list.map((e) => (
              <li key={e.id} className="panel grid gap-1 p-3 text-[14px]" aria-label={`Secret exception ${e.id}`}>
                <span className="flex flex-wrap items-baseline gap-x-3">
                  <strong className="mono">{e.id}</strong>
                  <span className={e.state === "active" || e.state === "claimed" ? "font-semibold" : "text-mut"}>{STATE[e.state]}</span>
                  <span className="text-mut">
                    {e.revokedAt ? `revoked ${when(e.revokedAt)}${e.revokedWhy ? `: ${e.revokedWhy}` : ""}` : `until ${when(e.expires)}${e.endsWithSession ? ", or when the session using it ends" : ""}`}
                  </span>
                </span>
                <span className="mono text-[12.5px]">{e.project}</span>
                <span className="mono text-[12.5px]">{e.paths.join(", ")}</span>
                <span className="text-[13px]">
                  Through {e.via.join(" or ")}; allows {e.allow.join(", ")}
                </span>
                {e.state === "active" || e.state === "claimed" ? (
                  <span>
                    <button type="button" className="btn btn-deny !min-h-7" onClick={() => void revoke(e.id)} aria-label={`Revoke ${e.id}`}>
                      Revoke
                    </button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {rejected.map((r) => (
          <p key={r.id} role="alert" className="m-0 text-[13px] text-sev">
            {r.id} in the file is not used: {r.errors.join(" ")}
          </p>
        ))}
      </section>

      <form onSubmit={(e) => void create(e)} aria-labelledby="se-new" className="panel grid gap-3 p-4">
        <h3 id="se-new" className="m-0 text-[16px]">
          New exception
        </h3>
        <label className="grid gap-1 text-[13px]">
          Name (lower-case letters, digits and dashes)
          <input className="field" value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value })} placeholder="home-ops-keys" />
        </label>
        <label className="grid gap-1 text-[13px]">
          Project folder
          <input className="field mono" value={draft.project} onChange={(e) => setDraft({ ...draft, project: e.target.value })} placeholder="For example C:\dev\home-services" />
        </label>
        <label className="grid gap-1 text-[13px]">
          Files, one a line (exact paths, or * inside one folder name)
          <textarea className="field mono" rows={4} value={draft.paths} onChange={(e) => setDraft({ ...draft, paths: e.target.value })} placeholder="/root/homarr/api.key" />
        </label>
        <label className="grid gap-1 text-[13px]">
          Command form, one a line: ssh and a host, or local
          <input className="field mono" value={draft.via} onChange={(e) => setDraft({ ...draft, via: e.target.value })} placeholder="ssh pve" />
        </label>
        <fieldset className="m-0 flex flex-wrap gap-4 border-0 p-0 text-[13px]">
          <legend className="mb-1">Uses it allows</legend>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={draft.reference} onChange={(e) => setDraft({ ...draft, reference: e.target.checked })} /> Reference
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={draft.pipe} onChange={(e) => setDraft({ ...draft, pipe: e.target.checked })} /> Pipe
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={draft.readOut} onChange={(e) => setDraft({ ...draft, readOut: e.target.checked })} /> Read-out (prints the contents)
          </label>
        </fieldset>
        <div className="flex flex-wrap gap-4 text-[13px]">
          <label className="flex items-center gap-2">
            Lasts
            <input type="number" min={1} max={168} className="field w-20" value={draft.hours} onChange={(e) => setDraft({ ...draft, hours: Number(e.target.value) || 24 })} />
            hours
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={draft.endsWithSession} onChange={(e) => setDraft({ ...draft, endsWithSession: e.target.checked })} /> Ends when the session using it ends
          </label>
        </div>
        {errors.length ? (
          <ul role="alert" className="m-0 grid gap-0.5 pl-4 text-[13px] text-sev">
            {errors.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        ) : null}
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Make the exception
          </button>
        </div>
      </form>

      <section aria-labelledby="se-uses" className="grid gap-2">
        <h3 id="se-uses" className="m-0 text-[16px]">
          Uses in the last 30 days
        </h3>
        {uses.length === 0 ? (
          <p className="m-0 text-mut">None.</p>
        ) : (
          <ul className="m-0 grid list-none gap-1 p-0 text-[13px]">
            {uses.map((u, i) => (
              <li key={`${u.at}-${i}`}>
                <span className="text-mut">{when(u.at)}</span>{" "}
                {u.event === "secret_exception_used" ? (
                  <>
                    {u.exceptions?.join(", ")}: {u.uses?.map((x) => `${x.path} (${x.use}${x.where === "local" ? "" : `, ssh ${x.where}`})`).join("; ")}, approved by{" "}
                    {u.approvedBy === "human-desktop" ? "you on the desktop" : u.approvedBy}. <span className="mono">{u.command}</span>
                    {u.masked ? ` (${u.masked} masked in its output)` : ""}
                  </>
                ) : u.event === "secret_exception_created" ? (
                  <>Made {u.id}</>
                ) : u.event === "secret_exception_revoked" ? (
                  <>Revoked {u.id}</>
                ) : (
                  <>Hashed the files for masking</>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
