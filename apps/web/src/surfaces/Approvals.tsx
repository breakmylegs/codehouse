import { useEffect, useRef, useState } from "react"
import { END_REACH } from "../lib/scroll-end"
import { Virtuoso, type VirtuosoHandle } from "react-virtuoso"
import clsx from "clsx"
import { ApprovalCard } from "../components/ApprovalCard"
import { ReviewLoadMeter } from "../components/ReviewLoad"
import { preview, QuickDecision } from "../components/QuickDecision"
import { RiskBadge } from "../components/RiskBadge"
import { SessionCode } from "../components/SessionCode"
import { SessionTriage } from "../components/SessionTriage"
import { age } from "../lib/format"
import { needsYou } from "../lib/needsYou"
import { isMac, keyLabel } from "../lib/platform-mac" // Mac fork
import { useNow } from "../lib/useNow"
import { send, usePending, useStore } from "../store"
import { titleOf } from "../lib/sessionActions"
import { toast } from "sonner"
import { EmptyState } from "../components/EmptyState"
import { ApprovalDrill } from "../components/ApprovalDrill"
import { PhoneBack } from "../components/Phone"
import { usePhone } from "../lib/phone"

export function Approvals() {
  const pending = usePending()
  const sessions = useStore((s) => s.sessions)
  const selected = useStore((s) => s.selectedRequest)
  const select = useStore((s) => s.selectRequest)
  const resolved = useStore((s) => s.resolved)
  const card = useRef<HTMLDivElement>(null)
  const list = useRef<VirtuosoHandle>(null)
  const now = useNow()
  const seen = useStore((s) => s.seen)
  const markSeen = useStore((s) => s.markSeen)
  // U2: the sessions that need you, beside the requests: failed, an Extreme run stopped short, possibly stuck.
  const pulse = useStore((s) => s.pulse)
  const selectSession = useStore((s) => s.selectSession)
  const setRoute = useStore((s) => s.setRoute)
  const attention = needsYou(sessions, pulse, now)
  // O55: on a phone the queue and the request are two screens; a row opens the request, Back returns to the queue.
  const phone = usePhone()
  const [phoneOpen, setPhoneOpen] = useState(false)
  // Review, 19 Dec (Window 16): the queue for one session, and Deny all from it, for a session that asks for many
  // things you do not want. Back to every session by itself once that session has nothing waiting.
  const [only, setOnly] = useState<string>()
  const bySession = new Map<string, number>()
  for (const p of pending) bySession.set(p.request.sessionId, (bySession.get(p.request.sessionId) ?? 0) + 1)
  const filter = only && bySession.has(only) ? only : undefined
  const shown = filter ? pending.filter((p) => p.request.sessionId === filter) : pending
  const nameOf = (id: string) => (sessions[id] ? titleOf(sessions[id]!) : "A session")
  async function denyAll(id: string) {
    const all = pending.filter((p) => p.request.sessionId === id && p.request.kind === "permission")
    if (!all.length) return
    if (!confirm(`Deny all ${all.length} waiting from ${nameOf(id)}? Questions and plans stay for you to answer.`)) return
    const done = await Promise.all(all.map((p) => send({ type: "deny", requestId: p.request.id }).then((r) => r.ok)))
    const n = done.filter(Boolean).length
    if (n < all.length) toast.error(`${all.length - n} could not be denied; they are still waiting.`, { id: "deny-all" })
    else toast(`Denied ${n} from ${nameOf(id)}.`, { id: "deny-all" })
  }

  const current =
    (selected ? pending.find((p) => p.request.id === selected) : undefined) ?? pending[0]
  const justResolved = selected && !current ? resolved[selected]?.view : undefined
  const view = current ?? justResolved
  const currentIndex = current ? pending.findIndex((p) => p.request.id === current.request.id) : -1

  // The request on the pass has been seen: its line on the board stops being lit.
  useEffect(() => {
    if (current) markSeen(current.request.id)
  }, [current, markSeen])

  // Keep the chosen request on screen when it changes, from the keyboard or because the last one was decided.
  useEffect(() => {
    if (currentIndex >= 0) list.current?.scrollIntoView({ index: currentIndex, behavior: "auto" })
  }, [currentIndex])

  // Ctrl+Shift+A moves focus into the card on purpose. Nothing else ever does.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "a") {
        // Mac fork: Command too
        e.preventDefault()
        card.current?.querySelector<HTMLElement>("[data-approval-card]")?.focus()
      }
      if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp") && pending.length) {
        e.preventDefault()
        // No wrap-around: at 300 requests, jumping from the last to the first would lose your place.
        const next = pending[currentIndex + (e.key === "ArrowDown" ? 1 : -1)]
        if (next) select(next.request.id)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [pending, currentIndex, select])

  const recent = Object.values(resolved)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8)

  const phoneCard = phone && phoneOpen && view
  return (
    <div
      data-phone-screen={phone ? (phoneCard ? "card" : "queue") : undefined}
      className="approvals-page grid h-full grid-cols-[360px_1fr] max-[1000px]:grid-cols-1 max-[1000px]:grid-rows-[minmax(0,240px)_1fr]"
    >
      <h1 className="sr-only">Approvals</h1>
      <section
        aria-label="Queue"
        className="grid min-h-0 grid-rows-[auto_auto_1fr_auto] border-r border-line bg-s1 max-[1000px]:border-b max-[1000px]:border-r-0"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line px-4 pb-2.5 pt-4">
          <h2 className="m-0 text-[19px]">Waiting on you</h2>
          <span className="sign text-[13px] font-normal text-mut">
            {pending.length} waiting, oldest first
          </span>
          {bySession.size > 1 || filter ? (
            <div className="flex basis-full flex-wrap items-center gap-2">
              <select
                className="field !min-h-8 text-[13px]"
                aria-label="Show requests from"
                value={filter ?? ""}
                onChange={(e) => setOnly(e.target.value || undefined)}
              >
                <option value="">Every session ({pending.length})</option>
                {[...bySession].map(([id, n]) => (
                  <option key={id} value={id}>
                    {nameOf(id)} ({n})
                  </option>
                ))}
              </select>
              {filter && shown.some((p) => p.request.kind === "permission") ? (
                <button type="button" className="btn btn-deny !min-h-8 text-[13px]" onClick={() => void denyAll(filter)}>
                  Deny all from {nameOf(filter)}
                </button>
              ) : null}
            </div>
          ) : null}
          {/* D-089: the review the last hour's changes need, against your capacity. */}
          <div className="basis-full">
            <ReviewLoadMeter />
          </div>
        </div>
        <div
          aria-hidden="true"
          className={pending.length > 0 ? "board-head grid-cols-[54px_minmax(0,1fr)]" : ""}
        >
          {pending.length > 0 ? (
            <>
              <span>Waiting</span>
              <span>Session and request</span>
            </>
          ) : null}
        </div>
        {pending.length === 0 ? (
          <EmptyState picture="all-done">
            <p className="m-0 text-mut">
              Nothing is waiting. Automatic decisions are going through.
            </p>
            {/* E-045: a practice card, only when nothing real waits and drills are on. */}
            <ApprovalDrill waiting={pending.length} />
          </EmptyState>
        ) : (
          <Virtuoso
            ref={list}
            style={{ height: "100%" }}
            // Mac fork: so the queue's end can be reached in the Mac window (lib/scroll-end).
            increaseViewportBy={END_REACH}
            data={shown}
            computeItemKey={(_, p) => p.request.id}
            itemContent={(_, p) => (
              // The row selects; Allow once and Deny sit over its foot as their own buttons, never inside it.
              <div className="relative">
                <button
                  className={clsx(
                    "board-row grid-cols-[auto_minmax(0,1fr)]",
                    p.request.kind === "permission" && "!pb-12",
                  )}
                  data-lit={
                    !seen[p.request.id] && p.request.id !== current?.request.id ? "" : undefined
                  }
                  aria-current={p.request.id === current?.request.id ? "true" : undefined}
                  onClick={() => {
                    select(p.request.id)
                    setPhoneOpen(true)
                  }}
                >
                  <span className="board-time">{age(p.request.createdAt, now)}</span>
                  <span className="grid min-w-0 gap-0.5">
                    <span className="flex min-w-0 items-center gap-2">
                      {sessions[p.request.sessionId] ? (
                        <SessionCode session={sessions[p.request.sessionId]!} />
                      ) : null}
                      <span className="truncate text-[13px] text-mut">{p.request.project}</span>
                    </span>
                    <span className="block truncate text-[15px] font-semibold">
                      {p.request.kind === "question"
                        ? "Question from Claude"
                        : p.request.kind === "plan"
                          ? "Plan to approve"
                          : p.request.toolName === "Bash" || p.request.toolName === "PowerShell"
                            ? "Run shell command"
                            : p.request.toolName}
                    </span>
                    {/* Review, 19 Dec: Allow once sits on the row, so the row shows what it allows. */}
                    {p.request.kind === "permission" && preview(p).text ? (
                      <code className="block truncate font-mono text-[12.5px] text-mut">
                        {preview(p).text.split("\n")[0]}
                      </code>
                    ) : null}
                    <RiskBadge risk={p.request.verdict.risk} className="w-fit text-[12.5px]" />
                  </span>
                </button>
                {p.request.kind === "permission" ? (
                  <div className="absolute bottom-2.5 right-3.5">
                    <QuickDecision
                      view={p}
                      variant="row"
                      onMore={() => {
                        select(p.request.id)
                        setPhoneOpen(true)
                      }}
                    />
                  </div>
                ) : null}
              </div>
            )}
          />
        )}
        {attention.length > 0 ? (
          <div className="max-h-48 overflow-auto border-t border-line px-4 py-2">
            <h2 className="m-0 mb-1 text-[14px]">Sessions that need you</h2>
            <ul className="m-0 grid list-none gap-1 p-0" aria-label="Sessions that need you">
              {attention.map((x) => (
                <li key={x.sessionId} className="flex items-start gap-2 text-[13px]">
                  {sessions[x.sessionId] ? <SessionCode session={sessions[x.sessionId]!} /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="text-mut">{sessions[x.sessionId]?.project}: </span>
                    {x.text}
                  </span>
                  <button
                    type="button"
                    className="btn !min-h-6 !px-2 !text-[12.5px]"
                    aria-label={`Open ${sessions[x.sessionId]?.project ?? "the session"}`}
                    onClick={() => {
                      selectSession(x.sessionId)
                      setRoute("workspace")
                    }}
                  >
                    Open
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {recent.length > 0 ? (
          <div className="max-h-40 overflow-auto border-t border-line px-4 py-2">
            <h2 className="m-0 mb-1 text-[14px] text-mut">Just decided</h2>
            <ul className="m-0 list-none p-0">
              {recent.map((r) => (
                <li key={r.id} className="py-0.5 text-[13px] text-mut">
                  {sessions[r.sessionId]?.project ?? "Session"}: {r.summary}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div />
        )}
      </section>
      <section
        ref={card}
        aria-label="Selected request"
        className="pass-wrap min-h-0 min-w-0 overflow-auto p-6"
      >
        {phoneCard ? <PhoneBack label="Needs you" onBack={() => setPhoneOpen(false)} /> : null}
        {view ? (
          <div className="mx-auto max-w-[1100px]">
            {/* Review, 19 Dec: a fresh card for each request, so nothing of the last one (an edited plan, the time shown) carries over. */}
            <ApprovalCard key={view.request.id} view={view} />
            {/* Mac fork: the same keys as a Mac names them */}
            {isMac() ? (
              <p className="mt-3 text-[13px] text-mut">
                <kbd>{keyLabel("Ctrl Shift A")}</kbd> moves focus to the card.{" "}
                <kbd>{keyLabel("Alt Up")}</kbd> and <kbd>{keyLabel("Alt Down")}</kbd> change
                request. <kbd>{keyLabel("Ctrl K")}</kbd> opens the palette.
              </p>
            ) : (
            <p className="mt-3 text-[13px] text-mut">
              <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> moves focus to the card. <kbd>Alt</kbd>+
              <kbd>Up</kbd> and <kbd>Alt</kbd>+<kbd>Down</kbd> change request. <kbd>Ctrl</kbd>+
              <kbd>K</kbd> opens the palette.
            </p>
            )}
          </div>
        ) : (
          <div className="mx-auto mt-20 grid max-w-md justify-items-center gap-2 text-center">
            <span className="board-time !h-10 px-4 text-[18px]">0 waiting</span>
            <h2 className="m-0 text-[24px]">All clear</h2>
            <p className="text-mut">
              When a session needs a decision it appears here, and your phone is told at the same
              time.
            </p>
            {/* E-006: every session, grouped by what it needs from you. */}
            <div className="w-full max-w-[640px] justify-self-stretch text-left">
              <SessionTriage />
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
