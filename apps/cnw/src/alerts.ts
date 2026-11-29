import type { BoardRow, FleetState } from "./board.js"

/**
 * O56, feature 2 (owner, 25 Nov; ADR 0025): what Neighbourhood Watch can tell you about, beside a request newly waiting
 * on you. Each channel and each device chooses its kinds; one saved before these existed tells only of requests waiting
 * (needs-me), as it always did. Everything here is worked out from two looks at the board, a few seconds apart: nothing
 * new is asked of a computer and nothing is kept but the last look.
 */
export const ALERT_KINDS = ["needs-me", "finished", "pr", "error", "stalled", "offline", "outdated", "budget"] as const
export type AlertKind = (typeof ALERT_KINDS)[number]

/** What a channel or device saved before O56 tells: requests waiting, nothing else. */
export const DEFAULT_KINDS: readonly AlertKind[] = ["needs-me"]

export const KIND_LABEL: Record<AlertKind, string> = {
  "needs-me": "Needs me",
  finished: "Finished",
  pr: "Pull request opened",
  error: "Stopped with an error",
  stalled: "Stalled",
  offline: "Computer offline",
  outdated: "Codehouse out of date",
  budget: "Budget reached",
}

/** The kinds as saved, checked: unknown ones dropped, none at all meaning the default. Read tolerantly (older and newer). */
export function kindsOf(raw: unknown): AlertKind[] {
  const list = Array.isArray(raw) ? raw.filter((k): k is AlertKind => (ALERT_KINDS as readonly string[]).includes(k as string)) : []
  return list.length ? [...new Set(list)] : [...DEFAULT_KINDS]
}

/** One look at a computer, kept until the next. */
export interface Snapshot {
  online: boolean
  outdated: boolean
  sessions: Map<string, { state: FleetState; prs: number }>
}

export function snapshotOf(row: BoardRow): Snapshot {
  return {
    online: row.online,
    outdated: row.needsUpdate === "codehouse",
    sessions: new Map((row.fleet ?? []).map((s) => [s.sessionId, { state: s.state, prs: s.prs?.length ?? 0 }])),
  }
}

export interface AlertEvent {
  kind: Exclude<AlertKind, "needs-me">
  /** The computer it is about; empty for one about several (a budget for every computer or a project). */
  computer: string
  title: string
  body: string
  /** Where the notification opens: the session, or the computer's row. */
  url: string
  /** Stable for one happening, so a device shows it once (the notification's tag). */
  tag: string
  /** O56, 5: for the activity feed, the session and project it is about, when it is about one. */
  session?: string
  project?: string
}

const BUSY: readonly FleetState[] = ["working", "starting", "waiting", "stalled"]

/**
 * What changed between two looks at one computer. The first look tells nothing, a session seen for the first time
 * tells nothing, and a computer that did not answer (online, but no sessions read) keeps its sessions from before.
 */
export function alertEvents(before: Snapshot | undefined, row: BoardRow): AlertEvent[] {
  if (!before) return []
  const out: AlertEvent[] = []
  const at = (sessionId: string) => `/app/?computer=${encodeURIComponent(row.id)}&session=${encodeURIComponent(sessionId)}`
  if (before.online && !row.online)
    out.push({ kind: "offline", computer: row.id, title: `${row.label} is offline`, body: "It stopped answering Neighbourhood Watch.", url: "/#board", tag: `${row.id}/offline` })
  if (!before.outdated && row.needsUpdate === "codehouse")
    out.push({ kind: "outdated", computer: row.id, title: `${row.label} needs an update`, body: "Its Codehouse is older than the newest release.", url: "/#board", tag: `${row.id}/outdated` })
  for (const s of row.fleet ?? []) {
    const was = before.sessions.get(s.sessionId)
    if (!was) continue
    const where = `${s.title || "A session"} in ${s.project || "its folder"}`
    if (s.state !== was.state) {
      if (s.state === "error")
        out.push({ kind: "error", computer: row.id, title: `${row.label}: stopped with an error`, body: where, url: at(s.sessionId), tag: `${row.id}/${s.sessionId}/error` , session: s.sessionId, project: s.project })
      else if (s.state === "stalled")
        out.push({ kind: "stalled", computer: row.id, title: `${row.label}: stalled`, body: `${where} has said nothing for a while.`, url: at(s.sessionId), tag: `${row.id}/${s.sessionId}/stalled` , session: s.sessionId, project: s.project })
      else if (s.state === "idle" && BUSY.includes(was.state))
        out.push({ kind: "finished", computer: row.id, title: `${row.label}: finished`, body: where, url: at(s.sessionId), tag: `${row.id}/${s.sessionId}/finished` , session: s.sessionId, project: s.project })
    }
    const prs = s.prs ?? []
    if (prs.length > was.prs) {
      const pr = prs[prs.length - 1]!
      out.push({ kind: "pr", computer: row.id, title: `${row.label}: pull request #${pr.number}`, body: where, url: pr.url, tag: `${row.id}/${s.sessionId}/pr/${pr.number}` , session: s.sessionId, project: s.project })
    }
  }
  return out
}

/** The next snapshot: a computer online that did not answer keeps the sessions it had, so nothing is told twice. */
export function nextSnapshot(before: Snapshot | undefined, row: BoardRow): Snapshot {
  const now = snapshotOf(row)
  if (row.online && !row.fleet && before) return { ...now, sessions: before.sessions }
  return now
}
