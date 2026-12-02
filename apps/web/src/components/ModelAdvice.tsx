import { useEffect, useState } from "react"
import { api } from "../lib/api"

/** What the Host suggests (apps/host/src/advisor.ts). */
interface Advice {
  suggestion?: { to: { model: string; effort: string }; words: string }
}

/** The project a folder would start in: its last part, as the Host names projects. */
export const projectOf = (cwd: string) => cwd.trim().replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? ""

/**
 * E-027: advice from your own history in this project, beside the model and effort you are choosing. Advice only:
 * Use these fills the two fields, and nothing changes until you start the session.
 */
export function ModelAdvice({
  cwd,
  models,
  onUse,
}: {
  cwd: string
  /** The models the form offers, so Use these is offered only for one of them. */
  models: string[]
  onUse: (model: string, effort: string) => void
}) {
  const project = projectOf(cwd)
  const [advice, setAdvice] = useState<Advice>()
  useEffect(() => {
    setAdvice(undefined)
    if (!project) return
    let live = true
    const t = setTimeout(() => {
      void api<Advice>("GET", `/api/insights/advice?project=${encodeURIComponent(project)}`).then((r) => {
        if (live && r.ok) setAdvice(r.data)
      })
    }, 400)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [project])
  const s = advice?.suggestion
  if (!s) return null
  const usable = models.includes(s.to.model)
  return (
    <p role="note" className="m-0 flex flex-wrap items-center gap-2 text-[13.5px] text-mut">
      <span>From your history in {project}: {s.words}</span>
      {usable ? (
        <button type="button" className="btn !min-h-7 !text-[13px]" onClick={() => onUse(s.to.model, s.to.effort === "default" ? "" : s.to.effort)}>
          Use these
        </button>
      ) : null}
    </p>
  )
}
