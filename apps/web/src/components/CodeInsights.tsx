import { useEffect, useState } from "react"
import { send } from "../store"

/**
 * D-047, D-051, D-068 and D-065: what the change touches (business capabilities, the tests it reaches), where personal
 * data seems to go (a draft), and code nothing uses, in slices to remove.
 */
interface Data {
  capabilities: Array<{ capability: string; files: string[] }>
  personal: { draft: true; flows: Array<{ field: string; file: string; line: number; sink: string; call: string }> }
  dead: { total: number; slices: Array<Array<{ file: string; name: string; declaration: string; coverage?: string }>> }
  affectedTests: string[]
}

export function CodeInsights({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [data, setData] = useState<Data>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    void send({ type: "code_insights", sessionId }).then((r) => (r.ok ? setData(r.data as Data) : setError(r.error?.message ?? "It could not be read")))
  }, [sessionId])
  return (
    <section aria-label="Code insights" className="panel grid gap-3 p-4 text-[13px]">
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-[17px]">Code insights</h2>
        <span className="text-mut">Read from the project's files; nothing runs.</span>
        <button type="button" className="btn ml-auto !min-h-7" onClick={onClose}>
          Close
        </button>
      </div>
      {error ? (
        <p role="alert" className="m-0 text-sev">
          {error}
        </p>
      ) : !data ? (
        <p className="m-0 text-mut">Reading the code…</p>
      ) : (
        <>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">Business capabilities this change touches</h3>
            {data.capabilities.length ? (
              <ul className="m-0 grid gap-1 pl-5">
                {data.capabilities.map((c) => (
                  <li key={c.capability}>
                    <strong>{c.capability}</strong>: <span className="mono">{c.files.join(", ")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-mut">None named: add .codehouse/capabilities.yml to map capabilities to files.</p>
            )}
          </div>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">Tests this change reaches</h3>
            {data.affectedTests.length ? (
              <p className="m-0 mono [overflow-wrap:anywhere]">{data.affectedTests.join(", ")}</p>
            ) : (
              <p className="m-0 text-mut">None found through the imports. A release still runs every test.</p>
            )}
          </div>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">Where personal data seems to go (draft)</h3>
            {data.personal.flows.length ? (
              <ul className="m-0 grid gap-1 pl-5">
                {data.personal.flows.map((p) => (
                  <li key={`${p.file}:${p.line}:${p.field}`}>
                    <span className="mono">{p.field}</span> to {p.sink === "log" ? "a log" : p.sink === "storage" ? "storage" : "the network"} by{" "}
                    <span className="mono">{p.call}</span>, <span className="mono">{p.file}</span> line {p.line}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-mut">No field that looks personal was found reaching a log, storage or the network.</p>
            )}
            <p className="m-0 text-mut">Names are a hint, not proof: check each before relying on it.</p>
          </div>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">Code nothing uses ({data.dead.total})</h3>
            {data.dead.slices.map((s, i) => (
              <div key={i} className="grid gap-0.5">
                <span className="text-mut">Slice {i + 1}, to remove together:</span>
                <ul className="m-0 grid gap-0.5 pl-5">
                  {s.map((d) => (
                    <li key={`${d.file}:${d.name}`}>
                      <span className="mono">{d.declaration}</span> <span className="text-mut">({d.file}{d.coverage ? `; ${d.coverage}` : ""})</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
