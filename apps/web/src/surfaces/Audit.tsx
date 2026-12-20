import clsx from "clsx"
import { CopyButton } from "../components/CopyButton"
import { OWN_RECORDS } from "@gatehouse/shared/audit-own"
import { takeAuditAsk } from "../lib/plainRequest"
import { useCallback, useEffect, useMemo, useState } from "react"
import { TableVirtuoso } from "react-virtuoso"
import { api, download } from "../lib/api"
import { clock } from "../lib/format"
import { useStore } from "../store"
import { RiskBadge } from "../components/RiskBadge"

interface Rec {
  seq: number
  ts: string
  session: string
  event: string
  channel: string
  tool: string
  cwd?: string
  project?: string
  inputJson: string
  verdict: {
    outcome: "allow" | "deny" | "escalate"
    ruleId: string
    reason: string
    risk: number
    decidedBy: string
    policyHash?: string
    segments?: Array<{ text: string }>
  }
  latencyMs: number
  judgeRationale?: string
  /** Its place in the hash chain (each record names the one before it). */
  hash?: string
  prevHash?: string
}

/**
 * UX audit, 18 Dec (personas 4, 3): one decision told in plain text, to paste into a report: what, when, who decided,
 * by which rule and policy, and where it sits in the chain the Export lets anyone check.
 */
export function explainRecord(r: Rec): string {
  const short = (h?: string) => (h ? h.slice(0, 16) : "not recorded")
  return [
    `Codehouse audit record ${r.seq}`,
    `When: ${new Date(r.ts).toISOString()}`,
    `Decision: ${OUTCOME[r.verdict.outcome] ?? r.verdict.outcome}, risk ${r.verdict.risk}, decided by ${r.verdict.decidedBy} through ${CHANNEL[r.channel] ?? r.channel}`,
    `Rule: ${r.verdict.ruleId}`,
    `Why: ${r.verdict.reason}`,
    `Tool: ${r.tool} (${r.event})`,
    `Project: ${r.project ?? "none"}, session ${r.session}`,
    `Policy version: ${short(r.verdict.policyHash)}`,
    `Chain: this record ${short(r.hash)}, the one before ${short(r.prevHash)}`,
    `Input as recorded (already redacted): ${r.inputJson}`,
    "Check the whole chain with Export on the audit page (it includes the verifier).",
  ].join("\n")
}

interface Verify {
  ok: boolean
  files: number
  records: number
  problems: Array<{ file: string; line: number; reason: string }>
  moreProblems: number
  /** D-029: the anchors checked with it. */
  anchors?: number
}

/** D-029: one anchor, as the Host keeps it. */
interface Anchor {
  seq: number
  ts: string
  strength: string
  fingerprint: string
}

const AuditTable = (props: React.ComponentProps<"table">) => (
  <table {...props} style={{ ...props.style, width: "100%", borderCollapse: "collapse" }} />
)

const OUTCOME: Record<string, string> = { allow: "Allowed", deny: "Denied", escalate: "Asked you" }
const CHANNEL: Record<string, string> = {
  approver: "Approver",
  host: "Host",
  desktop: "Desktop",
  phone: "Phone",
  timeout: "Timeout",
}

/** The quick views across the top (Stitch, R7): each sets the filter below it. */
const VIEWS: Array<{ id: string; label: string; set: { decision: string; channel: string } }> = [
  { id: "all", label: "All decisions", set: { decision: "", channel: "" } },
  { id: "asked", label: "Asked you", set: { decision: "escalate", channel: "" } },
  { id: "denied", label: "Denied", set: { decision: "deny", channel: "" } },
  { id: "phone", label: "From the phone", set: { decision: "", channel: "phone" } },
]

export function summary(r: Pick<Rec, "inputJson" | "verdict">): string {
  try {
    const i = JSON.parse(r.inputJson) as Record<string, unknown>
    const main = i.command ?? i.file_path ?? i.path ?? i.pattern ?? i.url ?? i.changed
    if (typeof main === "string") return main
    // Persona round, 20 Dec: a record with no command, path or address (Codehouse's own, such as a restart after a
    // crash) showed its raw JSON; its reason says what happened in words.
    return r.verdict.reason || JSON.stringify(i)
  } catch {
    return r.inputJson
  }
}

/** Persona round, 20 Dec: the time for today, with the day for anything earlier (rows from three days all read 16:47). */
export function when(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  if (d.toDateString() === now.toDateString()) return clock(iso)
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) })
  return `${day} ${clock(iso)}`
}

export function Audit() {
  const live = useStore((s) => s.audit) as Rec[]
  const [rows, setRows] = useState<Rec[]>([])
  const [next, setNext] = useState<number>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [selected, setSelected] = useState<Rec>()
  // Persona round, 20 Dec (a compliance auditor): a click anywhere on a row shows why it was decided, as the panel
  // says ("Pick a row"); only the underlined words in What did. Those words stay the keyboard's way in.
  const selectedSeq = selected?.seq
  const components = useMemo(
    () => ({
      Table: AuditTable,
      TableRow: ({ item, ...props }: { item: Rec } & React.ComponentProps<"tr">) => (
        <tr
          {...props}
          className={clsx("cursor-pointer hover:bg-s2", item.seq === selectedSeq && "bg-s2")}
          onClick={() => setSelected(item)}
        />
      ),
    }),
    [selectedSeq],
  )
  const [verify, setVerify] = useState<Verify>()
  // E-046: a filter asked for in plain words in the palette (a time, a lowest risk, a project), until you clear it.
  const [asked, setAsked] = useState(takeAuditAsk)
  const [f, setF] = useState({ decision: asked?.filter.decision ?? "", channel: "", rule: "", q: "", from: "", to: "" })
  // UX audit, 18 Dec: Codehouse's own record-keeping is left out unless you ask for it.
  const [own, setOwn] = useState(false)
  const [applied, setApplied] = useState(f)

  const query = useCallback((a: typeof f, before?: number) => {
    const p = new URLSearchParams({ limit: "200" })
    for (const [k, v] of Object.entries(a)) if (v.trim() && k !== "from" && k !== "to") p.set(k, v.trim())
    // From and To are days, To included: the API takes times, To excluded.
    if (a.from) p.set("from", `${a.from}T00:00:00`)
    if (a.to) p.set("to", new Date(new Date(`${a.to}T00:00:00`).getTime() + 86_400_000).toISOString())
    if (!own) p.set("hideOwn", "1")
    const x = asked?.filter
    if (x?.project) p.set("project", x.project)
    if (x?.from) p.set("from", x.from)
    if (x?.to) p.set("to", x.to)
    if (x?.minRisk !== undefined) p.set("minRisk", String(x.minRisk))
    if (before !== undefined) p.set("before", String(before))
    return `/api/audit?${p}`
  }, [asked, own])

  const load = useCallback(
    async (a: typeof f, more?: number) => {
      setLoading(true)
      setError(undefined)
      const r = await api<{ records: Rec[]; nextBefore?: number }>("GET", query(a, more))
      setLoading(false)
      if (!r.ok || !r.data) {
        setError(r.error ?? "The audit log could not be read")
        return
      }
      const got = r.data.records
      setRows((prev) => (more === undefined ? got : [...prev, ...got]))
      setNext(r.data.nextBefore)
    },
    [query],
  )

  useEffect(() => {
    void load(applied)
  }, [applied, load])

  // D-031: a saved question and its answer.
  const [question, setQuestion] = useState<{ template: string; project: string }>({ template: "", project: "" })
  const [answer, setAnswer] = useState<{ title: string; total: number; ms: number; results: Array<{ seq: number; ts: string; tool: string; outcome: string; ruleId: string; decidedBy: string; project?: string; summary: string }> }>()
  async function ask(template: string, project = "") {
    setQuestion({ template, project })
    const r = await api<NonNullable<typeof answer>>("GET", `/api/audit/query?template=${template}${project ? `&project=${encodeURIComponent(project)}` : ""}`)
    if (r.ok && r.data) setAnswer(r.data)
    else setError(r.error ?? "The question could not be answered")
  }
  // D-029: the newest anchor, and one made now on request.
  const [anchor, setAnchor] = useState<Anchor>()
  async function check() {
    setVerify(undefined)
    const r = await api<Verify>("GET", "/api/audit/verify")
    if (r.ok && r.data) setVerify(r.data)
    else setError(r.error ?? "The chain could not be checked")
    const a = await api<{ anchors: Anchor[] }>("GET", "/api/audit/anchors")
    setAnchor(a.ok ? a.data?.anchors[0] : undefined)
  }
  async function anchorNow() {
    const r = await api<{ anchor: Anchor }>("POST", "/api/audit/anchor")
    if (!r.ok) return setError(r.error ?? "The log could not be anchored")
    await check()
  }

  useEffect(() => {
    void check()
  }, [])

  // G31: a record asked for elsewhere (a session's walkthrough) opens here, read by its number.
  const auditOpen = useStore((s) => s.auditOpen)
  useEffect(() => {
    if (auditOpen === undefined) return
    useStore.setState({ auditOpen: undefined })
    void api<{ records: Rec[] }>("GET", `/api/audit?before=${auditOpen + 1}&limit=1`).then((r) => {
      const rec = r.ok ? r.data?.records.find((x) => x.seq === auditOpen) : undefined
      if (rec) setSelected(rec)
      else setError(`Record ${auditOpen} could not be read.`)
    })
  }, [auditOpen])

  // New records stream in at the top only while no filter is applied, so the list never lies about its filter.
  const unfiltered = !Object.values(applied).some((v) => v.trim())
  const merged = useMemo(() => {
    if (!unfiltered) return rows
    const seen = new Set(rows.map((r) => r.seq))
    const fresh = live.filter((r) => !seen.has(r.seq))
    // Records arriving live are left out like the rest of Codehouse's own record-keeping, unless you asked for it.
    return [...fresh.filter((r) => own || !OWN_RECORDS.has(r.event)), ...rows].sort((a, b) => b.seq - a.seq)
  }, [rows, live, unfiltered, own])

  return (
    <div className="grid h-full grid-rows-[auto_auto_auto_auto_1fr]">
      <header className="flex flex-wrap items-center gap-4 px-6 pb-2 pt-5">
        <h1 className="m-0">Audit log</h1>
        <p role="status" className="m-0">
          {verify === undefined ? (
            <span className="text-mut">Checking the chain…</span>
          ) : verify.ok ? (
            <span className="audit-chain">
              <span aria-hidden="true">✓</span>
              Chain intact: {verify.records.toLocaleString("en-GB")} records in {verify.files} file
              {verify.files === 1 ? "" : "s"}
              {verify.anchors ? `, ${verify.anchors} anchor${verify.anchors === 1 ? "" : "s"} matching` : ""}
            </span>
          ) : (
            <span className="font-semibold text-sev">
              Chain broken. First problem: {verify.problems[0]?.file} line{" "}
              {verify.problems[0]?.line}, {verify.problems[0]?.reason}
              {verify.problems.length + verify.moreProblems > 1
                ? ` (and ${verify.problems.length + verify.moreProblems - 1} more)`
                : ""}
            </span>
          )}
        </p>
        <span className="ml-auto" />
        {anchor ? (
          <span className="text-[13px] text-mut">
            Last anchored at record {anchor.seq.toLocaleString("en-GB")}, {new Date(anchor.ts).toLocaleString("en-GB")}
            {anchor.strength === "weaker" ? " (signed on this computer)" : ""}
          </span>
        ) : null}
        <button className="btn" onClick={() => void anchorNow()}>
          Anchor now
        </button>
        <button className="btn" onClick={() => void check()}>
          Check again
        </button>
        <button
          className="btn"
          onClick={async () => {
            // G30: a zip anyone can check, with the verifier and how to run it.
            const day = new Date().toISOString().slice(0, 10)
            const e = await download("/api/audit/bundle", `codehouse-audit-${day}.zip`)
            if (e) setError(e)
          }}
        >
          Export
        </button>
      </header>

      <div>
      <div role="group" aria-label="Saved questions" className="flex flex-wrap items-center gap-2 px-6 pb-2">
        <span className="text-[13px] text-mut">Saved questions:</span>
        <button type="button" className="pane-tool" aria-pressed={question.template === "who-approved"} onClick={() => void ask("who-approved")}>
          Who approved what
        </button>
        <button type="button" className="pane-tool" aria-pressed={question.template === "network"} onClick={() => void ask("network")}>
          Every network call
        </button>
        <button type="button" className="pane-tool" aria-pressed={question.template === "extreme"} onClick={() => void ask("extreme")}>
          Every Max approval
        </button>
        <label className="flex items-center gap-1.5 text-[13px]">
          <span className="text-mut">Every deny for</span>
          <input
            className="field !min-h-7 w-40"
            placeholder="project"
            value={question.template === "denies" ? question.project : ""}
            onChange={(e) => setQuestion({ template: "denies", project: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.currentTarget.value.trim()) void ask("denies", e.currentTarget.value.trim())
            }}
          />
        </label>
        {answer ? (
          <button type="button" className="pane-tool" onClick={() => (setAnswer(undefined), setQuestion({ template: "", project: "" }))}>
            Close the answer
          </button>
        ) : null}
      </div>
      {answer ? (
        <section aria-label="Answer" className="panel mx-6 mb-2 grid max-h-72 gap-1 overflow-auto p-3 text-[13px]">
          <h2 className="m-0 text-sm font-semibold">
            {answer.title}: {answer.total.toLocaleString("en-GB")} record{answer.total === 1 ? "" : "s"}
            {answer.total > answer.results.length ? `, the newest ${answer.results.length} shown` : ""}
          </h2>
          <ul className="m-0 grid list-none gap-1 p-0">
            {answer.results.map((r) => (
              <li key={r.seq} className="grid grid-cols-[auto_auto_1fr] gap-2">
                <span className="mono text-mut">{r.seq}</span>
                <span className="mono text-mut">{new Date(r.ts).toLocaleString("en-GB")}</span>
                <span className="[overflow-wrap:anywhere]">
                  <strong>{r.tool}</strong> {r.summary ? <span className="mono">{r.summary}</span> : null}: {r.outcome}, {r.decidedBy}, rule {r.ruleId}
                  {r.project ? `, ${r.project}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      </div>

      {asked ? (
        <p className="m-0 flex flex-wrap items-center gap-2 px-6 text-[13px]" role="status">
          <span>From your request: {asked.say}.</span>
          <button type="button" className="pane-tool" onClick={() => setAsked(undefined)}>
            Show everything
          </button>
        </p>
      ) : null}
      <div role="group" aria-label="Quick views" className="audit-views">
        {VIEWS.map((v) => {
          const on =
            applied.decision === v.set.decision &&
            applied.channel === v.set.channel &&
            !applied.rule.trim() &&
            !applied.q.trim()
          return (
            <button
              key={v.id}
              type="button"
              className="pane-tool"
              aria-pressed={on}
              onClick={() => {
                const next = { decision: v.set.decision, channel: v.set.channel, rule: "", q: "", from: "", to: "" }
                setF(next)
                setApplied(next)
              }}
            >
              {v.label}
            </button>
          )
        })}
      </div>

      <form
        className="flex flex-wrap items-end gap-3 px-6 pb-3"
        aria-label="Filter the audit log"
        onSubmit={(e) => {
          e.preventDefault()
          setApplied(f)
        }}
      >
        <label className="grid gap-1">
          <span className="text-xs text-mut">Decision</span>
          <select
            className="field"
            value={f.decision}
            onChange={(e) => setF({ ...f, decision: e.target.value })}
          >
            <option value="">All</option>
            <option value="allow">Allowed</option>
            <option value="deny">Denied</option>
            <option value="escalate">Asked you</option>
          </select>
        </label>
        <label className="grid gap-1">
          <span className="text-xs text-mut">Channel</span>
          <select
            className="field"
            value={f.channel}
            onChange={(e) => setF({ ...f, channel: e.target.value })}
          >
            <option value="">All</option>
            {Object.entries(CHANNEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="text-xs text-mut">Rule id contains</span>
          <input
            className="field mono w-48"
            value={f.rule}
            onChange={(e) => setF({ ...f, rule: e.target.value })}
          />
        </label>
        <label className="grid gap-1">
          <span className="text-xs text-mut">Search command, path or reason</span>
          <input
            className="field w-72"
            value={f.q}
            onChange={(e) => setF({ ...f, q: e.target.value })}
          />
        </label>
        <label className="grid gap-1">
          <span className="text-xs text-mut">From</span>
          <input type="date" className="field" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        </label>
        <label className="grid gap-1">
          <span className="text-xs text-mut">To</span>
          <input type="date" className="field" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
        </label>
        <label className="flex items-center gap-2 self-end pb-2 text-[13px]">
          <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />
          Include Codehouse&apos;s own record-keeping
        </label>
        <button className="btn btn-primary">Apply</button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const empty = { decision: "", channel: "", rule: "", q: "", from: "", to: "" }
            setF(empty)
            setApplied(empty)
          }}
        >
          Clear
        </button>
        {error ? (
          <p role="alert" className="m-0 font-semibold text-sev">
            {error}
          </p>
        ) : null}
      </form>

      <div className="grid min-h-0 grid-cols-[1fr_380px] border-t border-line max-[1100px]:grid-cols-1">
        <div className="min-h-0">
          {merged.length === 0 && !loading ? (
            <p className="p-6 text-mut">No records match.</p>
          ) : (
            <TableVirtuoso
              style={{ height: "100%" }}
              data={merged}
              components={components}
              computeItemKey={(_, r) => r.seq}
              endReached={() => next !== undefined && !loading && void load(applied, next)}
              fixedHeaderContent={() => (
                <tr className="audit-head">
                  <th className="px-3 py-1.5">Risk and decision</th>
                  <th className="px-3 py-1.5">Time</th>
                  <th className="px-3 py-1.5">Channel</th>
                  <th className="px-3 py-1.5">Rule</th>
                  <th className="px-3 py-1.5">Tool</th>
                  <th className="w-full px-3 py-1.5">What</th>
                </tr>
              )}
              itemContent={(_, r) => (
                <>
                  <td className="audit-cell whitespace-nowrap" data-outcome={r.verdict.outcome}>
                    <span className="flex items-center gap-2">
                      <RiskBadge risk={r.verdict.risk} className="!text-[11px]" />
                      <span className="font-semibold">{OUTCOME[r.verdict.outcome]}</span>
                    </span>
                  </td>
                  <td className="audit-cell mono whitespace-nowrap text-mut">{when(r.ts)}</td>
                  <td className="audit-cell">{CHANNEL[r.channel] ?? r.channel}</td>
                  <td className="audit-cell mono whitespace-nowrap text-[12px]">
                    {r.verdict.ruleId}
                  </td>
                  <td className="audit-cell">{r.tool}</td>
                  <td className="audit-cell max-w-0">
                    <button
                      className={clsx(
                        "mono block w-full truncate border-0 bg-transparent p-0 text-left underline decoration-line underline-offset-2",
                        selected?.seq === r.seq && "font-semibold",
                      )}
                      aria-pressed={selected?.seq === r.seq}
                      onClick={() => setSelected(r)}
                    >
                      {summary(r) || "(nothing)"}
                    </button>
                  </td>
                </>
              )}
            />
          )}
        </div>
        <aside
          aria-label="Decision detail"
          className="overflow-auto border-l border-line bg-s1 p-4 max-[1100px]:border-l-0 max-[1100px]:border-t"
        >
          {selected ? (
            <Detail r={selected} />
          ) : (
            <p className="m-0 text-mut">Pick a row to see why it was decided that way.</p>
          )}
        </aside>
      </div>
    </div>
  )
}

function Detail({ r }: { r: Rec }) {
  let input = r.inputJson
  try {
    input = JSON.stringify(JSON.parse(r.inputJson), null, 2)
  } catch {
    /* keep the raw text */
  }
  return (
    <div className="grid gap-3">
      <h2 className="m-0 text-sm font-semibold">
        {OUTCOME[r.verdict.outcome]} by {CHANNEL[r.channel] ?? r.channel}, record {r.seq}
      </h2>
      <RiskBadge risk={r.verdict.risk} className="justify-self-start" />
      <dl className="m-0 grid grid-cols-[80px_1fr] gap-x-3 gap-y-1">
        <dt className="text-mut">When</dt>
        <dd className="m-0">{new Date(r.ts).toLocaleString("en-GB")}</dd>
        <dt className="text-mut">Rule</dt>
        <dd className="m-0 mono">{r.verdict.ruleId}</dd>
        <dt className="text-mut">Why</dt>
        <dd className="m-0">{r.verdict.reason}</dd>
        <dt className="text-mut">Decided by</dt>
        <dd className="m-0">{r.verdict.decidedBy}</dd>
        <dt className="text-mut">Project</dt>
        <dd className="m-0 [overflow-wrap:anywhere]">{r.project ?? "none"}</dd>
        <dt className="text-mut">Where</dt>
        <dd className="m-0 mono [overflow-wrap:anywhere]">{r.cwd ?? "none"}</dd>
        {r.judgeRationale ? (
          <>
            <dt className="text-mut">Judge</dt>
            <dd className="m-0">{r.judgeRationale}</dd>
          </>
        ) : null}
        <dt className="text-mut">Took</dt>
        <dd className="m-0">{r.latencyMs} ms</dd>
        <dt className="text-mut">Policy</dt>
        <dd className="m-0 mono">{r.verdict.policyHash ? r.verdict.policyHash.slice(0, 16) : "not recorded"}</dd>
        <dt className="text-mut">Chain</dt>
        <dd className="m-0 mono [overflow-wrap:anywhere]">{r.hash ? `${r.hash.slice(0, 16)}, after ${r.prevHash?.slice(0, 16) ?? "the first"}` : "not recorded"}</dd>
      </dl>
      <CopyButton text={() => explainRecord(r)} what="the explanation" label="Copy explanation" />
      <div>
        <p className="m-0 mb-1 text-xs text-mut">Input as recorded (already redacted)</p>
        <pre className="cmd max-h-80 overflow-auto text-xs">{input}</pre>
      </div>
    </div>
  )
}
