/**
 * Uplift phase 3 (owner, 17 Nov): the board across computers and the one inbox. CNW asks each connected computer for
 * its state (its Host's GET /api/state, as the desktop reads it) and keeps only what the board shows: how many
 * sessions are working or waiting, what waits on you, the kill switch and safe mode. Transcripts never reach the board.
 */

/** At risk 85 and over, a request is Severe: allowing it from CNW wants a recent sign-in (owner, 17 Nov). */
export const SEVERE_RISK = 85
/** How recent a sign-in must be to allow a Severe request: five minutes. */
export const FRESH_MS = 5 * 60_000

export interface Waiting {
  computer: string
  computerLabel: string
  requestId: string
  kind: "permission" | "question" | "plan"
  sessionId: string
  project: string
  tool: string
  /** The command, path or address, from the computer's redacted copy, cut to 300 characters. */
  what: string
  reason: string
  ruleId: string
  risk: number
  since: string
  expiresAt?: string
}

/**
 * O56, the fleet view (owner, 25 Nov; docs/design/cnw-features.md): one session on one computer, from what the computer
 * already sends for the board (its GET /api/state), never a transcript. Stalled: working by its own account, but nothing
 * from it for longer than the owner's setting.
 */
export type FleetState = "waiting" | "working" | "stalled" | "starting" | "idle" | "error" | "ended"
export interface FleetSession {
  computer: string
  computerLabel: string
  sessionId: string
  title: string
  project: string
  state: FleetState
  kind: "code" | "chat"
  branch?: string
  model?: string
  /** How full its context is, 0 to 100, as the computer last read it. */
  contextPct?: number
  /** When it last did something, ISO. */
  activeAt?: string
  /** Pull requests it opened, newest last. */
  prs?: Array<{ url: string; number: number }>
  /** Requests of its waiting on you. */
  waiting: number
}

/** How long a working session may say nothing before the fleet view calls it stalled (owner's setting; 10 minutes). */
export const STALL_MS = 10 * 60_000

export interface BoardRow {
  id: string
  label: string
  /** Tags given on You: the board groups by the first. */
  tags?: string[]
  online: boolean
  lastSeen?: number
  version?: string
  needsUpdate?: "cnw" | "codehouse"
  /** ADR 0020: this computer refused CNW's certificate, and said so (signed), when. */
  refused?: { at: number; reason: "certificate" }
  /** Absent when the computer is offline or did not answer. */
  sessions?: { total: number; working: number; waiting: number }
  waiting: Waiting[]
  /** O56: each of its sessions, for the fleet view. Absent when it is offline or did not answer. */
  fleet?: FleetSession[]
  kill?: boolean
  safeMode?: boolean
  /** Why there is nothing more: offline, or it did not answer. */
  note?: string
  /** O64: when this pairing was made; another pairing of the same computer was made after it; never connected while a newer one has, since. */
  pairedAt?: string
  newer?: true
  staleSince?: number
}

/** O56: one session as the fleet view shows it, from the computer's own SessionInfo; anything unexpected left out. */
export function fleetSession(c: { id: string; label: string }, raw: Record<string, unknown>, waiting: number, now: number, stallMs = STALL_MS): FleetSession | undefined {
  const sessionId = str(raw.id, 100)
  if (!sessionId) return undefined
  const st = str(raw.state, 20)
  const activeAt = str(raw.activeAt, 40) || str(raw.createdAt, 40)
  const quiet = activeAt ? now - (Date.parse(activeAt) || now) : 0
  const state: FleetState =
    st === "waiting" || waiting > 0
      ? "waiting"
      : st === "running"
        ? quiet > stallMs
          ? "stalled"
          : "working"
        : st === "starting" || st === "error" || st === "ended"
          ? st
          : "idle"
  const branch = str(obj(raw.worktree).branch, 120)
  const pct = typeof raw.contextPct === "number" && Number.isFinite(raw.contextPct) ? Math.max(0, Math.min(100, Math.round(raw.contextPct))) : undefined
  const prs = Array.isArray(raw.prs)
    ? raw.prs
        .map(obj)
        .filter((p) => typeof p.url === "string" && /^https:\/\/[^\s"<>]+\/pull\/\d+$/.test(p.url))
        .slice(-5)
        .map((p) => ({ url: str(p.url, 300), number: typeof p.number === "number" ? p.number : Number(/\/pull\/(\d+)$/.exec(String(p.url))?.[1] ?? 0) }))
    : []
  return {
    computer: c.id,
    computerLabel: c.label,
    sessionId,
    title: str(raw.title, 160) || str(raw.project, 120),
    project: str(raw.project, 120),
    state,
    kind: raw.kind === "chat" ? "chat" : "code",
    ...(branch ? { branch } : {}),
    ...(str(raw.model, 80) ? { model: str(raw.model, 80) } : {}),
    ...(pct !== undefined ? { contextPct: pct } : {}),
    ...(activeAt ? { activeAt } : {}),
    ...(prs.length ? { prs } : {}),
    waiting,
  }
}

const FLEET_RANK: Record<FleetState, number> = { waiting: 0, stalled: 1, error: 2, working: 3, starting: 4, idle: 5, ended: 6 }

/** O56: every session on every computer, what needs you first, then by when it last did something, newest first. */
export function fleetOrder(rows: BoardRow[]): FleetSession[] {
  return rows
    .flatMap((r) => r.fleet ?? [])
    .sort((a, b) => FLEET_RANK[a.state] - FLEET_RANK[b.state] || (Date.parse(b.activeAt ?? "") || 0) - (Date.parse(a.activeAt ?? "") || 0))
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const str = (v: unknown, max = 300): string => (typeof v === "string" ? v.slice(0, max) : "")

/** The one line that says what a request would do, from its redacted input. */
export function whatOf(tool: string, input: unknown): string {
  const i = obj(input)
  const pick = [i.command, i.file_path, i.path, i.url, i.pattern, i.query, i.description].find((v) => typeof v === "string" && v)
  return str(pick ?? (tool ? tool : ""))
}

/** A computer's GET /api/state, kept to what the board needs. Anything unexpected is left out, never trusted. */
export function summarise(c: { id: string; label: string }, state: unknown, now = Date.now(), stallMs = STALL_MS): Pick<BoardRow, "sessions" | "waiting" | "fleet" | "kill" | "safeMode"> {
  const s = obj(state)
  const sessions = Array.isArray(s.sessions) ? s.sessions.map(obj) : []
  const pending = Array.isArray(s.pending) ? s.pending.map(obj) : []
  const health = obj(s.health)
  const waiting: Waiting[] = []
  for (const p of pending) {
    const r = obj(p.request)
    const v = obj(r.verdict)
    const requestId = str(r.id, 100)
    if (!requestId) continue
    const kind = r.kind === "question" || r.kind === "plan" ? r.kind : "permission"
    const tool = str(r.toolName, 80)
    waiting.push({
      computer: c.id,
      computerLabel: c.label,
      requestId,
      kind,
      sessionId: str(r.sessionId, 100),
      project: str(r.project, 120),
      tool,
      what: whatOf(tool, r.input),
      reason: str(v.reason, 500),
      ruleId: str(v.ruleId, 120),
      risk: typeof v.risk === "number" && Number.isFinite(v.risk) ? Math.max(0, Math.min(100, Math.round(v.risk))) : 100,
      since: str(r.createdAt, 40),
      ...(typeof p.hardDeadline === "string" ? { expiresAt: str(p.hardDeadline, 40) } : {}),
    })
  }
  const kill = obj(health.killSwitch).engaged === true
  const safeMode = obj(health.safeMode).on === true
  return {
    sessions: {
      total: sessions.filter((x) => x.state !== "ended").length,
      working: sessions.filter((x) => x.state === "running").length,
      waiting: sessions.filter((x) => x.state === "waiting").length,
    },
    waiting,
    // O56: each session, ended ones from the last day only, so the fleet view is about now.
    fleet: sessions
      .filter((x) => x.state !== "ended" || now - (Date.parse(str(x.activeAt, 40) || str(x.createdAt, 40)) || 0) < 86_400_000)
      .map((x) => fleetSession(c, x, waiting.filter((w) => w.sessionId === str(x.id, 100)).length, now, stallMs))
      .filter((x): x is FleetSession => x !== undefined),
    ...(kill ? { kill } : {}),
    ...(safeMode ? { safeMode } : {}),
  }
}

/**
 * The board's order: computers with something waiting first (the oldest wait first), then working, then the rest,
 * then those offline. The inbox: every waiting request, oldest first.
 */
export function order(rows: BoardRow[]): { board: BoardRow[]; inbox: Waiting[]; fleet: FleetSession[] } {
  const oldest = (r: BoardRow) => (r.waiting.length ? Math.min(...r.waiting.map((w) => Date.parse(w.since) || Infinity)) : Infinity)
  const rank = (r: BoardRow) => (!r.online ? 3 : r.waiting.length ? 0 : (r.sessions?.working ?? 0) > 0 ? 1 : 2)
  const board = [...rows].sort((a, b) => rank(a) - rank(b) || oldest(a) - oldest(b) || a.label.localeCompare(b.label))
  const inbox = rows.flatMap((r) => r.waiting).sort((a, b) => (Date.parse(a.since) || 0) - (Date.parse(b.since) || 0))
  return { board, inbox, fleet: fleetOrder(rows) }
}
