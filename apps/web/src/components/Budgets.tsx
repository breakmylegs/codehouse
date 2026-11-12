import { useState } from "react"
import { send } from "../store"

/**
 * D-049: the project's performance budgets (.codehouse/budgets.yml), checked by running the benchmarks the change
 * reaches, or all of them, as Codehouse's own action in a job at the session's resource level.
 */
interface Report {
  budgets: number
  tools: string[]
  ran: string[]
  rows: Array<{ name: string; budgetMs: number; meanMs?: number; over: boolean; notRun?: true }>
  failed: number
  problems: string[]
}

const ms = (n: number) => (n < 0.01 ? `${(n * 1000).toFixed(2)} µs` : `${n.toFixed(n < 1 ? 3 : 1)} ms`)

export function Budgets({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [report, setReport] = useState<Report>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const run = async (all: boolean) => {
    setBusy(true)
    setError(undefined)
    const r = await send({ type: "nfr_budgets", sessionId, all })
    setBusy(false)
    if (r.ok) setReport(r.data as Report)
    else setError(r.error?.message ?? "The benchmarks could not be run")
  }
  return (
    <section aria-label="Performance budgets" className="panel grid gap-3 p-4 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="m-0 text-[17px]">Performance budgets</h2>
        <span className="text-mut">The project's benchmarks against the budgets in .codehouse/budgets.yml.</span>
        <button type="button" className="btn ml-auto !min-h-7" disabled={busy} onClick={() => void run(false)}>
          {busy ? "Running…" : "Run what the change reaches"}
        </button>
        <button type="button" className="btn !min-h-7" disabled={busy} onClick={() => void run(true)}>
          Run all
        </button>
        <button type="button" className="btn !min-h-7" onClick={onClose}>
          Close
        </button>
      </div>
      {error ? (
        <p role="alert" className="m-0 text-sev">
          {error}
        </p>
      ) : null}
      {!report ? (
        <p className="m-0 text-mut">Vitest bench (tinybench) and BenchmarkDotNet are run as Codehouse's own action, in a job at this session's resource level.</p>
      ) : !report.budgets ? (
        <p className="m-0 text-mut">This project has no budgets. Add .codehouse/budgets.yml with each benchmark's name and the most milliseconds its mean may take.</p>
      ) : (
        <>
          <p role="status" className="m-0">
            {report.ran.length ? (report.failed ? `${report.failed} of ${report.rows.length} budgets failed.` : "Every benchmark that ran kept to its budget.") : "No benchmark reaches what the change touched; Run all runs every one."}
          </p>
          {report.rows.length ? (
            <table className="w-full border-collapse" aria-label="Budgets">
              <thead>
                <tr className="text-mut">
                  <th className="py-1 pr-2 text-left font-normal">Benchmark</th>
                  <th className="py-1 pr-2 text-right font-normal">Mean</th>
                  <th className="py-1 pr-2 text-right font-normal">Budget</th>
                  <th className="py-1 text-left font-normal">Result</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.name} className="border-t border-line">
                    <td className="mono py-1 pr-2 [overflow-wrap:anywhere]">{r.name}</td>
                    <td className="mono py-1 pr-2 text-right">{r.meanMs !== undefined ? ms(r.meanMs) : ""}</td>
                    <td className="mono py-1 pr-2 text-right">{ms(r.budgetMs)}</td>
                    <td className={`py-1 ${r.over ? "text-sev" : ""}`}>{r.notRun ? "Not run" : r.over ? "Over budget" : "Within budget"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {report.problems.map((p) => (
            <p key={p} className="m-0 text-sev">
              {p}
            </p>
          ))}
        </>
      )}
    </section>
  )
}
