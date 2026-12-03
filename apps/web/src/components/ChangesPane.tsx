import clsx from "clsx"
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { clock } from "../lib/format"
import { structuredPatch } from "diff"
import { DiffView } from "./CodeViews"
import { DiffLineText } from "./DiffLineText"
import { ImageDiff, isImage } from "./ImageDiff"
import { patchLines } from "../lib/wordDiff"
import { MoreLines, shownLines } from "./MoreLines"
import { REVIEW_PROMPT } from "./ReviewCard"
import { askForGuide } from "./ReviewGuide"
import { composeIn } from "../lib/compose"
import { describeDecision } from "../lib/decision"
import { moveBetweenHunks, narrate } from "../lib/narrate"
import { editsOn, linesOf, originOf } from "../lib/hunkOrigin"
import { commentKey, reviewMessage, type ReviewComment } from "../lib/reviewComments"
import { isViewed, readViewed, setViewed } from "../lib/viewed"
import { findInDiffs } from "../lib/diffFind"
import { api } from "../lib/api"

/** One change in a file (as packages/shared/src/node/checkpoint.ts counts them). */
interface Hunk {
  beforeStart: number
  beforeLines: number
  afterStart: number
  afterLines: number
}
import { send, useStore } from "../store"

/** D-056: the lockfiles Codehouse reads for an SBOM (as packages/policy/src/lockfiles.ts names them). */
const LOCKFILE =
  /(^|[\\/])(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|cargo\.lock|poetry\.lock|uv\.lock|go\.sum|composer\.lock|packages\.lock\.json|pipfile\.lock|gemfile\.lock)$/i

/** D-039: a changed requirement and what it is linked to. */
interface Impact {
  id: string
  title: string
  code: string[]
  tests: string[]
  adrs: string[]
}

/** D-050: a draft threat model entry, as apps/host/src/threat-delta.ts gives it. */
interface Draft {
  kind: string
  where: string
  what: string
  markdown: string
}

/** D-071: an upgrade's pack, as the Host gathers it. */
interface UpgradePackView {
  upgrades: Array<{ name: string; from: string; to: string }>
  added: Array<{ name: string }>
  removed: Array<{ name: string }>
  tests: Array<{ command: string; result: string }>
  admission: Array<{ dependency: string; check: string; outcome: "deny" | "escalate"; reason: string }>
  complete: boolean
  missing: string[]
}

/** D-012: what a fuzz pass found, as the Host reports it. */
interface FuzzReport {
  targets: Array<{ file: string; fn: string }>
  findings: Array<{ file: string; fn: string; kind: "crash" | "memory" | "hang"; error: string; written?: string }>
  calls: number
  refused?: string
}

/** D-034: a hunk neither the plan nor a requirement accounts for. */
interface Untraced {
  file: string
  hunk: number
  reason: string
}

/** D-028: one hunk's origin, as apps/host/src/provenance-graph.ts gives it. */
interface Origin {
  file: string
  hunk: number
  call?: { seq: number; tool: string; file: string; sources: Array<{ seq: number; tool: string; what: string; injected?: true; outside?: true }> }
}

/** D-004: a mutation run's report, as apps/host/src/mutation.ts gives it. */
interface MutationReport {
  tool: string
  detected?: "stryker-js" | "stryker-net"
  mutants: number
  killed: number
  survived: Array<{ file: string; line: number; original: string; mutated: string }>
  score?: number
  threshold?: number
  passed?: boolean
  aborted?: string
}

/** D-062: one finding of the local analysis, as apps/host/src/sast.ts gives it. */
interface Finding {
  file: string
  line: number
  kind: string
  severity: "Severe" | "High"
  title: string
}

interface Checkpoint {
  ref: string
  createdAt: string
  label: string
}
interface FileChange {
  path: string
  change: "added" | "modified" | "deleted"
  added: number
  removed: number
  binary: boolean
  diff: string
}
interface Changes {
  checkpoints: Checkpoint[]
  since?: Checkpoint
  files?: FileChange[]
  truncated?: boolean
}

/**
 * T-074 (t3code review, O31): Commit, Commit and push, and Open a pull request put a request in the prompt box for you
 * to send. Claude writes the message from the changes and the repository's conventions and runs the commands itself,
 * so each goes through the Approver like any other call: a push or gh pr create asks you in Manual mode (rule
 * git-remote), and Extreme approval follows its own rules.
 */
export const SHIP_PROMPTS = {
  commit:
    "Commit the changes in this folder. Look at git log first and write the message the way this repository does. Do not push.",
  push: "Commit the changes in this folder with a message written the way this repository does (look at git log first), then push the branch.",
  pr: "Commit the changes in this folder with a message written the way this repository does (look at git log first), push the branch, and open a pull request with gh pr create, with a title and description written from the changes. Tell me its address.",
} as const
const SHIP_LABELS = { commit: "Commit...", push: "Commit and push...", pr: "Open a pull request..." } as const

const KIND: Record<FileChange["change"], string> = {
  added: "Made",
  modified: "Changed",
  deleted: "Removed",
}

/** Comments on changes, kept while the pane is open, by commentKey. */
type Comments = Record<string, ReviewComment>

/**
 * What a session changed, file by file, since one of its checkpoints (its first unless you choose another), with
 * the diff of each and Undo. Undo puts a file back as it was then; a checkpoint is saved first, so an undo can
 * itself be undone from an earlier point in this list. Each change says which decision allowed the edit that made
 * it, and can take a comment; the comments from every file go to the prompt box together (G13).
 */
export function ChangesPane({ sessionId, cwd }: { sessionId: string; cwd: string }) {
  const seq = useStore((s) => s.transcripts[sessionId]?.seq ?? 0)
  const [data, setData] = useState<Changes>()
  const [ref, setRef] = useState<string>()
  const [error, setError] = useState<string>()
  const [open, setOpen] = useState<Record<string, boolean>>({})
  // T-077: files you marked as viewed, kept per session; a file changed since comes back unmarked.
  const [viewed, setViewedState] = useState(() => readViewed(sessionId))
  // T-062: find across every changed file, folded ones included.
  const [find, setFind] = useState("")
  useEffect(() => setViewedState(readViewed(sessionId)), [sessionId])
  const [confirm, setConfirm] = useState<string[]>()
  const [busy, setBusy] = useState(false)
  const [comments, setComments] = useState<Comments>({})
  const said = Object.values(comments).filter((c) => c.text.trim())

  const [findings, setFindings] = useState<Finding[]>([])
  // D-066 and D-006: changed files nothing tests, and what replaying their captured behaviour found.
  const [untested, setUntested] = useState<string[]>([])
  const [untraced, setUntraced] = useState<Untraced[]>([])
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [impacts, setImpacts] = useState<Impact[]>([])
  const [behaviour, setBehaviour] = useState<Record<string, { cases: number; deltas?: string[] }>>({})
  const [capturing, setCapturing] = useState<string>()
  // D-028: where each file's hunks came from, by file.
  const [origins, setOrigins] = useState<Record<string, Origin[]>>({})
  // D-004: the last mutation run's report, and whether one is running.
  const [mutation, setMutation] = useState<MutationReport>()
  const [mutating, setMutating] = useState(false)
  // D-071: the upgrade's evidence.
  const [upgrade, setUpgrade] = useState<UpgradePackView>()
  // D-012: the last fuzz pass.
  const [fuzzing, setFuzzing] = useState(false)
  const [fuzz, setFuzz] = useState<FuzzReport>()
  const load = useCallback(async () => {
    const r = await send({ type: "changes", sessionId, ...(ref ? { ref } : {}) })
    if (!r.ok) {
      setError(r.error?.message ?? "The changes could not be read")
      return
    }
    setError(undefined)
    setData(r.data as Changes)
    // D-062: what the local analysis finds on the changed lines. A failure only leaves the list empty.
    const f = await send({ type: "change_findings", sessionId, ...(ref ? { ref } : {}) })
    setFindings(f.ok ? ((f.data as { findings?: Finding[] } | undefined)?.findings ?? []) : [])
    setUntested(f.ok ? ((f.data as { untested?: string[] } | undefined)?.untested ?? []) : [])
    // D-034: hunks neither the plan nor a requirement accounts for.
    const sc = await send({ type: "scope", sessionId, ...(ref ? { ref } : {}) })
    setUntraced(sc.ok ? ((sc.data as { unrequested?: Untraced[] } | undefined)?.unrequested ?? []) : [])
    // D-050: draft threat model entries for what the change adds.
    const td = await send({ type: "threat_delta", sessionId, ...(ref ? { ref } : {}) })
    setDrafts(td.ok ? ((td.data as { drafts?: Draft[] } | undefined)?.drafts ?? []) : [])
    // D-039: what a changed requirement is linked to.
    const ri = await send({ type: "requirement_impact", sessionId, ...(ref ? { ref } : {}) })
    setImpacts(ri.ok ? ((ri.data as { impacts?: Impact[] } | undefined)?.impacts ?? []) : [])
  }, [sessionId, ref])

  // Read again when Claude finishes something, a second after the transcript settles.
  useEffect(() => {
    const t = setTimeout(() => void load(), seq ? 1000 : 0)
    return () => clearTimeout(t)
  }, [load, seq])

  async function undo(paths: string[]) {
    if (!data?.since) return
    setBusy(true)
    const r = await send({
      type: "undo_files",
      sessionId,
      ref: data.since.ref,
      paths,
      confirm: true,
    })
    setBusy(false)
    setConfirm(undefined)
    if (!r.ok) {
      toast.error(r.error?.message ?? "Nothing was undone", { id: "changes" })
      return
    }
    toast(
      paths.length === 1
        ? `Put back ${paths[0]} as it was at ${clock(data.since.createdAt)}.`
        : `Put back ${paths.length} files as they were at ${clock(data.since.createdAt)}.`,
      { id: "changes" },
    )
    await load()
  }

  if (error)
    return (
      <p role="alert" className="m-0 text-[13.5px]">
        {error}
      </p>
    )
  if (!data) return <p className="m-0 text-mut">Reading the changes…</p>
  if (!data.since)
    return (
      <p className="m-0 text-[13.5px] text-mut">
        No checkpoint yet. Codehouse saves one before Claude&apos;s first edit, and what changed
        since shows here.
      </p>
    )

  const files = data.files ?? []
  const since = data.since
  return (
    <div className="grid content-start gap-3">
      <label className="grid gap-1 text-[13px]">
        <span className="text-mut">Changes since</span>
        <select className="field" value={data.since.ref} onChange={(e) => setRef(e.target.value)}>
          {data.checkpoints.map((c) => (
            <option key={c.ref} value={c.ref}>
              {clock(c.createdAt)}, {c.label}
            </option>
          ))}
        </select>
      </label>

      {files.length === 0 ? (
        <p className="m-0 text-[13.5px] text-mut">Nothing has changed since then.</p>
      ) : (
        <>
          {findings.length ? (
            <section aria-label="Findings" className="panel grid gap-1.5 p-2.5">
              <h3 className="m-0 text-[13.5px] font-semibold">
                {findings.length === 1 ? "1 thing to look at" : `${findings.length} things to look at`} in the changed lines
              </h3>
              <ul className="m-0 grid list-none gap-1 p-0 text-[13px]">
                {findings.map((x) => (
                  <li key={`${x.file}:${x.line}:${x.kind}`} className="grid grid-cols-[auto_1fr] gap-2">
                    <span className={clsx("sign font-semibold", x.severity === "Severe" ? "text-sev" : "text-warn")}>
                      {x.severity}
                    </span>
                    <span className="[overflow-wrap:anywhere]">
                      {x.title}, <span className="mono">{x.file}</span> line {x.line}
                    </span>
                  </li>
                ))}
              </ul>
              {findings.some((x) => x.severity === "Severe") ? (
                <p className="m-0 text-[12.5px] text-mut">A commit of a Severe one waits for you, even in Max approval.</p>
              ) : null}
            </section>
          ) : null}
          {impacts.length ? (
            <section aria-label="Requirement changes" className="panel grid gap-1.5 p-2.5 text-[13px]">
              <h3 className="m-0 text-[13.5px] font-semibold">
                {impacts.length === 1 ? "A requirement changed" : `${impacts.length} requirements changed`}: what they are linked to
              </h3>
              <ul className="m-0 grid list-none gap-1.5 p-0">
                {impacts.map((r) => (
                  <li key={r.id} className="grid gap-0.5">
                    <span>
                      <strong className="mono">{r.id}</strong> {r.title}
                    </span>
                    <span className="text-mut">Code: {r.code.length ? <span className="mono">{r.code.join(", ")}</span> : "none linked"}</span>
                    <span className="text-mut">Tests: {r.tests.length ? <span className="mono">{r.tests.join(", ")}</span> : "none"}</span>
                    <span className="text-mut">Decisions: {r.adrs.length ? <span className="mono">{r.adrs.join(", ")}</span> : "none"}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {drafts.length ? (
            <section aria-label="Threat model drafts" className="panel grid gap-1.5 p-2.5 text-[13px]">
              <div className="flex items-center gap-2">
                <h3 className="m-0 text-[13.5px] font-semibold">
                  {drafts.length === 1 ? "1 thing" : `${drafts.length} things`} for the threat model
                </h3>
                <button
                  type="button"
                  className="btn ml-auto !min-h-6 !px-2 !text-[12px]"
                  onClick={() => void navigator.clipboard.writeText(drafts.map((d) => d.markdown).join("\n")).then(() => toast("Copied the drafts"))}
                >
                  Copy the drafts
                </button>
              </div>
              <ul className="m-0 grid list-none gap-1 p-0">
                {drafts.map((d) => (
                  <li key={`${d.kind}:${d.where}:${d.what}`}>
                    New {d.kind}: <span className="mono">{d.what}</span> <span className="text-mut">({d.where})</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {untraced.length ? (
            <section aria-label="Not asked for" className="panel grid gap-1.5 p-2.5 text-[13px]">
              <h3 className="m-0 text-[13.5px] font-semibold">
                {untraced.length === 1 ? "1 change" : `${untraced.length} changes`} the plan and the requirements do not account for
              </h3>
              <ul className="m-0 grid list-none gap-1 p-0">
                {untraced.map((u) => (
                  <li key={`${u.file}:${u.hunk}`}>
                    Change {u.hunk + 1} in <span className="mono">{u.file}</span>: {u.reason}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {untested.length ? (
            <section aria-label="Untested files" className="panel grid gap-1.5 p-2.5 text-[13px]">
              <h3 className="m-0 text-[13.5px] font-semibold">Nothing in the tests names {untested.length === 1 ? "this file" : "these files"}</h3>
              <p className="m-0 text-mut">
                Capture behaviour records what the file did before this change, with generated inputs, in a copy of the project. Compare with now replays them on the file as it is and says what changed.
              </p>
              <ul className="m-0 grid list-none gap-2 p-0">
                {untested.map((p) => (
                  <li key={p} className="grid gap-1">
                    <span className="mono [overflow-wrap:anywhere]">{p}</span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn !min-h-7"
                        disabled={capturing !== undefined}
                        onClick={async () => {
                          setCapturing(p)
                          const r = await send({ type: "characterise", sessionId, file: p, ref: since.ref })
                          setCapturing(undefined)
                          if (!r.ok) return void toast.error(r.error?.message ?? "It could not be captured")
                          setBehaviour((b) => ({ ...b, [p]: { cases: (r.data as { cases: number }).cases } }))
                        }}
                      >
                        {capturing === p ? "Capturing…" : "Capture behaviour"}
                      </button>
                      {behaviour[p] ? (
                        <button
                          type="button"
                          className="btn !min-h-7"
                          disabled={capturing !== undefined}
                          onClick={async () => {
                            setCapturing(p)
                            const r = await send({ type: "behaviour_diff", sessionId, file: p })
                            setCapturing(undefined)
                            if (!r.ok) return void toast.error(r.error?.message ?? "It could not be replayed")
                            const d = r.data as { cases: number; deltas: Array<{ words: string }> }
                            setBehaviour((b) => ({ ...b, [p]: { cases: d.cases, deltas: d.deltas.map((x) => x.words) } }))
                          }}
                        >
                          Compare with now
                        </button>
                      ) : null}
                    </div>
                    {behaviour[p] ? (
                      <p className="m-0 text-mut">
                        {behaviour[p]!.deltas === undefined
                          ? `${behaviour[p]!.cases} cases captured, and they replay the same.`
                          : behaviour[p]!.deltas!.length === 0
                            ? `All ${behaviour[p]!.cases} cases behave as before.`
                            : `${behaviour[p]!.deltas!.length} of ${behaviour[p]!.cases} cases behave differently:`}
                      </p>
                    ) : null}
                    {behaviour[p]?.deltas?.length ? (
                      <ul className="m-0 grid list-none gap-1 p-0">
                        {behaviour[p]!.deltas!.map((w) => (
                          <li key={w} className="mono [overflow-wrap:anywhere]">
                            {w}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <CommitPicker sessionId={sessionId} />
          {files.length > 1 ? <FindInChanges files={files} query={find} onQuery={setFind} onOpen={(p) => setOpen((o) => ({ ...o, [p]: true }))} /> : null}
          {files.length > 1 ? (
            <p className="m-0 text-[12.5px] text-mut" aria-live="polite">
              {files.filter((f) => isViewed(viewed, f)).length} of {files.length} files viewed
            </p>
          ) : null}
          <ul className="m-0 grid list-none gap-1 p-0" aria-label="Changed files">
            {files.map((f) => (
              <li key={f.path} className="panel overflow-hidden">
                <div className="flex items-center gap-2 px-2.5 py-1.5">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 cursor-pointer items-baseline gap-2 border-0 bg-transparent p-0 text-left"
                    aria-expanded={open[f.path] === true}
                    onClick={() => setOpen((o) => ({ ...o, [f.path]: !o[f.path] }))}
                  >
                    <span
                      className={clsx(
                        "sign shrink-0 text-[12px] font-semibold",
                        f.change === "deleted"
                          ? "text-sev"
                          : f.change === "added"
                            ? "text-ok"
                            : "text-mut",
                      )}
                    >
                      {KIND[f.change]}
                    </span>
                    <span className="mono min-w-0 truncate text-[13px]">{f.path}</span>
                    <span className="mono shrink-0 text-[12px] text-mut">
                      {f.binary ? "binary" : `+${f.added} -${f.removed}`}
                    </span>
                  </button>
                  <label className="flex shrink-0 items-center gap-1 text-[12.5px] text-mut">
                    <input
                      type="checkbox"
                      aria-label={`Viewed ${f.path}`}
                      checked={isViewed(viewed, f)}
                      onChange={(e) => {
                        const on = e.target.checked
                        setViewedState((v) => setViewed(sessionId, v, f.path, on ? f.diff : undefined))
                        // A file you have seen folds away, as on a review site.
                        if (on) setOpen((o) => ({ ...o, [f.path]: false }))
                      }}
                    />
                    Viewed
                  </label>
                  <button
                    type="button"
                    className="btn !min-h-7 !px-2 !text-[12.5px]"
                    disabled={busy}
                    onClick={() => setConfirm([f.path])}
                  >
                    Undo
                  </button>
                  {/* D-007: lock a test as it now is; a session then changes it only with you. */}
                  {f.change !== "deleted" ? (
                    <button
                      type="button"
                      className="btn !min-h-7 !px-2 !text-[12.5px]"
                      disabled={busy}
                      onClick={() =>
                        void send({ type: "lock_test", sessionId, path: f.path }).then((r) =>
                          r.ok
                            ? toast(`${f.path} is locked: a session changes it only with you`)
                            : toast.error(r.error?.message ?? "It could not be locked"),
                        )
                      }
                    >
                      Lock
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn !min-h-7 !px-2 !text-[12.5px]"
                    onClick={() =>
                      void send({ type: "provenance_graph", sessionId, file: f.path, ref: since.ref }).then((r) =>
                        r.ok
                          ? setOrigins((o) => ({ ...o, [f.path]: (r.data as { hunks: Origin[] }).hunks }))
                          : toast.error(r.error?.message ?? "It could not be traced"),
                      )
                    }
                  >
                    Where it came from
                  </button>
                </div>
                {origins[f.path] ? (
                  <ul aria-label={`Where ${f.path} came from`} className="m-0 grid list-none gap-1.5 border-t border-line p-2.5 text-[12.5px]">
                    {origins[f.path]!.map((h) => (
                      <li key={h.hunk} className="grid gap-0.5">
                        <span>
                          Change {h.hunk + 1}: {h.call ? `made by ${h.call.tool} at record ${h.call.seq}` : "not made by an edit the session recorded"}
                          {h.call?.sources.some((s) => s.injected) ? <strong className="text-sev">, after reading something that held what looks like prompt injection</strong> : null}
                        </span>
                        {h.call?.sources.length ? (
                          <span className="text-mut">
                            Read before it:{" "}
                            {h.call.sources.slice(0, 6).map((s, i) => (
                              <span key={s.seq} className={s.injected ? "font-semibold text-sev" : s.outside ? "text-warn" : ""}>
                                {i ? "; " : ""}
                                <span className="mono">{s.what}</span>
                                {s.injected ? " (held injected text)" : s.outside ? " (not the project's own words)" : ""}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {open[f.path] ? (
                  f.binary && isImage(f.path) ? (
                    // E-038: a changed image as images.
                    <ImageDiff sessionId={sessionId} at={since.ref} path={f.path} />
                  ) : f.binary ? (
                    <DiffText text={f.diff} />
                  ) : (
                    <FileDiff
                      sessionId={sessionId}
                      cwd={cwd}
                      at={since.ref}
                      file={f}
                      onUndone={() => void load()}
                      comments={comments}
                      setComments={setComments}
                    />
                  )
                ) : null}
              </li>
            ))}
          </ul>
          {data.truncated ? (
            <p className="m-0 text-[12.5px] text-mut">
              Some diffs are cut short because they are long. The files themselves are complete.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {said.length ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    composeIn(sessionId, reviewMessage(said), { kind: "diff", label: `${said.length} note${said.length === 1 ? "" : "s"} on the changes` })
                    setComments({})
                    toast(
                      `${said.length === 1 ? "Your comment is" : `Your ${said.length} comments are`} in the prompt box. Read and send.`,
                      { id: "changes" },
                    )
                  }}
                >
                  {said.length === 1
                    ? "Put 1 comment in the prompt box"
                    : `Put ${said.length} comments in the prompt box`}
                </button>
                <button type="button" className="btn" onClick={() => setComments({})}>
                  Clear the comments
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="btn"
              onClick={() => {
                composeIn(sessionId, REVIEW_PROMPT)
                toast("A review request is in the prompt box. Send it when ready.", {
                  id: "changes",
                })
              }}
            >
              Ask for a review
            </button>
            {/* T-076: a guide to the change, written by a side session in Plan mode. */}
            <button type="button" className="btn" onClick={() => void askForGuide(sessionId)}>
              Review guide...
            </button>
            {/* T-074: ready-made requests; Claude runs the commands, each through the Approver as usual. */}
            {(["commit", "push", "pr"] as const).map((k) => (
              <button
                key={k}
                type="button"
                className="btn"
                onClick={() => {
                  composeIn(sessionId, SHIP_PROMPTS[k])
                  toast("The request is in the prompt box. Send it when ready.", { id: "changes" })
                }}
              >
                {SHIP_LABELS[k]}
              </button>
            ))}
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => setConfirm(files.map((f) => f.path))}
            >
              Undo all of these
            </button>
            <button
              type="button"
              className="btn"
              disabled={mutating}
              onClick={async () => {
                setMutating(true)
                const r = await send({ type: "mutation_run", sessionId, ref: since.ref })
                setMutating(false)
                if (!r.ok) return void toast.error(r.error?.message ?? "The tests could not be tested")
                setMutation(r.data as MutationReport)
              }}
            >
              {mutating ? "Testing the tests…" : "Test the tests"}
            </button>
            {/* D-012: the changed parsing functions, fuzzed for a minute at most. */}
            <button
              type="button"
              className="btn"
              disabled={fuzzing}
              onClick={async () => {
                setFuzzing(true)
                const r = await send({ type: "fuzz_run", sessionId, ref: since.ref })
                setFuzzing(false)
                if (!r.ok) return void toast.error(r.error?.message ?? "The fuzz pass could not run")
                setFuzz(r.data as FuzzReport)
              }}
            >
              {fuzzing ? "Fuzzing…" : "Fuzz the parsers"}
            </button>
            {files.some((f) => LOCKFILE.test(f.path)) ? (
              <button
                type="button"
                className="btn"
                onClick={() =>
                  void send({ type: "change_sbom", sessionId, ref: since.ref }).then((r) => {
                    if (!r.ok) return void toast.error(r.error?.message ?? "The SBOM could not be made")
                    const blob = new Blob([JSON.stringify((r.data as { bom: unknown }).bom, null, 2)], {
                      type: "application/vnd.cyclonedx+json",
                    })
                    const a = document.createElement("a")
                    a.href = URL.createObjectURL(blob)
                    a.download = "dependency-changes.cdx.json"
                    a.click()
                    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
                  })
                }
              >
                Download the SBOM of these changes
              </button>
            ) : null}
            {files.some((f) => LOCKFILE.test(f.path)) ? (
              // D-071: one pack for the upgrade: tests after it, the SBOM delta and the admission checks.
              <button
                type="button"
                className="btn"
                onClick={() =>
                  void send({ type: "upgrade_pack", sessionId, ref: since.ref }).then((r) =>
                    r.ok ? setUpgrade(r.data as UpgradePackView) : toast.error(r.error?.message ?? "The upgrade could not be gathered"),
                  )
                }
              >
                Upgrade evidence
              </button>
            ) : null}
          </div>
        </>
      )}

      {upgrade ? (
        <section aria-label="Upgrade evidence" className="panel grid gap-1.5 p-2.5 text-[13px]">
          <h3 className="m-0 text-[13.5px] font-semibold">
            {upgrade.complete ? "The upgrade's evidence is complete." : `Not complete: ${upgrade.missing.join("; ")}.`}
          </h3>
          {upgrade.upgrades.length ? (
            <p className="m-0">
              Upgraded: {upgrade.upgrades.slice(0, 12).map((u) => `${u.name} ${u.from} to ${u.to}`).join(", ")}
              {upgrade.upgrades.length > 12 ? `, and ${upgrade.upgrades.length - 12} more` : ""}.
            </p>
          ) : null}
          {upgrade.added.length || upgrade.removed.length ? (
            <p className="m-0 text-mut">
              {upgrade.added.length} added, {upgrade.removed.length} removed.
            </p>
          ) : null}
          <p className="m-0">
            Tests after the change: {upgrade.tests.length ? upgrade.tests.map((t) => `${t.command} (${t.result})`).join(", ") : "none run"}.
          </p>
          {upgrade.admission.length ? (
            <ul className="m-0 grid gap-0.5 pl-5" aria-label="Admission checks">
              {upgrade.admission.map((x, i) => (
                <li key={i} className={x.outcome === "deny" ? "text-sev" : undefined}>
                  {x.check}, {x.dependency}: {x.reason}
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-mut">No admission check found anything.</p>
          )}
        </section>
      ) : null}
      {fuzz ? (
        <section aria-label="Fuzz pass" className="panel grid gap-1.5 p-2.5 text-[13px]">
          <h3 className="m-0 text-[13.5px] font-semibold">
            {fuzz.refused
              ? `Not run: ${fuzz.refused}.`
              : fuzz.targets.length === 0
                ? "No changed parsing function to fuzz (an exported parse, decode, tokenise, lex or deserialise in a changed JavaScript or TypeScript file)."
                : fuzz.findings.length === 0
                  ? `Nothing found in ${fuzz.calls.toLocaleString("en-GB")} calls to ${fuzz.targets.length} parsing function${fuzz.targets.length === 1 ? "" : "s"}.`
                  : `${fuzz.findings.length} finding${fuzz.findings.length === 1 ? "" : "s"} in ${fuzz.calls.toLocaleString("en-GB")} calls; each input is offered to pin as a test.`}
          </h3>
          {fuzz.findings.length ? (
            <ul className="m-0 grid gap-0.5 pl-5">
              {fuzz.findings.map((x) => (
                <li key={`${x.file}:${x.fn}`}>
                  <span className="mono">{x.fn}</span> in <span className="mono">{x.file}</span>: {x.kind === "crash" ? x.error : x.kind === "memory" ? "ran out of memory" : "hung"}
                  {x.written ? <span className="text-mut">, input in <span className="mono">{x.written}</span></span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      {mutation ? (
        <section aria-label="Mutation run" className="panel grid gap-1.5 p-2.5 text-[13px]">
          <h3 className="m-0 text-[13.5px] font-semibold">
            {mutation.aborted
              ? `Stopped: ${mutation.aborted}.`
              : mutation.mutants === 0
                ? "Nothing to mutate in the changed lines."
                : `${mutation.killed} of ${mutation.mutants} small changes to the new lines were caught by the tests (${mutation.score}%)${mutation.threshold !== undefined ? (mutation.passed ? `, at or above this project's ${mutation.threshold}%` : `, below this project's ${mutation.threshold}%`) : ""}.`}
          </h3>
          {mutation.detected ? (
            <p className="m-0 text-mut">This project has {mutation.detected === "stryker-js" ? "StrykerJS" : "Stryker.NET"}; this run used Codehouse's own mutator on the changed lines only.</p>
          ) : null}
          {mutation.survived.length ? (
            <ul className="m-0 grid list-none gap-1.5 p-0">
              {mutation.survived.map((s) => (
                <li key={`${s.file}:${s.line}:${s.mutated}`} className="grid gap-1">
                  <span>
                    Not caught: <span className="mono">{s.file}</span> line {s.line}, <span className="mono">{s.original}</span> to <span className="mono">{s.mutated}</span>
                  </span>
                  <button
                    type="button"
                    className="btn justify-self-start !min-h-7"
                    onClick={async () => {
                      const r = await send({ type: "mutant_task", sessionId, survivor: s })
                      if (!r.ok) return void toast.error(r.error?.message ?? "The task could not be started")
                      toast("Claude is writing a test for it. Only test files may change without asking you.", { id: "changes" })
                    }}
                  >
                    Write a test that catches it
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      {confirm ? (
        <div role="group" aria-label="Confirm undo" className="panel grid gap-2 p-3">
          <p className="m-0 text-[13.5px]">
            Put{" "}
            {confirm.length === 1 ? (
              <span className="mono">{confirm[0]}</span>
            ) : (
              `${confirm.length} files`
            )}{" "}
            back as {confirm.length === 1 ? "it was" : "they were"} at {clock(data.since.createdAt)}
            ? Codehouse saves a checkpoint first, so you can go back to now.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void undo(confirm)}
            >
              {confirm.length === 1 ? "Undo this file" : "Undo them all"}
            </button>
            <button type="button" className="btn" onClick={() => setConfirm(undefined)} autoFocus>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/**
 * A changed file before and after in the diff view (B11), read from the checkpoint and from disk. The plain diff stays
 * when the two sides cannot be read (a very large file).
 */
function FileDiff({
  sessionId,
  cwd,
  at,
  file,
  onUndone,
  comments,
  setComments,
}: {
  sessionId: string
  cwd: string
  at: string
  file: FileChange
  onUndone: () => void
  comments: Comments
  setComments: (f: (c: Comments) => Comments) => void
}) {
  const [sides, setSides] = useState<{ before?: string; after?: string }>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let gone = false
    void send({ type: "change_versions", sessionId, ref: at, path: file.path }).then((r) => {
      if (gone) return
      if (r.ok && r.data) setSides(r.data as { before?: string; after?: string })
      else setFailed(true)
    })
    return () => {
      gone = true
    }
  }, [sessionId, at, file.path, file.diff])
  if (failed) return <DiffText text={file.diff} />
  if (!sides)
    return (
      <p className="m-0 border-t border-line px-2.5 py-2 text-[12.5px] text-mut">Reading it…</p>
    )
  return (
    <div className="border-t border-line p-2">
      <DiffView path={file.path} before={sides.before ?? ""} after={sides.after ?? ""} />
      {file.change === "modified" && sides.before !== undefined && sides.after !== undefined ? (
        <ChangeList
          sessionId={sessionId}
          cwd={cwd}
          at={at}
          path={file.path}
          before={sides.before}
          after={sides.after}
          onUndone={onUndone}
          comments={comments}
          setComments={setComments}
        />
      ) : null}
    </div>
  )
}

/** One change, in words: where it is in the file as it is now, and what kind. */
export function changeWords(h: Hunk): string {
  const lines = (n: number) => (n === 1 ? "1 line" : `${n} lines`)
  const at = (start: number, n: number) =>
    n === 1 ? `line ${start}` : `lines ${start} to ${start + n - 1}`
  if (h.beforeLines === 0)
    return `Added ${lines(h.afterLines)} at ${at(h.afterStart, h.afterLines)}`
  if (h.afterLines === 0) return `Removed ${lines(h.beforeLines)} before line ${h.afterStart}`
  return `Changed ${at(h.afterStart, h.afterLines)} (was ${lines(h.beforeLines)})`
}

/** The changes in a file, the same way the Host counts them (diff, no context lines). */
export function changesIn(before: string, after: string): Hunk[] {
  return structuredPatch("a", "b", before, after, "", "", { context: 0 }).hunks.map((h) => ({
    beforeStart: h.oldStart,
    beforeLines: h.oldLines,
    afterStart: h.newStart,
    afterLines: h.newLines,
  }))
}

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

/**
 * Each change in a changed file: which decision allowed the edit that made it, a comment, and (when the file has more
 * than one) Undo this change (B12). Undo asks first; the Host puts back only that change, and only if the file is
 * still as shown, after a safety checkpoint, and records it.
 */
function ChangeList({
  sessionId,
  cwd,
  at,
  path,
  before,
  after,
  onUndone,
  comments,
  setComments,
}: {
  sessionId: string
  cwd: string
  at: string
  path: string
  before: string
  after: string
  onUndone: () => void
  comments: Comments
  setComments: (f: (c: Comments) => Comments) => void
}) {
  const hunks = changesIn(before, after)
  const [asking, setAsking] = useState<number>()
  const [writing, setWriting] = useState<number>()
  const [busy, setBusy] = useState(false)
  const items = useStore((s) => s.transcripts[sessionId]?.items)
  const decisions = useStore((s) => s.decisions)
  const edits = editsOn(items ?? [], path, cwd)
  const whose = (h: Hunk) => {
    const origin = originOf(
      edits,
      linesOf(after, h.afterStart, h.afterLines),
      linesOf(before, h.beforeStart, h.beforeLines),
    )
    if (!origin) return "Not from an edit Claude made in this session: a command, or you."
    const d = decisions[origin.toolUseId]
    return d ? `${origin.name}: ${describeDecision(d).line}` : `Made by Claude's ${origin.name}.`
  }
  // D-091: the risk of the decision that allowed the edit behind a change, for its narration.
  const riskOf = (h: Hunk): number | undefined => {
    const origin = originOf(edits, linesOf(after, h.afterStart, h.afterLines), linesOf(before, h.beforeStart, h.beforeLines))
    return origin ? decisions[origin.toolUseId]?.risk : undefined
  }
  const quoteOf = (h: Hunk) =>
    h.afterLines
      ? linesOf(after, h.afterStart, h.afterLines)
      : linesOf(before, h.beforeStart, h.beforeLines)
  const setText = (h: Hunk, text: string) =>
    setComments((c) => ({
      ...c,
      [commentKey(path, h.afterStart)]: { path, where: changeWords(h), quote: quoteOf(h), text },
    }))
  if (!hunks.length) return null
  const undo = async (i: number) => {
    setBusy(true)
    const r = await send({
      type: "undo_change",
      sessionId,
      ref: at,
      path,
      hunk: i,
      afterHash: await sha256(after),
      confirm: true,
    })
    setBusy(false)
    setAsking(undefined)
    if (!r.ok) {
      toast.error(r.error?.message ?? "Nothing was undone", { id: "changes" })
      return
    }
    toast(`Put back one change in ${path}.`, { id: "changes" })
    onUndone()
  }
  return (
    <section aria-label={`Changes in ${path}`} className="mt-2 grid gap-1">
      <ol className="m-0 grid list-none gap-1 p-0">
        {hunks.map((h, i) => {
          const comment = comments[commentKey(path, h.afterStart)]?.text ?? ""
          return (
            <li
              key={i}
              data-hunk={i}
              tabIndex={0}
              aria-label={narrate(path, h, i, hunks.length, riskOf(h))}
              onKeyDown={moveBetweenHunks}
              className="grid gap-1 text-[13px] focus-visible:outline focus-visible:outline-2"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span>{changeWords(h)}</span>
                {writing !== i ? (
                  <button
                    type="button"
                    className="btn !min-h-7 !px-2 !text-[12.5px]"
                    aria-label={`${comment ? "Change the comment on" : "Comment on"}: ${changeWords(h)}`}
                    onClick={() => setWriting(i)}
                  >
                    {comment ? "Comment (1)" : "Comment"}
                  </button>
                ) : null}
                {hunks.length < 2 ? null : asking === i ? (
                  <span
                    role="group"
                    aria-label="Confirm undoing this change"
                    className="flex items-center gap-2"
                  >
                    <span className="text-mut">
                      Put it back as it was? A checkpoint is saved first.
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary !min-h-7"
                      disabled={busy}
                      onClick={() => void undo(i)}
                    >
                      Undo this change
                    </button>
                    <button
                      type="button"
                      className="btn !min-h-7"
                      onClick={() => setAsking(undefined)}
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn !min-h-7 !px-2 !text-[12.5px]"
                    aria-label={`Undo: ${changeWords(h)}`}
                    onClick={() => setAsking(i)}
                  >
                    Undo…
                  </button>
                )}
              </span>
              <span className="text-[12.5px] text-mut">{whose(h)}</span>
              {writing === i ? (
                <span className="grid gap-1">
                  <textarea
                    className="field min-h-14 text-[13px]"
                    aria-label={`Your comment on: ${changeWords(h)}`}
                    value={comment}
                    autoFocus
                    onChange={(e) => setText(h, e.target.value)}
                  />
                  <span>
                    <button
                      type="button"
                      className="btn !min-h-7"
                      onClick={() => setWriting(undefined)}
                    >
                      Done
                    </button>
                  </span>
                </span>
              ) : comment ? (
                <span className="text-[12.5px]">Your comment: {comment}</span>
              ) : null}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function DiffText({ text }: { text: string }) {
  const [all, setAll] = useState(false)
  if (!text)
    return (
      <p className="m-0 border-t border-line px-2.5 py-2 text-[12.5px] text-mut">
        No text to show.
      </p>
    )
  const lines = patchLines(text)
  return (
    <pre className="m-0 max-h-80 overflow-auto border-t border-line bg-s2 py-1 text-[12px] leading-[1.5]">
      {shownLines(lines, all).map((l, i) => (
        <div
          key={i}
          className={clsx(
            "mono whitespace-pre-wrap px-2.5 [overflow-wrap:anywhere]",
            l.kind === "added" && "bg-hi",
            l.kind === "removed" && "text-sev",
            l.head && "text-mut",
          )}
        >
          {l.head ? (
            l.text || " "
          ) : (
            <>
              {l.kind === "added" ? "+" : l.kind === "removed" ? "-" : l.mark}
              <DiffLineText line={l} />
              {l.text ? null : " "}
            </>
          )}
        </div>
      ))}
      <MoreLines total={lines.length} all={all} onShow={() => setAll(true)} />
    </pre>
  )
}

/** T-062: a find box over every file of the change; each match opens its file. */
function FindInChanges({
  files,
  query,
  onQuery,
  onOpen,
}: {
  files: FileChange[]
  query: string
  onQuery: (q: string) => void
  onOpen: (path: string) => void
}) {
  const found = findInDiffs(files, query)
  return (
    <div className="grid gap-1">
      <label className="flex items-center gap-2 text-[12.5px]">
        <span className="shrink-0">Find in every file</span>
        <input
          type="search"
          className="field mono !min-h-7 min-w-0 flex-1 text-[12.5px]"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onQuery("")
          }}
        />
      </label>
      {query.trim() ? (
        <>
          <p className="m-0 text-[12.5px] text-mut" aria-live="polite">
            {found.total === 0
              ? "No changed line has that."
              : `${found.total} ${found.total === 1 ? "match" : "matches"} in ${found.files} ${found.files === 1 ? "file" : "files"}${found.total > found.matches.length ? `, the first ${found.matches.length} listed` : ""}`}
          </p>
          {found.matches.length ? (
            <ul aria-label="Matches" className="m-0 grid max-h-64 list-none gap-0.5 overflow-auto p-0">
              {found.matches.map((m, i) => (
                <li key={i}>
                  <button
                    type="button"
                    className="mono flex w-full min-w-0 cursor-pointer gap-2 border-0 bg-transparent p-0.5 text-left text-[12px] hover:bg-s2"
                    onClick={() => onOpen(m.path)}
                  >
                    <span className="shrink-0 text-mut">
                      {m.path}:{m.line}
                    </span>
                    <span className={clsx("w-2 shrink-0", m.sign === "+" ? "text-ok" : m.sign === "-" ? "text-sev" : "text-mut")}>
                      {m.sign === " " ? "" : m.sign}
                    </span>
                    <span className="min-w-0 truncate">{m.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

interface Commit {
  hash: string
  subject: string
  author: string
  date: string
  files: Array<{ path: string; diff: string }>
  truncated: boolean
}

/**
 * T-072 (t3code review, O31): look at one commit of the repository here: choose it from the latest, and see what it
 * says and each file's diff. Read only.
 */
function CommitPicker({ sessionId }: { sessionId: string }) {
  const [list, setList] = useState<Array<{ hash: string; subject: string; date: string }>>()
  const [chosen, setChosen] = useState("")
  const [commit, setCommit] = useState<Commit>()
  const [error, setError] = useState<string>()
  async function load() {
    const r = await api<{ lines: Array<{ hash?: string; subject?: string; date?: string }> }>(
      "GET",
      `/api/git/history?session=${encodeURIComponent(sessionId)}`,
    )
    if (!r.ok || !r.data) return setError(r.error ?? "The history could not be read.")
    setList(
      r.data.lines
        .filter((l) => l.hash)
        .slice(0, 50)
        .map((l) => ({ hash: l.hash!, subject: l.subject ?? "", date: l.date ?? "" })),
    )
  }
  async function choose(hash: string) {
    setChosen(hash)
    setCommit(undefined)
    setError(undefined)
    if (!hash) return
    const r = await api<Commit>("GET", `/api/git/commit?session=${encodeURIComponent(sessionId)}&hash=${encodeURIComponent(hash)}`)
    if (r.ok && r.data) setCommit(r.data)
    else setError(r.error ?? "That commit could not be read.")
  }
  if (!list)
    return (
      <button type="button" className="btn w-fit !min-h-7 !text-[12.5px]" onClick={() => void load()}>
        Look at a commit...
      </button>
    )
  return (
    <section aria-label="A commit" className="grid gap-1.5">
      <label className="flex items-center gap-2 text-[12.5px]">
        <span className="shrink-0">Commit</span>
        <select className="field mono !min-h-7 min-w-0 flex-1 text-[12.5px]" value={chosen} onChange={(e) => void choose(e.target.value)}>
          <option value="">Choose one of the latest {list.length}</option>
          {list.map((c) => (
            <option key={c.hash} value={c.hash}>
              {c.hash} {c.date} {c.subject}
            </option>
          ))}
        </select>
      </label>
      {error ? (
        <p role="alert" className="m-0 text-[12.5px] font-semibold text-sev">
          {error}
        </p>
      ) : null}
      {commit ? (
        <div className="grid gap-1">
          <p className="m-0 text-[13px]">
            <strong>{commit.subject}</strong>{" "}
            <span className="text-mut">
              {commit.author}, {commit.date}, {commit.files.length === 1 ? "1 file" : `${commit.files.length} files`}
            </span>
          </p>
          {commit.files.map((f) => (
            <details key={f.path} className="panel overflow-hidden">
              <summary className="mono cursor-pointer px-2.5 py-1.5 text-[13px]">{f.path}</summary>
              <DiffText text={f.diff} />
            </details>
          ))}
          {commit.truncated ? <p className="m-0 text-xs text-mut">The commit is large: only the start is shown.</p> : null}
        </div>
      ) : null}
    </section>
  )
}
