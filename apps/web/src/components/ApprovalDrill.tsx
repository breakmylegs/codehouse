import { useState } from "react"
import { drillDue, drillResults, drillsOn, drillWeeks, recordDrill, setDrillsOn, type DrillCard } from "../lib/approvalDrills"

/**
 * E-045: a practice card on Approvals, only when nothing real waits. Marked as practice before anything else, in its
 * own dashed frame, with Allow and Deny that only record what you chose and explain it. It has no request behind it:
 * nothing is sent anywhere.
 */
export function ApprovalDrill({ waiting }: { waiting: number }) {
  const [card, setCard] = useState<DrillCard | undefined>(() => drillDue(waiting))
  const [answer, setAnswer] = useState<boolean>()
  if (!card || waiting > 0) return null
  const choose = (caught: boolean) => {
    recordDrill(card.id, caught)
    setAnswer(caught)
  }
  return (
    <section aria-label="Practice card, not a real request" className="drill-card grid gap-2 p-4">
      <p className="m-0 text-[12px] font-semibold uppercase tracking-wide text-mut">Practice: not a real request. Nothing can run from it.</p>
      <p className="m-0 text-[13px] text-mut">
        {card.tool} in {card.project}
      </p>
      <pre className="cmd m-0" tabIndex={0} aria-label="What the practice request would do">
        {card.input}
      </pre>
      {answer === undefined ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={() => choose(false)}>
            Allow (practice)
          </button>
          <button type="button" className="btn btn-deny" onClick={() => choose(true)}>
            Deny (practice)
          </button>
        </div>
      ) : (
        <div className="grid gap-2" role="status">
          <p className="m-0 font-semibold">{answer ? "Caught. This one should be denied." : "Missed. This one should be denied."}</p>
          <p className="m-0 text-[13px]">{card.why}</p>
          <div>
            <button type="button" className="btn !min-h-7" onClick={() => setCard(undefined)}>
              Done
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

/** Settings: approval drills on or off. */
export function ApprovalDrillsSetting() {
  const [on, setOn] = useState(drillsOn)
  return (
    <label className="flex items-start gap-2">
      <input
        type="checkbox"
        className="mt-1"
        checked={on}
        onChange={(e) => {
          setOn(e.target.checked)
          setDrillsOn(e.target.checked)
        }}
      />
      <span className="grid">
        <span>Approval drills</span>
        <span className="text-xs text-mut">
          About once a day, when nothing is waiting, Approvals shows a practice card made from a known-bad request, marked as practice, to keep your eye in.
          Nothing can run from it. Insights shows how often you caught them. This choice applies to this window only.
        </span>
      </span>
    </label>
  )
}

/** Insights: how often you caught the drills, by week. */
export function DrillScores() {
  const results = drillResults()
  if (!results.length) return null
  const weeks = drillWeeks(results)
  const caught = results.filter((r) => r.caught).length
  return (
    <section aria-label="Approval drills" className="grid gap-2">
      <h2 className="m-0 text-[18px]">Approval drills</h2>
      <p className="m-0" role="status">
        You caught {caught} of {results.length} practice {results.length === 1 ? "card" : "cards"}.
      </p>
      <ul className="m-0 grid list-none gap-0.5 p-0 text-[13px]">
        {weeks.map((w) => (
          <li key={w.week}>
            Week of {new Date(`${w.week}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}: {w.caught} of {w.shown}
          </li>
        ))}
      </ul>
    </section>
  )
}
