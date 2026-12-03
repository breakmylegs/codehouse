import type { PendingView } from "@gatehouse/shared/ws-protocol"
import clsx from "clsx"
import { useEffect, useMemo, useRef, useState } from "react"
import { GrantAll } from "./GrantAll"
import { toast } from "sonner"
import { decideFull } from "../lib/decide"
import { age, clock, commandText, riskBand } from "../lib/format"
import { splitByHighlights } from "../lib/highlight"
import { keyLabel, onMac } from "../lib/platform-mac" // Mac fork
import { useNow } from "../lib/useNow"
import { send, useStore } from "../store"
import { CopyButton } from "./CopyButton"
import { OfferView } from "./OfferView"
import { readOffer } from "../lib/offer"
import { ReadAloud } from "./ReadAloud"
import { EditDiff } from "./EditDiff"
import { editPairs } from "../lib/wordDiff"
import { ExplainDecision } from "./ExplainDecision"
import { useAllowChord } from "../lib/allow-chord"
import { useLoadPreset } from "../lib/appearance"
import { ChunkedPlan } from "./ChunkedPlan"
import { PlanReview } from "./PlanReview"
import { minutesWords, reviewEstimate } from "./ReviewLoad"
import { FileChip } from "./FileChip"
import { api } from "../lib/api"
import { attachedName } from "../lib/attachments"
import { RiskBadge } from "./RiskBadge"
import { SessionCode } from "./SessionCode"
import { hasHidden, ShowHidden } from "./ShowHidden"

const COLLAPSE_LINES = 12
const COLLAPSE_CHARS = 1500
const SEP = "\x1f"

interface RememberPreview {
  ok: boolean
  reason?: string
  preview?: string
  /** D-015: a whole site, the broadest kind of rule: typed to confirm. */
  typeToConfirm?: string
}

type Panel = "none" | "deny" | "edit" | "remember"

const PHONE_TEXT: Record<PendingView["phone"], string> = {
  none: "Phone not in use",
  held: "Phone: held for quiet hours",
  delivered: "Phone notified",
  expired: "Phone: expired",
  // E-036: you chose on the phone to decide it here.
  desk: "You chose on your phone to decide this here",
}

/** U4: the risk bands that slow Allow down: High waits a moment, Severe asks you to type "allow". */
export const HIGH_RISK = 70
export const SEVERE_RISK = 85
export const HIGH_DELAY_MS = 1000

/** G20: what a call would delete or throw away, in words: "Deletes 12 files" or "Throws away work in 3 files". */
export function effectsWords(e: {
  kind: "delete" | "discard"
  count: number
  more: boolean
}): string {
  const files = `${e.count}${e.more ? " or more" : ""} ${e.count === 1 && !e.more ? "file" : "files"}`
  if (e.kind === "discard") return `Throws away work not committed in ${files}`
  return e.count === 0 && !e.more ? "Deletes nothing that is there now" : `Deletes ${files}`
}

/** The file or folder an edit-style tool acts on, shown under Where. */
function targetPath(raw: Record<string, unknown>): string | undefined {
  for (const k of ["file_path", "notebook_path", "path"]) {
    const v = raw[k]
    if (typeof v === "string" && v) return v
  }
  return undefined
}

const isShell = (tool: string) => tool === "Bash" || tool === "PowerShell"

/** Typing in a box: letters there are words, not keys for the card. */
const typing = (t: EventTarget) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/** E-019: a monthly change, with its sign. */
function money(n: number, currency: string): string {
  const v = new Intl.NumberFormat("en-GB", { style: "currency", currency: /^[A-Z]{3}$/.test(currency) ? currency : "GBP", maximumFractionDigits: 0 }).format(Math.abs(n))
  return n > 0 ? `+${v}` : n < 0 ? `-${v}` : v
}

export function ApprovalCard({ view }: { view: PendingView }) {
  const req = view.request
  const resolved = useStore((s) => s.resolved[req.id])
  const session = useStore((s) => s.sessions[req.sessionId])
  const now = useNow()
  const root = useRef<HTMLElement>(null)
  const planBox = useRef<HTMLDivElement>(null)
  const [panel, setPanel] = useState<Panel>("none")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState<string>()
  const [expanded, setExpanded] = useState(false)
  const [confirmStop, setConfirmStop] = useState(false)
  const connected = useStore((s) => s.conn === "open")
  const [remember, setRemember] = useState<RememberPreview>()
  // C-013: how long a remembered rule lasts, where, and how many times; 30 days in this folder unless you choose.
  const [lasts, setLasts] = useState("30")
  const [where, setWhere] = useState("here")
  const [uses, setUses] = useState("")
  // D-021: when the card appeared, and when a friction asked for a deliberate approval.
  const shownAt = useRef(Date.now())
  const [friction, setFriction] = useState<number>()
  const [frictionReady, setFrictionReady] = useState(false)
  const frictionBox = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (friction === undefined) return
    setFrictionReady(false)
    frictionBox.current?.scrollIntoView?.({ block: "nearest" })
    const t = setTimeout(() => setFrictionReady(true), 2000)
    return () => clearTimeout(t)
  }, [friction])
  const [siteTyped, setSiteTyped] = useState("")
  const command = useMemo(
    () => commandText(req.toolName, view.rawInput),
    [req.toolName, view.rawInput],
  )
  const [edited, setEdited] = useState(command)
  const edits = useMemo(() => editPairs(req.toolName, view.rawInput), [req.toolName, view.rawInput])
  // U4 (C2, decided 9 Nov): gestures in proportion to risk. High waits a second before Allow can be used, so a request
  // that appears under your cursor or hands is not allowed by the click or keys meant for something else; Severe asks
  // you to type "allow" first, which a keyboard, a mouse and a screen reader can all do.
  const high = req.kind === "permission" && req.verdict.risk >= HIGH_RISK
  const severe = req.kind === "permission" && req.verdict.risk >= SEVERE_RISK
  // O57: the wait is part of "Slow down fast approvals" (Settings, Safety), off unless switched on. Severe still
  // asks you to type allow either way.
  const slow = useStore((s) => s.health?.slowFastApprovals === true)
  const wait = high && slow
  const [ready, setReady] = useState(!wait)
  // D-092: allowing High or Severe by keyboard takes two presses within two seconds.
  const chord = useAllowChord(high)
  const chunked = useLoadPreset("chunked")
  const [confirming, setConfirming] = useState<"allow" | "edited">()
  const [typed, setTyped] = useState("")

  useEffect(() => {
    setPanel("none")
    setError(undefined)
    setMessage("")
    setExpanded(false)
    setConfirmStop(false)
    setRemember(undefined)
    setEdited(command)
    setConfirming(undefined)
    setTyped("")
  }, [req.id, command])

  useEffect(() => {
    if (!wait) return setReady(true)
    setReady(false)
    const t = setTimeout(() => setReady(true), HIGH_DELAY_MS)
    return () => clearTimeout(t)
  }, [req.id, wait])

  const segments = (req.verdict.segments ?? [])
    .filter((s) => s.outcome !== "allow")
    .map((s) => s.text)
  const segKey = segments.join(SEP)
  const lines = command.split("\n").length
  const long = lines > COLLAPSE_LINES || command.length > COLLAPSE_CHARS
  const shown =
    long && !expanded
      ? command.split("\n").slice(0, COLLAPSE_LINES).join("\n").slice(0, COLLAPSE_CHARS)
      : command
  const shownParts = useMemo(() => splitByHighlights(shown, segments), [shown, segKey])

  async function run(cmd: Parameters<typeof send>[0]): Promise<boolean> {
    setBusy(true)
    setError(undefined)
    // D-021: an approval says how long the card was in view, and that the card was open.
    const sent =
      cmd.type === "approve" ? { ...cmd, shownMs: Date.now() - shownAt.current, opened: true } : cmd
    const r = await decideFull(sent)
    setBusy(false)
    if (r.code === "friction") {
      setFriction(Date.now())
      return false
    }
    if (r.error) setError(r.error)
    return !r.error
  }

  const deny = (msg?: string) =>
    run({ type: "deny", requestId: req.id, ...(msg?.trim() ? { message: msg.trim() } : {}) })
  // A plan you edited before approving it: sent as an edited input, so the Host checks it again (invariant 10).
  const [planEdit, setPlanEdit] = useState<string>()
  const planOf = req.kind === "plan" && typeof view.rawInput.plan === "string" ? view.rawInput.plan : undefined
  const editedPlan = planEdit !== undefined && planEdit !== planOf ? planEdit : undefined
  const allowNow = (typedConfirm = false) =>
    run({
      type: "approve",
      requestId: req.id,
      ...(editedPlan !== undefined ? { updatedInput: { ...view.rawInput, plan: editedPlan } } : {}),
      ...(typedConfirm ? { typed: true } : {}),
    })
  /** Allow, once it may be used: a Severe request asks you to type "allow" first. */
  const allow = async () => {
    if (!ready) return false
    if (severe) {
      setConfirming("allow")
      return false
    }
    return allowNow()
  }

  /** D-064: the same install with --ignore-scripts, sent as an edited input, so the Host checks it again. */
  async function runWithoutScripts() {
    const command = req.verdict.withoutScripts
    if (!command || !ready) return
    if (
      await run({ type: "approve", requestId: req.id, updatedInput: { ...view.rawInput, command } })
    )
      toast(
        "Allowed without install scripts. The changed command was checked against the policy again.",
      )
  }

  async function allowEdited(typedConfirm = false) {
    if (severe && !typedConfirm && confirming !== "edited") {
      setConfirming("edited")
      return
    }
    let updatedInput: Record<string, unknown>
    if (isShell(req.toolName)) {
      updatedInput = { ...view.rawInput, command: edited }
    } else {
      try {
        const v: unknown = JSON.parse(edited)
        if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object")
        updatedInput = v as Record<string, unknown>
      } catch {
        setError("The input is not valid JSON, so nothing was sent.")
        return
      }
    }
    if (
      await run({
        type: "approve",
        requestId: req.id,
        updatedInput,
        ...(typedConfirm ? { typed: true } : {}),
      })
    )
      toast("Allowed with your edit. The edited input was checked against the policy again.")
  }

  async function openRemember() {
    setPanel("remember")
    setRemember(undefined)
    const r = await send({ type: "remember_preview", requestId: req.id })
    setRemember(
      r.ok
        ? (r.data as RememberPreview)
        : { ok: false, reason: r.error?.message ?? "Could not work out a rule" },
    )
  }

  async function stopSession() {
    if (await run({ type: "deny", requestId: req.id, message: "The user stopped this session." }))
      await send({ type: "close_session", sessionId: req.sessionId })
  }

  // The chord and Esc work only while focus is inside this card, so a Ctrl+Enter meant to send a
  // prompt can never approve something.
  function onKeyDown(e: React.KeyboardEvent) {
    if (busy || resolved || !connected) return
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && panel === "none") {
      e.preventDefault()
      if (ready && chord.press("ctrl-enter")) void allow()
    } else if (e.key === "Enter" && chord.armed && panel === "none" && !typing(e.target) && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault()
      if (chord.press("enter")) void allow()
    } else if (e.key === "Escape") {
      e.preventDefault()
      if (panel !== "none") setPanel("none")
      else void deny()
    } else if (panel === "none" && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target)) {
      // The Stitch keys (owner, 1 Nov): one letter opens what its button opens. Never Allow: that stays Ctrl+Enter.
      const k = e.key.toLowerCase()
      if (k === "d" && !e.shiftKey) void deny()
      else if (k === "m" && !e.shiftKey) setPanel("deny")
      else if (k === "e" && !e.shiftKey && req.kind === "permission") setPanel("edit")
      else if (k === "r" && !e.shiftKey && req.kind === "permission") void openRemember()
      else if (k === "s" && e.shiftKey) setConfirmStop(true)
      else return
      e.preventDefault()
    }
  }

  if (req.kind === "question")
    return <QuestionCard view={view} resolvedSummary={resolved?.summary} />

  const hardDeadline = clock(view.hardDeadline)
  const phoneExpiry = req.expiresAt ? clock(req.expiresAt) : ""
  // B06: a connected server asking you to open a page (to sign in, usually). Codehouse never opens it itself.
  const openUrl =
    req.toolName === "McpOpenUrl" && typeof view.rawInput.url === "string"
      ? {
          url: view.rawInput.url,
          server: typeof view.rawInput.server === "string" ? view.rawInput.server : "A server",
        }
      : undefined
  const title =
    req.kind === "plan"
      ? "Plan ready for approval"
      : openUrl
        ? `${openUrl.server} asks you to open a page`
        : isShell(req.toolName)
          ? "Run shell command"
          : req.toolName
  const planText =
    req.kind === "plan" && typeof view.rawInput.plan === "string" ? view.rawInput.plan : undefined
  const offer = req.kind === "permission" ? readOffer(req.toolName, view.rawInput) : undefined

  return (
    <article
      ref={root}
      tabIndex={-1}
      data-approval-card
      onKeyDown={onKeyDown}
      aria-labelledby={`t-${req.id}`}
      className="pass"
      data-risk={riskBand(req.verdict.risk).toLowerCase()}
    >
      <div className="grid min-w-0 content-start">
        <div className="pass-head">
          <span>
            <span className="lbl">Session</span>
            <span className="val flex items-center gap-2">
              {session ? <SessionCode session={session} className="!text-[16px]" /> : null}
              <span className="font-normal">{req.project}</span>
            </span>
          </span>
          <span>
            <span className="lbl">Waiting</span>
            <span className="val">{age(req.createdAt, now)}</span>
          </span>
          <span className="min-w-0">
            <span className="lbl">Held by rule</span>
            <span className="val mono !text-[14px] [overflow-wrap:anywhere]">
              {req.verdict.ruleId}
            </span>
          </span>
          <span className="ml-auto flex items-center gap-2 self-center">
            <span className="pass-state">{resolved ? "Decided" : "Waiting on you"}</span>
            <RiskBadge risk={req.verdict.risk} className="text-sm" />
          </span>
        </div>
        {view.defaultToNo && !resolved ? (
          <p className="pass-alert">
            <span aria-hidden="true" className="pass-alert-icon">
              ■
            </span>
            {/* Mac fork: the Mac's key names */}
            Risk is high. Allowing takes a deliberate click or {onMac("Ctrl+Enter", "⌘↩")} inside
            this card. Deny is the safe choice.
          </p>
        ) : null}
        <div className="grid content-start gap-4 p-5">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 id={`t-${req.id}`} className="m-0 text-[22px]">
              {title}
            </h2>
            {/* E-040: the card read aloud, on request only. */}
            <ReadAloud
              className="ml-auto"
              what="this request"
              text={() =>
                [title, req.project, `${riskBand(req.verdict.risk)} risk, ${req.verdict.risk}`, req.verdict.reason, command ? `It would run: ${command}` : ""]
                  .filter(Boolean)
                  .join(". ")
              }
            />
          </div>
          {openUrl ? (
            <p className="m-0 text-[14px]">
              Allow tells the server you will open this address; Codehouse does not open it. Check
              the whole address below is one you expect, then open it yourself in your browser.
            </p>
          ) : null}

          {planText ? (
            <>
              <div className="copyable" ref={planBox}>
                {/* D-093: with Chunked plans on, a step at a time. */}
                {chunked ? (
                  <ChunkedPlan plan={planText} />
                ) : (
                  <pre className="cmd" tabIndex={0} aria-label="The plan">
                    {planText}
                  </pre>
                )}
                <CopyButton text={planText} what="the plan" />
              </div>
              {planEdit === undefined ? (
                <button
                  type="button"
                  className="btn justify-self-start"
                  disabled={busy || !!resolved || !connected}
                  onClick={() => setPlanEdit(planText)}
                >
                  Edit plan
                </button>
              ) : (
                <div className="grid gap-1">
                  <span className="text-[13px] font-semibold" aria-hidden="true">The plan as you will approve it</span>
                  <textarea
                    aria-label="The plan as you will approve it"
                    className="field mono min-h-[12em] text-[13px]"
                    value={planEdit}
                    onChange={(e) => setPlanEdit(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                  <span className="text-[12.5px] text-mut">
                    Claude carries on with your version. It is checked against your rules again before it is approved.{" "}
                    <button type="button" className="composer-link" onClick={() => setPlanEdit(undefined)}>
                      Undo my edits
                    </button>
                  </span>
                </div>
              )}
              {/* E-005: what changed since the last plan, and notes sent back with Keep planning. */}
              <PlanReview
                plan={planText}
                sessionId={req.sessionId}
                requestId={req.id}
                planRef={planBox}
                disabled={busy || !!resolved || !connected}
                onKeepPlanning={async (msg) => {
                  const ok = await deny(msg)
                  if (ok) toast("Sent your notes. Claude keeps planning.")
                  return ok
                }}
              />
            </>
          ) : offer ? (
            // O34: a chat's prompt for its code session, shown in full (rule session-handoff).
            <OfferView offer={offer} chatId={req.sessionId} />
          ) : (
            <div className="pass-cmd">
              <div className="pass-cmd-head">
                <span>{isShell(req.toolName) ? "Command" : "Input"}</span>
                <span className="mono">{req.toolName}</span>
              </div>
              <pre className="cmd" tabIndex={0} aria-label="What will run">
                {shownParts.map((p, i) =>
                  p.hit ? (
                    <mark key={i} className="seg">
                      <ShowHidden text={p.text} />
                    </mark>
                  ) : (
                    <span key={i}>
                      <ShowHidden text={p.text} />
                    </span>
                  ),
                )}
              </pre>
              {/* E-013: an edit shown as the change it makes, words that changed and lines that moved marked. */}
              {edits.length ? (
                <details className="mt-1.5" open>
                  <summary className="cursor-pointer text-[13px] font-semibold">
                    The change{edits.length > 1 ? ` (${edits.length} edits)` : ""}
                  </summary>
                  <div className="mt-1 grid gap-1.5">
                    {edits.map((e, i) => (
                      <EditDiff
                        key={i}
                        oldText={e.oldText}
                        newText={e.newText}
                        label={edits.length > 1 ? `The change, edit ${i + 1} of ${edits.length}` : "The change"}
                      />
                    ))}
                  </div>
                </details>
              ) : null}
              {hasHidden(command) ? (
                <p role="note" className="m-0 mt-1.5 text-[13px] font-semibold text-sev">
                  It holds characters you cannot see, shown above as their codes in brackets.
                </p>
              ) : null}
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[13px] text-mut">
                {segments.length > 0 ? (
                  <span>Underlined: the part that caused the escalation.</span>
                ) : (
                  <span>No single part was flagged. The whole input is why it was escalated.</span>
                )}
                <CopyButton text={command} what="what will run" />
                {long ? (
                  <button
                    className="btn !min-h-6 !px-2 text-xs"
                    aria-expanded={expanded}
                    onClick={() => setExpanded((v) => !v)}
                  >
                    {expanded
                      ? "Show less"
                      : `Show all (${lines} line${lines === 1 ? "" : "s"}, ${command.length.toLocaleString("en-GB")} characters)`}
                  </button>
                ) : null}
              </div>
            </div>
          )}

          <dl className="m-0 grid grid-cols-[80px_1fr] gap-x-3 gap-y-1">
            {/* Mac fork: the session, the rule and the wait are grouped rows, as in System Settings; mac-standard.css
                hides them from the header. Owner, 25 Nov: the Mac's layout on Windows too, so on every platform. */}
            <>
                <dt className="text-mut">Session</dt>
                <dd className="m-0 flex flex-wrap items-center gap-2">
                  {session ? <SessionCode session={session} /> : null}
                  <span>{req.project}</span>
                </dd>
                <dt className="text-mut">Rule</dt>
                <dd className="m-0 mono [overflow-wrap:anywhere]">{req.verdict.ruleId}</dd>
                <dt className="text-mut">Waiting</dt>
                <dd className="m-0">{age(req.createdAt, now)}</dd>
            </>
            <dt className="text-mut">Where</dt>
            <dd className="m-0 mono [overflow-wrap:anywhere]">
              {req.cwd}
              {targetPath(view.rawInput) ? (
                <span className="block">Target: {targetPath(view.rawInput)}</span>
              ) : null}
            </dd>
            {req.effects ? (
              <>
                <dt className="text-mut">Effects</dt>
                <dd className="m-0 grid gap-0.5" aria-label="What it would delete or throw away">
                  <span className={req.effects.reversible ? undefined : "font-semibold"}>
                    {effectsWords(req.effects)}
                  </span>
                  {req.effects.paths.length ? (
                    <span className="mono text-[12.5px] [overflow-wrap:anywhere]">
                      {req.effects.paths.join(", ")}
                      {req.effects.more || req.effects.count > req.effects.paths.length
                        ? ", and more"
                        : ""}
                    </span>
                  ) : null}
                  <span className={req.effects.reversible ? "text-mut" : "text-sev"}>
                    {req.effects.undo}
                  </span>
                </dd>
              </>
            ) : null}
            {reviewEstimate(req.toolName, view.rawInput, req.verdict.risk) !== undefined ? (
              <>
                {/* D-089: about how long this change takes to review. */}
                <dt className="text-mut">Review</dt>
                <dd className="m-0">{minutesWords(reviewEstimate(req.toolName, view.rawInput, req.verdict.risk)!)} to review</dd>
              </>
            ) : null}
            {req.touches?.length ? (
              <>
                {/* D-014: the paths it would move or overwrite, read from its words; nothing was run to find them. */}
                <dt className="text-mut">Would touch</dt>
                <dd className="m-0 grid gap-0.5" aria-label="What it would move or overwrite">
                  {req.touches.map((t, i) => (
                    <span key={i} className="text-[12.5px]">
                      {t.effect === "move" ? "Moves " : "Overwrites "}
                      <code className="mono [overflow-wrap:anywhere]">{t.path}</code>
                      <span className="text-mut"> ({t.what})</span>
                    </span>
                  ))}
                </dd>
              </>
            ) : null}
            {req.cost ? (
              <>
                {/* E-019: the monthly change from a signed price sheet; SKUs it does not know are listed. */}
                <dt className="text-mut">Cost a month</dt>
                <dd className="m-0 text-[12.5px]" aria-label="The monthly change this would make">
                  {req.cost.low === req.cost.high ? money(req.cost.low, req.cost.currency) : `${money(req.cost.low, req.cost.currency)} to ${money(req.cost.high, req.cost.currency)}`}
                  {req.cost.unknown.length ? <span className="block text-mut">Not known: {req.cost.unknown.join(", ")}</span> : null}
                </dd>
              </>
            ) : null}
            {req.blast?.length ? (
              <>
                {/* E-024: what depends on what this apply deletes or replaces, from the plan's dependency graph. */}
                <dt className="text-mut">Blast radius</dt>
                <dd className="m-0 grid gap-1" aria-label="What depends on what this would delete or replace">
                  {req.blast.map((b) => (
                    <span key={b.resource} className="grid gap-0.5 text-[12.5px]">
                      <span>
                        {b.action === "delete" ? "Deletes " : "Replaces "}
                        <code className="mono [overflow-wrap:anywhere]">{b.resource}</code>, which {b.dependents.length + b.more === 1 ? "this depends" : `these ${b.dependents.length + b.more} depend`} on:
                      </span>
                      <span className="mono text-mut [overflow-wrap:anywhere]">
                        {b.dependents.join(", ")}
                        {b.more ? `, and ${b.more} more` : ""}
                      </span>
                    </span>
                  ))}
                </dd>
              </>
            ) : null}
            {req.verdict.expanded?.length || req.verdict.unknownEffects?.length ? (
              <>
                {/* D-013: what it would also run, each line judged like the call. */}
                <dt className="text-mut">Also runs</dt>
                <dd className="m-0 grid gap-0.5" aria-label="What this would also run">
                  {(req.verdict.expanded ?? []).map((e, i) => (
                    <span key={i} className="grid">
                      <span className="text-[12.5px] text-mut">{e.from}</span>
                      <code className="mono text-[12.5px] [overflow-wrap:anywhere]">{e.line}</code>
                    </span>
                  ))}
                  {(req.verdict.unknownEffects ?? []).map((u, i) => (
                    <span key={`u${i}`} className="font-semibold text-warn">
                      Unknown effects: {u}
                    </span>
                  ))}
                </dd>
              </>
            ) : null}
            <dt className="text-mut">Why</dt>
            <dd className="m-0 grid gap-1">
              <span>{req.verdict.reason}</span>
              {req.kind === "permission" ? <ExplainDecision id={req.id} /> : null}
            </dd>
            <dt className="text-mut">Status</dt>
            <dd className="m-0">
              {PHONE_TEXT[view.phone]}
              {phoneExpiry && view.phone !== "none" ? `, expires ${phoneExpiry}` : ""}. Desktop
              times out at {hardDeadline}.
            </dd>
          </dl>

          {panel === "deny" ? (
            <div className="grid gap-2" role="group" aria-label="Deny with a message to Claude">
              <label htmlFor={`m-${req.id}`}>Message to Claude</label>
              <textarea
                id={`m-${req.id}`}
                className="field"
                rows={2}
                maxLength={500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                autoFocus
              />
              <div className="flex gap-2">
                <button className="btn btn-deny" disabled={busy} onClick={() => void deny(message)}>
                  Deny with message
                </button>
                <button className="btn" onClick={() => setPanel("none")}>
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          {panel === "edit" ? (
            <div className="grid gap-2" role="group" aria-label="Edit then allow">
              <label htmlFor={`e-${req.id}`}>
                {isShell(req.toolName) ? "Command to run instead" : "Input to send instead (JSON)"}
              </label>
              <textarea
                id={`e-${req.id}`}
                className="field mono"
                rows={Math.min(14, Math.max(3, edited.split("\n").length + 1))}
                value={edited}
                onChange={(e) => setEdited(e.target.value)}
                spellCheck={false}
                autoFocus
              />
              <p className="m-0 text-xs text-mut">
                The edited input goes through the policy again. A deny blocks it.
              </p>
              <div className="flex gap-2">
                <button
                  className="btn btn-primary"
                  disabled={busy || edited === command}
                  onClick={() => void allowEdited()}
                >
                  Allow edited input
                </button>
                <button className="btn" onClick={() => setPanel("none")}>
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          {panel === "remember" ? (
            <div className="grid gap-2" role="group" aria-label="Remember this decision">
              {!remember ? (
                <p className="m-0 text-mut">Working out the narrowest rule…</p>
              ) : remember.ok ? (
                <>
                  <p className="m-0">This will add exactly one rule to your local policy:</p>
                  <pre className="cmd">{remember.preview}</pre>
                  <div className="flex flex-wrap gap-3">
                    <label className="grid gap-1">
                      <span>Lasts</span>
                      <select value={lasts} onChange={(e) => setLasts(e.target.value)}>
                        <option value="1">1 day</option>
                        <option value="7">7 days</option>
                        <option value="30">30 days (recommended)</option>
                        <option value="90">90 days</option>
                        <option value="never">Until you remove it</option>
                      </select>
                    </label>
                    <label className="grid gap-1">
                      <span>Where</span>
                      <select value={where} onChange={(e) => setWhere(e.target.value)}>
                        <option value="here">This folder only (recommended)</option>
                        <option value="anywhere">Any folder</option>
                      </select>
                    </label>
                    <label className="grid gap-1">
                      <span>Uses</span>
                      <select value={uses} onChange={(e) => setUses(e.target.value)}>
                        <option value="">No limit</option>
                        <option value="1">Once more</option>
                        <option value="10">10 times</option>
                        <option value="100">100 times</option>
                      </select>
                    </label>
                  </div>
                  <p className="m-0 text-[13px] text-mut">
                    When it ends, or it has been used up, Codehouse asks you again.
                  </p>
                  {remember.typeToConfirm ? (
                    <label className="grid gap-1 text-[13px]">
                      <span>
                        This allows every page of a whole site. Type the site to confirm:{" "}
                        <strong className="mono">{remember.typeToConfirm}</strong>
                      </span>
                      <input
                        className="field mono"
                        value={siteTyped}
                        onChange={(e) => setSiteTyped(e.target.value)}
                        aria-label={`Type ${remember.typeToConfirm} to confirm`}
                      />
                    </label>
                  ) : null}
                  <div className="flex gap-2">
                    <button
                      className="btn btn-primary"
                      disabled={
                        busy ||
                        (remember.typeToConfirm !== undefined &&
                          siteTyped.trim().toLowerCase() !== remember.typeToConfirm)
                      }
                      onClick={() =>
                        void run({
                          type: "approve",
                          requestId: req.id,
                          remember: true,
                          rememberFor: {
                            days: lasts === "never" ? null : Number(lasts),
                            ...(where === "anywhere" ? { anywhere: true } : {}),
                            ...(uses ? { maxUses: Number(uses) } : {}),
                            ...(remember.typeToConfirm ? { confirmScope: siteTyped.trim() } : {}),
                          },
                        })
                      }
                    >
                      Allow once and remember
                    </button>
                    <button className="btn" onClick={() => setPanel("none")}>
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="m-0">Nothing can be remembered here. {remember.reason}</p>
                  <div>
                    <button className="btn" onClick={() => setPanel("none")}>
                      Close
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="m-0 font-semibold text-sev">
              {error}
            </p>
          ) : null}
        </div>
      </div>

      <aside aria-label="Decision" className="pass-bar">
        <div role="status" aria-live="polite" className="m-0 font-semibold empty:hidden">
          {resolved ? resolved.summary : ""}
        </div>
        {!connected && !resolved ? (
          <p role="alert" className="m-0 font-semibold text-sev">
            Not connected to the Host. Decisions are paused until it is back.
          </p>
        ) : null}
        {resolved ? null : confirmStop ? (
          <div className="pass-actions" role="group" aria-label="Confirm stopping the session">
            <span className="text-[13.5px] font-semibold">Deny this and end the session?</span>
            <button
              className="btn btn-deny"
              disabled={busy || !connected}
              onClick={() => void stopSession()}
            >
              Stop session
            </button>
            <button className="btn" onClick={() => setConfirmStop(false)} autoFocus>
              Keep session
            </button>
          </div>
        ) : (
          <div className="pass-actions">
            <button
              className={clsx("btn", view.defaultToNo ? "btn-primary" : "btn-strong")}
              disabled={busy || !connected}
              onClick={() => void deny()}
              aria-keyshortcuts="Escape d"
            >
              Deny <kbd>Esc</kbd>
            </button>
            <button
              className="btn"
              disabled={busy || !connected}
              onClick={() => setPanel(panel === "deny" ? "none" : "deny")}
              aria-keyshortcuts="m"
            >
              Deny with message… <kbd aria-hidden="true">M</kbd>
            </button>
            {req.kind === "permission" ? (
              <>
                {req.verdict.withoutScripts && isShell(req.toolName) ? (
                  <button
                    className="btn"
                    disabled={busy || !connected || !ready}
                    onClick={() => void runWithoutScripts()}
                  >
                    Run without scripts
                  </button>
                ) : null}
                <button
                  className="btn"
                  disabled={busy || !connected}
                  onClick={() => setPanel(panel === "edit" ? "none" : "edit")}
                  aria-keyshortcuts="e"
                >
                  Edit then allow… <kbd aria-hidden="true">E</kbd>
                </button>
                <button
                  className="btn"
                  disabled={busy || !connected}
                  onClick={() => void openRemember()}
                  aria-keyshortcuts="r"
                >
                  Remember… <kbd aria-hidden="true">R</kbd>
                </button>
              </>
            ) : null}
            <button
              className="btn"
              disabled={busy || !connected}
              onClick={() => setConfirmStop(true)}
              aria-keyshortcuts="Shift+S"
            >
              Stop session… <kbd aria-hidden="true">{keyLabel("Shift S")}</kbd>
            </button>
            {connected && !busy ? <GrantAll view={view} /> : null}
            <button
              className={clsx("btn pass-allow", view.defaultToNo ? "btn-strong" : "btn-primary")}
              disabled={busy || !connected || !ready}
              onClick={() => void allow()}
              // Enter or Space on Allow is a key press like any other for the chord (D-092); a pointer click is not.
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return
                e.preventDefault()
                e.stopPropagation()
                if (chord.press("button-key")) void allow()
              }}
              aria-keyshortcuts="Control+Enter"
            >
              {req.kind === "plan" ? (editedPlan !== undefined ? "Approve edited plan" : "Approve plan") : severe ? "Allow once…" : "Allow once"}{" "}
              <kbd aria-hidden="true">{keyLabel("Ctrl Enter")}</kbd>
            </button>
            {chord.armed ? (
              <span role="status" className="text-[13px] font-semibold">
                Press Enter again within 2 seconds to allow
              </span>
            ) : null}
          </div>
        )}
        {/* Next to Allow, where you clicked: above the card it was missed and the click looked ignored. */}
        {friction !== undefined ? (
          <div
            ref={frictionBox}
            role="alert"
            className="grid gap-2 rounded border border-warn p-2 text-[14px]"
          >
            <strong>Look again before allowing this</strong>
            <span>
              You approved several requests faster than anyone could read them. Read what this one
              does above (its command, what it would also run, and what it would delete), then allow
              it, or give it a limited grant instead. Denying is never slowed.
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!frictionReady || busy}
                onClick={() => void run({ type: "approve", requestId: req.id, deliberate: true })}
              >
                {frictionReady ? "Yes, allow it" : "Read it first"}
              </button>
              <button
                type="button"
                className="btn"
                disabled={!frictionReady || busy}
                onClick={() =>
                  void run({
                    type: "approve",
                    requestId: req.id,
                    deliberate: true,
                    remember: true,
                    rememberFor: { days: 1 },
                  })
                }
              >
                Allow, and for a day in this folder only
              </button>
            </div>
          </div>
        ) : null}
        {confirming && !resolved ? (
          <form
            className="grid gap-2 border-t border-line pt-3"
            aria-label="Confirm a Severe request"
            onSubmit={(e) => {
              e.preventDefault()
              if (typed.trim().toLowerCase() !== "allow") return
              const what = confirming
              setConfirming(undefined)
              setTyped("")
              // Typing allow is the deliberate approval itself (owner, 13 Nov).
              void (what === "edited" ? allowEdited(true) : allowNow(true))
            }}
          >
            <label className="grid gap-1">
              <span className="font-semibold">
                This is Severe (risk {req.verdict.risk}). Type allow to confirm.
              </span>
              <input
                className="field w-48"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  // Inside the box Escape closes it, and Ctrl+Enter never allows on its own.
                  if (e.key === "Escape") {
                    e.preventDefault()
                    e.stopPropagation()
                    setConfirming(undefined)
                    setTyped("")
                  } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.stopPropagation()
                }}
              />
            </label>
            <span className="flex gap-2">
              <button
                className="btn btn-strong"
                disabled={busy || !connected || typed.trim().toLowerCase() !== "allow"}
              >
                {confirming === "edited" ? "Allow with my edit" : "Allow once"}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setConfirming(undefined)
                  setTyped("")
                }}
              >
                Cancel
              </button>
            </span>
          </form>
        ) : null}
      </aside>
    </article>
  )
}

interface Q {
  question: string
  header?: string
  options?: Array<{ label: string; description?: string }>
  multiSelect?: boolean
}

function QuestionCard({ view, resolvedSummary }: { view: PendingView; resolvedSummary?: string }) {
  const qs = (Array.isArray(view.rawInput.questions) ? view.rawInput.questions : []) as Q[]
  const [answers, setAnswers] = useState<Record<string, string[]>>({})
  const [other, setOther] = useState<Record<string, string>>({})
  // T-051: files attached to an answer, saved in the session's folder through the same checks as Add files.
  const [files, setFiles] = useState<Record<string, string[]>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const id = view.request.id

  const value = (q: Q) =>
    [
      ...(answers[q.question] ?? []),
      ...(other[q.question]?.trim() ? [other[q.question]!.trim()] : []),
    ].join(", ") + (files[q.question]?.length ? `${answers[q.question]?.length || other[q.question]?.trim() ? " " : ""}${files[q.question]!.map((rel) => `@${rel}`).join(" ")}` : "")

  async function attach(q: Q) {
    const session = view.request.sessionId
    const picked = await api<{ paths: string[] }>("POST", "/api/files/pick-files", { session })
    if (!picked.ok) return void toast.error(picked.error ?? "The file window could not open")
    const paths = picked.data?.paths ?? []
    if (!paths.length) return
    const r = await api<{ files: Array<{ path: string; rel?: string; error?: string }> }>("POST", "/api/files/attach", {
      session,
      paths,
    })
    if (!r.ok || !r.data) return void toast.error(r.error ?? "The files were not attached")
    const rels = r.data.files.flatMap((x) => (x.rel ? [x.rel] : []))
    if (rels.length) setFiles((fs) => ({ ...fs, [q.question]: [...new Set([...(fs[q.question] ?? []), ...rels])] }))
    for (const x of r.data.files.filter((y) => y.error)) toast.error(`${x.path.split(/[\\/]/).pop()}: ${x.error}`)
  }
  const complete = qs.length > 0 && qs.every((q) => value(q) !== "")

  async function submit() {
    setBusy(true)
    const out: Record<string, string> = {}
    for (const q of qs) out[q.question] = value(q)
    const r = await send({ type: "answer", requestId: id, answers: out })
    setBusy(false)
    if (!r.ok) setError(r.error?.message ?? "The answer was not accepted")
  }

  return (
    <article
      className="panel grid gap-4 p-5"
      aria-labelledby={`t-${id}`}
      data-approval-card
      tabIndex={-1}
    >
      <h2 id={`t-${id}`} className="m-0 text-base font-semibold">
        Claude is asking you
      </h2>
      {qs.map((q, qi) => (
        <fieldset key={qi} className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-1 font-semibold">{q.question}</legend>
          {(q.options ?? []).map((o) => {
            const picked = answers[q.question]?.includes(o.label) ?? false
            return (
              <label key={o.label} className="flex cursor-pointer items-start gap-2">
                <input
                  type={q.multiSelect ? "checkbox" : "radio"}
                  name={`q${qi}-${id}`}
                  checked={picked}
                  onChange={() =>
                    setAnswers((a) => {
                      const cur = a[q.question] ?? []
                      return {
                        ...a,
                        [q.question]: q.multiSelect
                          ? picked
                            ? cur.filter((x) => x !== o.label)
                            : [...cur, o.label]
                          : [o.label],
                      }
                    })
                  }
                />
                <span>
                  {o.label}
                  {o.description ? (
                    <span className="block text-xs text-mut">{o.description}</span>
                  ) : null}
                </span>
              </label>
            )
          })}
          <label className="grid gap-1">
            <span className="text-xs text-mut">Or write your own answer</span>
            <input
              className="field"
              maxLength={4000}
              value={other[q.question] ?? ""}
              onChange={(e) => setOther((o) => ({ ...o, [q.question]: e.target.value }))}
            />
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {(files[q.question] ?? []).map((rel) => (
              <FileChip
                key={rel}
                name={attachedName(rel)}
                onRemove={() => setFiles((fs) => ({ ...fs, [q.question]: (fs[q.question] ?? []).filter((x) => x !== rel) }))}
              />
            ))}
            <button type="button" className="btn !min-h-7 !px-2 text-[13px]" disabled={busy} onClick={() => void attach(q)}>
              Attach files...
            </button>
          </div>
        </fieldset>
      ))}
      {error ? (
        <p role="alert" className="m-0 font-semibold text-sev">
          {error}
        </p>
      ) : null}
      {resolvedSummary ? (
        <p role="status" className="m-0 font-semibold">
          {resolvedSummary}
        </p>
      ) : (
        <div className="flex gap-2">
          <button
            className="btn btn-primary"
            disabled={!complete || busy}
            onClick={() => void submit()}
          >
            Send answer
          </button>
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              void send({ type: "deny", requestId: id, message: "The user declined to answer." })
            }
          >
            Decline to answer
          </button>
        </div>
      )}
    </article>
  )
}
