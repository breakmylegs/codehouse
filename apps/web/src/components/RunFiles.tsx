import { useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"
import { useStore } from "../store"
import { EditDiff } from "./EditDiff"

interface RunFile {
  path: string
  state: "same" | "different" | "only-a" | "only-b"
}

const q = (o: Record<string, string>) => new URLSearchParams(o).toString()
const WORD: Record<RunFile["state"], string> = { same: "the same", different: "different", "only-a": "only in this run", "only-b": "only in the other" }

/**
 * E-033: this run beside another run of the same prompt, file by file: the files either changed, and for each the two
 * versions as a diff, with Take this file, which copies the other run's version into this one (recorded; nothing is
 * committed, and the other run is left as it is).
 */
export function RunFiles({ sessionId, others }: { sessionId: string; others: string[] }) {
  const sessions = useStore((s) => s.sessions)
  const [other, setOther] = useState(others[0] ?? "")
  const [files, setFiles] = useState<RunFile[]>()
  const [error, setError] = useState<string>()
  const [open, setOpen] = useState<{ path: string; a?: string; b?: string }>()
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!other) return
    let live = true
    setFiles(undefined)
    void api<{ files: RunFile[] }>("GET", `/api/runs/compare?${q({ a: sessionId, b: other })}`).then((r) => {
      if (!live) return
      if (r.ok && r.data) {
        setFiles(r.data.files)
        setError(undefined)
      } else setError(r.error ?? "The runs could not be compared.")
    })
    return () => {
      live = false
    }
  }, [sessionId, other, n])
  const name = (id: string) => sessions[id]?.worktree?.branch ?? sessions[id]?.project ?? id
  async function show(path: string) {
    const r = await api<{ a?: string; b?: string }>("GET", `/api/runs/file?${q({ a: sessionId, b: other, file: path })}`)
    setOpen(r.ok && r.data ? { path, ...r.data } : { path })
  }
  async function take(path: string) {
    const r = await api("POST", "/api/runs/take", { into: sessionId, from: other, file: path })
    if (!r.ok) return void toast.error(r.error ?? "It was not taken.", { id: "runs" })
    toast(`Took ${path} from ${name(other)}.`, { id: "runs" })
    setOpen(undefined)
    setN((x) => x + 1)
  }
  const differing = files?.filter((f) => f.state !== "same") ?? []
  return (
    <section aria-label="Compare files with another run" className="panel grid gap-2 p-3 text-[13px]">
      <label className="flex flex-wrap items-center gap-2">
        <span>Compare with</span>
        <select className="field" value={other} onChange={(e) => setOther(e.target.value)}>
          {others.map((id) => (
            <option key={id} value={id}>
              {name(id)}
            </option>
          ))}
        </select>
      </label>
      {error ? <p className="m-0 text-sev">{error}</p> : null}
      {files && !differing.length ? <p className="m-0 text-mut">The two runs have changed the same files the same way.</p> : null}
      {differing.length ? (
        <ul className="m-0 grid list-none gap-1 p-0">
          {differing.map((f) => (
            <li key={f.path} className="flex flex-wrap items-center gap-2">
              <button type="button" className="pane-tool mono" aria-pressed={open?.path === f.path} onClick={() => void show(f.path)}>
                {f.path}
              </button>
              <span className="text-mut">{WORD[f.state]}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {open ? (
        <div className="grid gap-1.5">
          <EditDiff oldText={open.a ?? ""} newText={open.b ?? ""} label={`${open.path}: this run, then ${name(other)}`} />
          {open.b !== undefined ? (
            <span>
              <button type="button" className="btn !min-h-7" onClick={() => void take(open.path)}>
                Take this file from {name(other)}
              </button>
            </span>
          ) : (
            <p className="m-0 text-mut">The other run does not have this file, so there is nothing to take.</p>
          )}
        </div>
      ) : null}
    </section>
  )
}
