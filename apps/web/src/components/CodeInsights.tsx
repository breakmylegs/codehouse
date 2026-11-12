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
          <WhyCode sessionId={sessionId} />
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

interface Why {
  file: string
  line: number
  uncommitted?: true
  commit?: { sha: string; author: string; date: string; subject: string; body: string }
  note?: { session: string; auditSeq: number; auditHash: string; evidence?: string }
  decisions: Array<{ seq: number; kind: "question" | "plan"; title: string; chosen: string; why?: string }>
  adrs: Array<{ file: string; title: string; status: string; outcome?: string; because: "paths" | "session" | "mentions" }>
}

const BECAUSE = { paths: "it covers this file", session: "it was decided in the same session", mentions: "it names this file" } as const

/** D-081: why a line is as it is, each part with where it came from. */
function WhyCode({ sessionId }: { sessionId: string }) {
  const [file, setFile] = useState("")
  const [line, setLine] = useState("1")
  const [answer, setAnswer] = useState<Why>()
  const [error, setError] = useState<string>()
  const ask = async () => {
    setError(undefined)
    setAnswer(undefined)
    const r = await send({ type: "why_code", sessionId, path: file.trim(), line: Math.max(1, Number(line) || 1) })
    if (r.ok) setAnswer(r.data as Why)
    else setError(r.error?.message ?? "It could not be found")
  }
  return (
    <div className="grid gap-1">
      <h3 className="m-0 text-[13.5px] font-semibold">Why is this code like this?</h3>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (file.trim()) void ask()
        }}
      >
        <label className="flex items-center gap-1">
          File <input className="field mono w-72" value={file} onChange={(e) => setFile(e.target.value)} placeholder="src/billing/total.ts" />
        </label>
        <label className="flex items-center gap-1">
          Line <input className="field mono w-20" inputMode="numeric" value={line} onChange={(e) => setLine(e.target.value)} />
        </label>
        <button type="submit" className="btn !min-h-7" disabled={!file.trim()}>
          Ask
        </button>
      </form>
      {error ? (
        <p role="alert" className="m-0 text-sev">
          {error}
        </p>
      ) : null}
      {answer ? (
        <div role="status" className="grid gap-1">
          {answer.uncommitted ? (
            <p className="m-0">Line {answer.line} of {answer.file} is not committed yet: it is a change in hand, not in history.</p>
          ) : answer.commit ? (
            <p className="m-0">
              Last changed in commit <span className="mono">{answer.commit.sha.slice(0, 10)}</span>, "{answer.commit.subject}", by {answer.commit.author} on{" "}
              {new Date(answer.commit.date).toLocaleDateString()}.
            </p>
          ) : null}
          {answer.commit?.body ? <pre className="mono m-0 whitespace-pre-wrap text-mut">{answer.commit.body}</pre> : null}
          {answer.note ? (
            <p className="m-0">
              Codehouse's note on the commit: made in session <span className="mono">{answer.note.session.slice(0, 8)}</span>, audit record {answer.note.auditSeq}
              {answer.note.evidence ? ", with an evidence pack" : ""}.
            </p>
          ) : answer.commit ? (
            <p className="m-0 text-mut">The commit has no Codehouse note, so no session is named.</p>
          ) : null}
          {answer.decisions.map((d) => (
            <p key={d.seq} className="m-0">
              {d.kind === "plan" ? "Plan approved" : "Question answered"} in that session (audit record {d.seq}): {d.title}, chosen "{d.chosen}"{d.why ? `, because ${d.why}` : ""}.
            </p>
          ))}
          {answer.adrs.map((a) => (
            <p key={a.file} className="m-0">
              Decision record <span className="mono">{a.file}</span>, "{a.title}" ({a.status}){a.outcome ? `: ${a.outcome}` : ""}; {BECAUSE[a.because]}.
            </p>
          ))}
          {!answer.note && !answer.adrs.length && !answer.uncommitted ? <p className="m-0 text-mut">No decision record covers it.</p> : null}
        </div>
      ) : null}
    </div>
  )
}
