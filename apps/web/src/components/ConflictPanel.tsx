import { useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"
import { composeIn } from "../lib/compose"
import { EditDiff } from "./EditDiff"

/** What the Host reports (apps/host/src/conflict-views.ts and conflict-check.ts). */
interface Predicted {
  branch: string
  with: string
  files: string[]
  prompt: string
}
interface ThreeWay {
  file: string
  base: string
  ours: string
  theirs: string
  missing?: Array<"base" | "ours" | "theirs">
}

const q = (o: Record<string, string>) => new URLSearchParams(o).toString()

/** E-024: how the worktree's branch stands against its base (apps/host/src/branch-current.ts). */
interface Branch {
  worktree: boolean
  unknown?: boolean
  branch?: string
  base?: string
  behind?: number
  ahead?: number
  clean?: boolean
}

/** E-024: the branch's distance from its base, and Bring it up to date: rebase, the tests, put back if they fail. */
function BranchLine({ sessionId }: { sessionId: string }) {
  const [b, setB] = useState<Branch>()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string>()
  const load = () =>
    void api<Branch>("GET", `/api/session/branch?${q({ session: sessionId })}`).then((r) => r.ok && r.data && setB(r.data))
  useEffect(load, [sessionId])
  if (!b?.worktree || b.unknown || b.behind === undefined) return null
  if (!b.behind) return <p className="m-0 text-mut">{b.branch} has everything on {b.base}.</p>
  return (
    <div className="grid gap-1">
      <p className="m-0">
        <span className="mono">{b.branch}</span> is {b.behind} {b.behind === 1 ? "commit" : "commits"} behind{" "}
        <span className="mono">{b.base}</span>.
      </p>
      {b.clean ? (
        <span>
          <button
            type="button"
            className="btn !min-h-7"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void api<{ outcome: string; detail: string }>("POST", "/api/session/branch/refresh", { session: sessionId }).then((r) => {
                setBusy(false)
                setResult(r.ok && r.data ? r.data.detail : (r.error ?? "It could not be brought up to date."))
                load()
              })
            }}
          >
            {busy ? "Bringing it up to date..." : "Bring it up to date"}
          </button>
        </span>
      ) : (
        <p className="m-0 text-mut">It has work that is not committed, so it is left as it is until that is committed.</p>
      )}
      <p className="m-0 text-xs text-mut">
        Rebases it onto {b.base}, runs the project's tests, and puts it back where it was if they fail. Each command is
        judged by your rules first.
      </p>
      {result ? (
        <p className="m-0" role="status">
          {result}
        </p>
      ) : null}
    </div>
  )
}

/**
 * E-020: the merge conflicts predicted for this session's worktree (E-051), file by file: what this branch and the
 * other each changed since they last agreed. Ask this session to resolve puts a request in its prompt box for you to
 * read and send; its edits then go through your rules as usual, and nothing is committed by itself.
 */
export function ConflictPanel({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [list, setList] = useState<Predicted[]>()
  const [error, setError] = useState<string>()
  const [open, setOpen] = useState<{ c: Predicted; view?: ThreeWay; error?: string }>()
  useEffect(() => {
    let live = true
    void api<{ conflicts: Predicted[] }>("GET", `/api/session/conflicts?${q({ session: sessionId })}`).then((r) => {
      if (!live) return
      if (r.ok && r.data) setList(r.data.conflicts)
      else setError(r.error ?? "The conflicts could not be read.")
    })
    return () => {
      live = false
    }
  }, [sessionId])
  async function show(c: Predicted, file: string) {
    setOpen({ c })
    const r = await api<ThreeWay>("GET", `/api/session/conflict-file?${q({ session: sessionId, branch: c.branch, with: c.with, file })}`)
    setOpen(r.ok && r.data ? { c, view: r.data } : { c, error: r.error ?? "That file could not be read." })
  }
  return (
    <section aria-label="Merge conflicts" className="panel grid gap-2 p-3 text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[15px]">Merge conflicts</h2>
        <button type="button" className="btn !min-h-7" onClick={onClose}>
          Close
        </button>
      </div>
      <BranchLine sessionId={sessionId} />
      {error ? <p className="m-0 text-sev">{error}</p> : null}
      {list && !list.length ? (
        <p className="m-0 text-mut">
          No conflict is predicted for this session's worktree. Codehouse tries its branch against where it came from and the
          other worktrees every few minutes, in git's object store only.
        </p>
      ) : null}
      {list?.map((c) => (
        <div key={`${c.branch}|${c.with}`} className="grid gap-1.5">
          <p className="m-0">
            <span className="mono">{c.branch}</span> and <span className="mono">{c.with}</span> would conflict in{" "}
            {c.files.length === 1 ? "one file" : `${c.files.length} files`}.
          </p>
          <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
            {c.files.map((f) => (
              <li key={f}>
                <button type="button" className="pane-tool mono" aria-pressed={open?.view?.file === f} onClick={() => void show(c, f)}>
                  {f}
                </button>
              </li>
            ))}
          </ul>
          <span>
            <button
              type="button"
              className="btn !min-h-7"
              onClick={() => {
                composeIn(sessionId, c.prompt)
                toast("The request is in the session's box: read it, then send it.", { id: "conflicts" })
              }}
            >
              Ask this session to resolve
            </button>
          </span>
        </div>
      ))}
      {open?.error ? <p className="m-0 text-sev">{open.error}</p> : null}
      {open?.view ? (
        <div className="grid gap-2">
          <h3 className="m-0 text-[13px] font-semibold mono">{open.view.file}</h3>
          {open.view.missing?.length ? (
            <p className="m-0 text-mut">
              Not in {open.view.missing.map((m) => (m === "base" ? "the version both started from" : m === "ours" ? open.c.branch : open.c.with)).join(" or ")}.
            </p>
          ) : null}
          <EditDiff oldText={open.view.base} newText={open.view.ours} label={`What ${open.c.branch} changed`} />
          <EditDiff oldText={open.view.base} newText={open.view.theirs} label={`What ${open.c.with} changed`} />
        </div>
      ) : null}
    </section>
  )
}
