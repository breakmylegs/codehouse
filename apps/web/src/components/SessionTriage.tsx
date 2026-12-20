import { useEffect, useMemo, useRef, useState } from "react"
import { SessionCode } from "./SessionCode"
import { age } from "../lib/format"
import { needsYou } from "../lib/needsYou"
import { GROUP_TITLE, markViewed, readViewed, triage, type TriageRow } from "../lib/sessionTriage"
import { useNow } from "../lib/useNow"
import { usePending, useStore } from "../store"

// Opening a session from anywhere counts as looking at it, so it leaves Ready for review.
let tracking = false
function trackViews(set: (v: Record<string, string>) => void): () => void {
  let last = useStore.getState().selectedSession
  const stop = useStore.subscribe((s) => {
    if (s.selectedSession && s.selectedSession !== last && s.route === "workspace") set(markViewed(s.selectedSession))
    last = s.selectedSession
  })
  return stop
}

/** Claude's last words in a session, short, for peek. */
function lastWords(items: ReadonlyArray<{ kind: string; text?: string; subagent?: unknown }> | undefined): string | undefined {
  for (let i = (items?.length ?? 0) - 1; i >= 0; i--) {
    const it = items![i]!
    if (it.kind === "text" && !it.subagent && it.text?.trim()) return it.text.length > 1200 ? `${it.text.slice(0, 1200)}...` : it.text
  }
  return undefined
}

/**
 * E-006 (ADR 0041): every session in one keyboard-first list, grouped Needs you, Ready for review, Working and
 * Completed. Up and Down (or J and K) move, Space peeks (Claude's last words, how long, its pull requests, what waits),
 * Enter opens, V marks it reviewed. A request is always decided on its own full card, never from peek.
 */
export function SessionTriage() {
  const sessions = useStore((s) => s.sessions)
  const pulse = useStore((s) => s.pulse)
  const transcripts = useStore((s) => s.transcripts)
  const selectSession = useStore((s) => s.selectSession)
  const selectRequest = useStore((s) => s.selectRequest)
  const setRoute = useStore((s) => s.setRoute)
  const pending = usePending()
  const now = useNow()
  const [viewed, setViewed] = useState(readViewed)
  // Review, 19 Dec (Window 10): the selection is the session, not a place in the list, so when the list reorders (a
  // session starts waiting, say) Enter opens the one you chose. One that leaves the list hands on to its place.
  const [atId, setAtId] = useState<string>()
  const lastIndex = useRef(0)
  const [peek, setPeek] = useState<string>()
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (tracking) return
    tracking = true
    const stop = trackViews(setViewed)
    return () => {
      stop()
      tracking = false
    }
  }, [])

  const rows = useMemo(() => triage(sessions, needsYou(sessions, pulse, now), viewed), [sessions, pulse, now, viewed])
  const found = atId === undefined ? -1 : rows.findIndex((r) => r.session.id === atId)
  const index = found >= 0 ? found : Math.min(lastIndex.current, Math.max(0, rows.length - 1))
  lastIndex.current = index
  const current: TriageRow | undefined = rows[index]
  const setAt = (i: number) => setAtId(rows[i]?.session.id)

  const open = (r: TriageRow) => {
    setViewed(markViewed(r.session.id))
    const waiting = pending.find((p) => p.request.sessionId === r.session.id)
    if (waiting) {
      selectRequest(waiting.request.id)
      setRoute("approvals")
      return
    }
    selectSession(r.session.id)
    setRoute("workspace")
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || !rows.length) return
    const k = e.key
    if (k === "ArrowDown" || k === "j") setAt(Math.min(index + 1, rows.length - 1))
    else if (k === "ArrowUp" || k === "k") setAt(Math.max(index - 1, 0))
    else if (k === " ") setPeek((p) => (p === current?.session.id ? undefined : current?.session.id))
    else if (k === "Enter" && current) open(current)
    else if ((k === "v" || k === "V") && current) setViewed(markViewed(current.session.id))
    else if (k === "Escape" && peek) setPeek(undefined)
    else return
    e.preventDefault()
  }

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView?.({ block: "nearest" })
  }, [index])

  if (!rows.length) return null
  return (
    <section aria-label="Every session" className="grid gap-2">
      <h2 className="m-0 text-[17px]">Every session</h2>
      <p className="m-0 text-[13px] text-mut">
        <kbd>Up</kbd> and <kbd>Down</kbd> move, <kbd>Space</kbd> peeks, <kbd>Enter</kbd> opens, <kbd>V</kbd> marks reviewed.
      </p>
      <ul
        ref={list}
        role="listbox"
        tabIndex={0}
        aria-label="Sessions, grouped by what they need"
        aria-activedescendant={current ? `triage-${current.session.id}` : undefined}
        onKeyDown={onKeyDown}
        className="panel m-0 grid list-none gap-0 p-0 outline-offset-2"
      >
        {rows.map((r, i) => {
          const head = i === 0 || rows[i - 1]!.group !== r.group
          const s = r.session
          const peeking = peek === s.id
          const words = peeking ? lastWords(transcripts[s.id]?.items as never) : undefined
          return (
            <li key={s.id} role="none" className="contents">
              {head ? (
                <div role="presentation" className="border-b border-line px-3 pb-1 pt-3 text-[12.5px] font-semibold uppercase tracking-wide text-mut">
                  {GROUP_TITLE[r.group]}
                </div>
              ) : null}
              <div
                id={`triage-${s.id}`}
                role="option"
                aria-selected={i === index}
                data-index={i}
                data-group={r.group}
                className={`grid cursor-pointer gap-1 border-b border-line px-3 py-2 ${i === index ? "bg-s2" : ""}`}
                onClick={() => setAt(i)}
                onDoubleClick={() => open(r)}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <SessionCode session={s} />
                  <span className="truncate font-semibold">{s.title ?? s.project}</span>
                  <span className="ml-auto shrink-0 text-[12.5px] text-mut">{age(r.at, now)}</span>
                </span>
                {r.why ? <span className="text-[13px] text-sev">{r.why}</span> : null}
                {peeking ? (
                  <div className="grid gap-1 text-[13px]" aria-label={`Peek at ${s.title ?? s.project}`}>
                    <p className="m-0 whitespace-pre-wrap">{words ?? "Nothing from Claude yet in this window."}</p>
                    {s.prs?.length ? (
                      <p className="m-0 text-mut">
                        Pull requests:{" "}
                        {s.prs.filter((p) => p.url.startsWith("https://")).map((p) => (
                          <a key={p.url} href={p.url} target="_blank" rel="noreferrer" className="mr-2">
                            #{p.number}
                          </a>
                        ))}
                      </p>
                    ) : null}
                    <div>
                      <button type="button" className="btn text-sm" onClick={() => open(r)}>
                        {s.pendingApprovals > 0 ? "Open the request" : "Open the session"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
