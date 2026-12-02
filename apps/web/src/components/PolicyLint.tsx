import { useEffect, useState } from "react"
import { api } from "../lib/api"

/** What the Host reports (packages/policy/src/lint.ts). */
interface Finding {
  kind: "never-decides" | "overridden" | "redundant" | "unused"
  ruleId: string
  section: string
  source?: string
  by?: string
  message: string
  fix: string
}

const HEADING: Record<Finding["kind"], string> = {
  "never-decides": "Never decides anything",
  overridden: "Overridden by your organisation or a shared pack",
  redundant: "Never the one named",
  unused: "Unused for 90 days",
}

/**
 * E-021: rules that silently do nothing, checked again each time the rules change (the live policy's hash). Read
 * only: a fix is made in Edit rules, through the normal save and its checks.
 */
export function PolicyLint({ hash }: { hash: string | undefined }) {
  const [findings, setFindings] = useState<Finding[]>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (!hash) return
    let live = true
    void api<{ findings: Finding[] }>("GET", "/api/policy/lint").then((r) => {
      if (!live) return
      if (r.ok && r.data) {
        setFindings(r.data.findings)
        setError(undefined)
      } else setError(r.error ?? "The rules could not be checked.")
    })
    return () => {
      live = false
    }
  }, [hash])
  if (error) return <p className="m-0 text-sev">{error}</p>
  if (!findings) return null
  if (!findings.length)
    return (
      <p className="m-0 text-mut" role="status">
        Rule check: every rule can decide something.
      </p>
    )
  const kinds = (Object.keys(HEADING) as Finding["kind"][]).filter((k) => findings.some((f) => f.kind === k))
  return (
    <section aria-label="Rule check" className="panel grid gap-2 p-3">
      <h2 className="m-0 text-sm font-semibold">
        Rule check: {findings.length} {findings.length === 1 ? "rule does" : "rules do"} nothing as written
      </h2>
      {kinds.map((k) => (
        <div key={k} className="grid gap-1">
          <h3 className="m-0 text-[13px] font-semibold">{HEADING[k]}</h3>
          <ul className="m-0 grid gap-1 pl-4 text-[13px]">
            {findings
              .filter((f) => f.kind === k)
              .map((f) => (
                <li key={`${f.kind}-${f.ruleId}`}>
                  {f.message} <span className="text-mut">{f.fix}</span>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
