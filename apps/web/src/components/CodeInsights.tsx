import { useEffect, useState } from "react"
import { send } from "../store"

/**
 * D-047, D-051, D-068 and D-065: what the change touches (business capabilities, the tests it reaches), where personal
 * data seems to go (a draft), and code nothing uses, in slices to remove. D-077, D-082 and D-083: the instructions this
 * session never used, the files and names they mention that are gone, and the words the code's names use.
 */
interface Data {
  capabilities: Array<{ capability: string; files: string[] }>
  personal: { draft: true; flows: Array<{ field: string; file: string; line: number; sink: string; call: string }> }
  dead: { total: number; slices: Array<Array<{ file: string; name: string; declaration: string; coverage?: string }>> }
  affectedTests: string[]
  stale?: Array<{ file: string; line: number; name: string; kind: "file" | "symbol" }>
  unreferenced?: Array<{ file: string; heading: string; line: number; names: string[] }>
  glossary?: { terms: Array<{ word: string; count: number }>; clashes: Array<{ words: Array<{ word: string; count: number; examples: string[] }> }> }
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
            <h3 className="m-0 text-[13.5px] font-semibold">Instructions that name what is gone</h3>
            {data.stale?.length ? (
              <ul className="m-0 grid gap-0.5 pl-5">
                {data.stale.map((m) => (
                  <li key={`${m.file}:${m.line}:${m.name}`}>
                    <span className="mono">{m.name}</span> <span className="text-mut">({m.kind === "file" ? "no such file" : "in no source file"}; {m.file} line {m.line})</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-mut">Every file and name the instructions mention is still here.</p>
            )}
          </div>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">Instructions this session has not used</h3>
            {data.unreferenced?.length ? (
              <ul className="m-0 grid gap-0.5 pl-5">
                {data.unreferenced.map((b) => (
                  <li key={`${b.file}:${b.line}`}>
                    {b.heading} <span className="text-mut">({b.file} line {b.line}; names {b.names.slice(0, 4).join(", ")})</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-mut">None found: each block that names something was used, or the session has done nothing yet.</p>
            )}
          </div>
          <div className="grid gap-1">
            <h3 className="m-0 text-[13.5px] font-semibold">The words the code uses</h3>
            {data.glossary?.clashes.length ? (
              <ul className="m-0 grid gap-0.5 pl-5" aria-label="Words for the same thing">
                {data.glossary.clashes.map((c) => (
                  <li key={c.words.map((w) => w.word).join("-")}>
                    Two words for one thing:{" "}
                    {c.words.map((w, i) => (
                      <span key={w.word}>
                        {i ? " and " : ""}
                        <strong>{w.word}</strong> <span className="text-mut">({w.count}, as in {w.examples.join(", ")})</span>
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-mut">No two words for the same thing were found.</p>
            )}
            {data.glossary?.terms.length ? (
              <p className="m-0 text-mut [overflow-wrap:anywhere]">Most used: {data.glossary.terms.slice(0, 20).map((w) => `${w.word} (${w.count})`).join(", ")}</p>
            ) : null}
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
