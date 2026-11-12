import { useEffect, useState } from "react"
import { send } from "../store"

/**
 * D-076, D-100, D-078 and D-090: what this project's work cost per change that stayed (rework included), what a
 * session here has cost and taken, how often each model's claims held up, and Claude's time per task against your
 * own baseline. Read from this computer's audit log and usage figures; nothing is sent anywhere.
 */
type Estimate = { n: number; enough: false } | { n: number; enough: true; low: number; mid: number; high: number }
interface Cost {
  costUsd: number
  accepted: number
  edits: number
  undone: number
  reruns: number
  costPerAccepted?: number
  reworkShare: number
}
interface Data {
  project: Cost
  all: Cost
  estimates: { cost: Estimate; minutes: Estimate }
  measured: { project: Estimate; baseline: Estimate }
  calibration: Record<string, { verified: number; contradicted: number; score?: number }>
}

const usd = (n: number) => `$${n < 1 ? n.toFixed(3) : n.toFixed(2)}`
const mins = (n: number) => (n < 1 ? `${Math.round(n * 60)} s` : `${n.toFixed(1)} min`)

function Interval({ e, unit }: { e: Estimate; unit: (n: number) => string }) {
  if (!e.enough) return <span className="text-mut">Not enough history yet ({e.n} of 5 sessions).</span>
  return (
    <span>
      {unit(e.low)} to {unit(e.high)}, usually {unit(e.mid)} <span className="text-mut">(from {e.n} sessions)</span>
    </span>
  )
}

function CostLine({ name, c }: { name: string; c: Cost }) {
  return (
    <p className="m-0">
      <strong>{name}:</strong>{" "}
      {c.costPerAccepted !== undefined ? <>{usd(c.costPerAccepted)} per change that stayed</> : <span className="text-mut">no change has stayed yet</span>}
      <span className="text-mut">
        {" "}
        ({usd(c.costUsd)} in all; {c.accepted} of {c.edits} edits stayed, {c.undone} undone, {c.reruns} commands run again; rework {Math.round(c.reworkShare * 100)}%)
      </span>
    </p>
  )
}

export function Outcomes({ sessionId, project, onClose }: { sessionId: string; project: string; onClose: () => void }) {
  const [data, setData] = useState<Data>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    void send({ type: "outcomes", sessionId }).then((r) => (r.ok ? setData(r.data as Data) : setError(r.error?.message ?? "It could not be read")))
  }, [sessionId])
  const models = Object.entries(data?.calibration ?? {})
  return (
    <section aria-label="Cost and outcomes" className="panel grid gap-3 p-4 text-[13px]">
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-[17px]">Cost and outcomes</h2>
        <span className="text-mut">From this computer's records only.</span>
        <button type="button" className="btn ml-auto !min-h-7" onClick={onClose}>
          Close
        </button>
      </div>
      {error ? (
        <p role="alert" className="m-0 text-sev">
          {error}
        </p>
      ) : !data ? (
        <p className="m-0 text-mut">Reading the records…</p>
      ) : (
        <>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">Cost per change that stayed</h3>
            <CostLine name={project} c={data.project} />
            <CostLine name="Every project" c={data.all} />
          </div>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">What a session here takes</h3>
            <p className="m-0">
              Cost: <Interval e={data.estimates.cost} unit={usd} />
            </p>
            <p className="m-0">
              Claude's time: <Interval e={data.estimates.minutes} unit={mins} />
            </p>
          </div>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">Claude's time per task</h3>
            <p className="m-0">
              Here: <Interval e={data.measured.project} unit={mins} />
            </p>
            <p className="m-0">
              Your baseline, every project: <Interval e={data.measured.baseline} unit={mins} />
            </p>
          </div>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">How often claims held up</h3>
            {models.length ? (
              <ul className="m-0 grid gap-0.5 pl-5">
                {models.map(([m, c]) => (
                  <li key={m}>
                    <span className="mono">{m}</span>: {Math.round((c.score ?? 0) * 100)}%{" "}
                    <span className="text-mut">
                      ({c.verified} verified, {c.contradicted} contradicted)
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-mut">No claim has been checked yet.</p>
            )}
          </div>
        </>
      )}
    </section>
  )
}
