import { useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"

/** E-012 (ADR 0048): how a new worktree of this project is set up, as the Host keeps it. */
export interface WorktreeSetupValue {
  run?: boolean
  copy?: string[]
  teardown?: string
}

/**
 * E-012: under your project actions, how each new worktree of the project is set up: your Setup actions run in it,
 * these untracked files copied into it (by Codehouse, so a copied secret never enters a transcript), and a command run
 * before it is removed. Each command is judged by your rules like one of Claude's.
 */
export function WorktreeSetup({ sessionId }: { sessionId: string }) {
  const [project, setProject] = useState("")
  const [run, setRun] = useState(false)
  const [copy, setCopy] = useState("")
  const [teardown, setTeardown] = useState("")
  useEffect(() => {
    void api<{ project: string; setup: WorktreeSetupValue }>("GET", `/api/worktree-setup?session=${encodeURIComponent(sessionId)}`).then((r) => {
      if (!r.ok || !r.data) return
      setProject(r.data.project)
      setRun(r.data.setup.run === true)
      setCopy((r.data.setup.copy ?? []).join("\n"))
      setTeardown(r.data.setup.teardown ?? "")
    })
  }, [sessionId])
  if (!project) return null
  const save = async () => {
    const setup = {
      run,
      copy: copy
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
      ...(teardown.trim() ? { teardown: teardown.trim() } : {}),
    }
    const r = await api<{ setup: WorktreeSetupValue }>("PUT", "/api/worktree-setup", { session: sessionId, setup })
    if (!r.ok) return void toast.error(r.error ?? "Not saved", { id: "worktree-setup" })
    toast.success(`New worktrees of ${project} will be set up so`, { id: "worktree-setup" })
  }
  return (
    <fieldset className="grid gap-1 border-0 p-0" aria-label="New worktrees">
      <legend className="font-semibold">New worktrees of {project}</legend>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={run} onChange={(e) => setRun(e.target.checked)} />
        Run my Setup actions in each new worktree (each is checked by your rules first)
      </label>
      <label className="grid gap-1">
        <span className="text-mut">Files to copy in from the repository, one a line (untracked files such as .env.local; Codehouse copies them, so a secret in one never reaches a transcript)</span>
        <textarea className="field mono" rows={2} spellCheck={false} value={copy} placeholder=".env.local" onChange={(e) => setCopy(e.target.value)} />
      </label>
      <label className="grid gap-1">
        <span className="text-mut">Before a worktree is removed, run (checked by your rules first)</span>
        <input className="field mono" spellCheck={false} value={teardown} placeholder="docker compose down" onChange={(e) => setTeardown(e.target.value)} />
      </label>
      <span>
        <button type="button" className="btn !min-h-7" onClick={() => void save()}>
          Save for new worktrees
        </button>
      </span>
    </fieldset>
  )
}
