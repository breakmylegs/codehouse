import fs from "node:fs"
import {
  Effort,
  RESOURCE_LEVELS,
  type ResourceLevel,
  type SessionInfo,
} from "@gatehouse/shared/ws-protocol"
import { writeFileAtomic } from "@gatehouse/shared/node"
import { settingsStillLoading } from "./crash.js"
import type { StartSessionOptions } from "./sessions.js"

/** A session that was open, kept so Codehouse brings it back after a restart or an update (owner, 30 Oct). */
/** REV-041 L1: how long a session refused only while the organisation's settings load is kept to bring back. */
export const SETTINGS_KEEP_MS = 24 * 60 * 60_000

/** An entry as it was, without the mark that it has been refused for the settings (it came back). */
const withoutKept = (e: Record<string, unknown> | undefined): Record<string, unknown> => {
  if (!e) return {}
  const { keptSince: _kept, ...rest } = e
  return rest
}

export interface OpenSession {
  /** REV-041 L1: since when it has been kept only because the organisation's settings were still loading. */
  keptSince?: string
  id: string
  cwd: string
  kind?: "chat"
  /** The Claude Code conversation to resume. Absent for a session nothing was said in yet. */
  sdkSessionId?: string
  mode: "default" | "plan" | "acceptEdits" | "auto"
  model?: string
  effort?: Effort
  extreme: boolean
  /** A turn was running, or waiting on you, when this was last written. */
  running: boolean
  /** N35: a routine started it, with no one watching (how it started, never its name). */
  unattended?: boolean
  createdAt: string
  resources?: ResourceLevel
  /** The account it runs on; the main one when absent. */
  account?: string
  /** Paused at the plan limit: it comes back paused, and starts again when the limit resets. */
  paused?: NonNullable<SessionInfo["paused"]>
  /** The chat project it belongs to, and the instructions given for it alone. */
  chatProject?: string
  instructions?: string
  /** A research chat (W1-10). */
  research?: boolean
  /** Ask about code: the code session a chat is about. */
  about?: { id: string; title: string; cwd: string; sdkSessionId?: string }
  /** Review, 19 Dec (Host 7): a Max approval run's turns and spend so far, so a restart carries on counting. */
  carry?: { turns: number; spentUsd: number }
  /** FI-197: the session that started this one, so a bypass still covers it after a restart. */
  startedBy?: string
}

/** A saved run's counts, or nothing when they are not numbers Codehouse understands. */
function readCarry(v: unknown): OpenSession["carry"] {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : undefined
  const turns = o?.turns
  const spent = o?.spentUsd
  if (typeof turns !== "number" || typeof spent !== "number" || !Number.isFinite(turns) || !Number.isFinite(spent) || turns < 0 || spent < 0) return undefined
  return { turns: Math.floor(turns), spentUsd: spent }
}

/** A saved link to a code session, or nothing when it is not one Codehouse understands. */
function readAbout(v: unknown): OpenSession["about"] {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : undefined
  const id = str(o?.id)
  const title = typeof o?.title === "string" ? o.title : undefined
  const cwd = str(o?.cwd)
  if (!id || !ID.test(id) || title === undefined || !cwd) return undefined
  const sdk = str(o?.sdkSessionId)
  return { id, title, cwd, ...(sdk ? { sdkSessionId: sdk } : {}) }
}

const MODES = new Set(["default", "plan", "acceptEdits", "auto"])
const ID = /^[0-9a-f-]{36}$/
const WRITE_AFTER_MS = 250
/**
 * How many come back together. One at a time made the last wait behind the others' whole start (31 Oct: 40 s to
 * nearly 3 minutes each on this laptop, so a third session sat on Starting for minutes). Two keeps the load gentle.
 */
const RESTORE_AT_ONCE = 2

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined)

/** A saved pause, or nothing when it is not a pause Codehouse understands. */
function readPause(v: unknown): OpenSession["paused"] {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : undefined
  if (!o || typeof o.percent !== "number" || typeof o.wasRunning !== "boolean") return undefined
  const until = str(o.until)
  // Review, 19 Dec: the reason is kept. Without it a safety pause (a decoy credential touched, the risk budget spent,
  // the phone) came back as a plan-limit pause, which the limit pauser then lifted by itself.
  const reason = PAUSE_REASONS.find((r) => r === o.reason)
  return { percent: o.percent, wasRunning: o.wasRunning, ...(until ? { until } : {}), ...(reason ? { reason } : {}) }
}

/** The reasons a pause can have besides the plan limit (SessionInfo's paused.reason). */
const PAUSE_REASONS = ["spend", "risk", "heartbeat", "phone", "battery", "storm", "tripwire"] as const

/** An entry as Codehouse can use it, or undefined. Anything it does not know stays in the file for whoever wrote it. */
function read(e: Record<string, unknown>): OpenSession | undefined {
  const id = str(e.id)
  const cwd = str(e.cwd)
  if (!id || !ID.test(id) || !cwd) return undefined
  const sdk = str(e.sdkSessionId)
  const model = str(e.model)
  const effort = Effort.safeParse(e.effort).success ? (e.effort as Effort) : undefined
  return {
    id,
    cwd,
    ...(e.kind === "chat" ? { kind: "chat" as const } : {}),
    ...(sdk ? { sdkSessionId: sdk } : {}),
    // Invariant 3: only the allowed modes come back; anything else starts in Manual.
    mode: MODES.has(String(e.mode)) ? (e.mode as OpenSession["mode"]) : "default",
    ...(model ? { model } : {}),
    ...(effort ? { effort } : {}),
    extreme: e.extreme === true,
    running: e.running === true,
    ...(typeof e.unattended === "boolean" ? { unattended: e.unattended } : {}),
    createdAt: str(e.createdAt) ?? new Date(0).toISOString(),
    ...((RESOURCE_LEVELS as readonly unknown[]).includes(e.resources)
      ? { resources: e.resources as ResourceLevel }
      : {}),
    ...(typeof e.account === "string" && /^[0-9a-f]{8}$/.test(e.account)
      ? { account: e.account }
      : {}),
    ...(readPause(e.paused) ? { paused: readPause(e.paused) } : {}),
    ...(str(e.chatProject) ? { chatProject: str(e.chatProject) } : {}),
    ...(str(e.instructions) ? { instructions: str(e.instructions) } : {}),
    ...(e.research === true ? { research: true } : {}),
    ...(e.kind === "chat" && readAbout(e.about) ? { about: readAbout(e.about) } : {}),
    ...(readCarry(e.carry) ? { carry: readCarry(e.carry) } : {}),
    ...(typeof e.startedBy === "string" && ID.test(e.startedBy) ? { startedBy: e.startedBy } : {}),
  }
}

/**
 * The sessions open now, in %LOCALAPPDATA%\Gatehouse\open-sessions.json. Written a moment after each change, so
 * even a crash or a forced close leaves it current. When Codehouse closes it stops writing first, so the sessions it
 * then closes come back next time. A session you close, or one that fails, leaves the list.
 */
export class OpenSessionsStore {
  readonly #file: string
  readonly #entries = new Map<string, Record<string, unknown>>()
  #frozen = false
  #timer: NodeJS.Timeout | undefined
  #write: Promise<void> = Promise.resolve()

  constructor(file: string) {
    this.#file = file
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(file, "utf8"))
      const list = (raw as { sessions?: unknown } | null)?.sessions
      if (Array.isArray(list))
        for (const e of list)
          if (e && typeof e === "object" && typeof (e as { id?: unknown }).id === "string")
            this.#entries.set((e as { id: string }).id, e as Record<string, unknown>)
    } catch {
      // none yet, or unreadable: nothing to bring back
    }
  }

  /** The sessions to bring back, oldest first, so they return in the order they were opened. */
  list(): OpenSession[] {
    return [...this.#entries.values()]
      .map(read)
      .filter((e): e is OpenSession => e !== undefined)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  /** A session's latest state, from the manager's session events. */
  note(info: SessionInfo): void {
    if (this.#frozen) return
    // Owner, 17 Dec: closed by Windows as it restarts or shuts down, not failed. It stays, so it comes back, carrying
    // on if it was working. Before, a restart left most sessions closed (their processes end before Codehouse does).
    if (info.state === "error" && info.closedByWindows) {
      const kept = this.#entries.get(info.id)
      if (kept) {
        this.#entries.set(info.id, { ...kept, running: info.closedByWindows.wasRunning })
        this.#later()
      }
      return
    }
    // R-473: refused only because Claude Code was still loading the organisation's settings (after every retry): kept as
    // it was, so the next start brings it back. Before, such a session was lost for good and came back as a new one.
    // REV-041 L1: not for ever. Refused like this for a day on end, it is dropped as any other failure is.
    if (info.state === "error" && settingsStillLoading(info.error ?? "")) {
      const kept = this.#entries.get(info.id)
      if (!kept) return
      const keptSince = typeof kept.keptSince === "string" ? kept.keptSince : undefined
      const since = keptSince ? Date.parse(keptSince) : NaN
      if (Number.isFinite(since) && Date.now() - since > SETTINGS_KEEP_MS) this.#entries.delete(info.id)
      else if (!keptSince) this.#entries.set(info.id, { ...kept, keptSince: new Date().toISOString() })
      else return
      this.#later()
      return
    }
    if (info.state === "ended" || info.state === "error") this.#entries.delete(info.id)
    else
      this.#entries.set(info.id, {
        ...withoutKept(this.#entries.get(info.id)),
        id: info.id,
        cwd: info.cwd,
        ...(info.kind === "chat" ? { kind: "chat" } : {}),
        ...(info.sdkSessionId ? { sdkSessionId: info.sdkSessionId } : {}),
        mode: info.mode,
        ...(info.model ? { model: info.model } : {}),
        ...(info.effort ? { effort: info.effort } : {}),
        extreme: info.extreme === true,
        running: info.state === "running" || info.state === "waiting",
        createdAt: info.createdAt,
        ...(info.resources ? { resources: info.resources } : {}),
        ...(info.account ? { account: info.account } : {}),
        // Always written, so a pause that ended is not kept from the entry before.
        paused: info.paused,
        ...(info.chatProject ? { chatProject: info.chatProject } : {}),
        ...(info.instructions ? { instructions: info.instructions } : {}),
        ...(info.research ? { research: true } : {}),
        ...(info.about ? { about: info.about } : {}),
        // Always written, so a run that ended (or a new message's fresh run) is not kept from the entry before.
        carry: info.carryOn && !info.carryOn.ended ? { turns: info.carryOn.turns, spentUsd: info.carryOn.spentUsd } : undefined,
        // N35: how it started, so a finished routine run is archived rather than brought back (written for every
        // session, so an entry from before the marker is told apart from one that was not a routine's).
        unattended: (info as { unattended?: boolean }).unattended === true,
        ...(info.startedBy ? { startedBy: info.startedBy } : {}),
      })
    this.#later()
  }

  /** One that could not be brought back: it is not tried again. */
  forget(id: string): void {
    if (this.#frozen) return
    this.#entries.delete(id)
    this.#later()
  }

  /** Codehouse is closing: from here on nothing changes, and what is on disk is what comes back. */
  async freeze(): Promise<void> {
    if (this.#frozen) return
    clearTimeout(this.#timer)
    this.#timer = undefined
    await this.#flush()
    this.#frozen = true
  }

  /** Writes what is pending now. */
  async flush(): Promise<void> {
    clearTimeout(this.#timer)
    this.#timer = undefined
    await this.#flush()
  }

  #later(): void {
    if (this.#timer) return
    this.#timer = setTimeout(() => {
      this.#timer = undefined
      void this.#flush()
    }, WRITE_AFTER_MS)
  }

  #flush(): Promise<void> {
    const text =
      JSON.stringify({ version: 1, sessions: [...this.#entries.values()] }, null, 2) + "\n"
    this.#write = this.#write.then(() => writeFileAtomic(this.#file, text)).catch(() => undefined)
    return this.#write
  }
}

export interface RestoreDeps {
  start: (o: StartSessionOptions) => Promise<unknown>
  /** Shows a session as coming back before it starts, so the window lists every one at once (owner, 31 Oct). */
  expect?: (o: StartSessionOptions) => void
  killed: () => boolean
  /** Records that a session came back, and with what settings (invariant 13). */
  audit: (o: OpenSession) => Promise<unknown>
  log: (line: string) => void
  /**
   * Everworld R-398 (owner FI-100, 30 Dec: "Everworld sessions starting after a codehouse restart should be the top
   * priority then the codehouse sessions and then everything else"): folders, first first, whose sessions come back
   * before the rest (the setting restorePriority). Empty: the order they were in.
   */
  priority?: () => readonly string[]
  /** N35 clean-up: archives a session (kept, never deleted), so a finished routine run is not brought back. */
  archive?: (o: OpenSession) => Promise<void>
  /** N35 one-off: an entry saved before runs were marked, which is one (decided by Everworld's HQ folder, not a name). */
  legacyWorker?: (o: OpenSession) => boolean
}

/** The tier of a folder: the index of the first priority folder it is in, or the number of them when none. */
export function restoreTier(cwd: string, priority: readonly string[]): number {
  const norm = (p: string) => p.replace(/[\\/]+$/, "").replace(/\//g, "\\").toLowerCase()
  const c = norm(cwd)
  const i = priority.findIndex((p) => {
    const f = norm(p)
    return f.length > 0 && (c === f || c.startsWith(`${f}\\`))
  })
  return i < 0 ? priority.length : i
}

/**
 * Brings back the sessions that were open when Codehouse last closed, each with its id, conversation and settings. Two
 * at a time, so the Claude Code processes start gently. One that cannot come back is dropped from the list; it is
 * still under Earlier sessions. With the kill switch engaged nothing starts, and the list waits for next time.
 */
export async function restoreOpenSessions(
  store: OpenSessionsStore,
  d: RestoreDeps,
): Promise<number> {
  // N35 clean-up (Everworld R-438/R-447, owner FI-124): a routine's run that was not working when Codehouse closed has
  // finished; it is archived (kept in full under Earlier sessions, never deleted) rather than brought back. On 30 Dec
  // 116 of 129 sessions brought back were such runs, two at a time at about 50 s each, so "Starting" sat for an hour.
  // A run that was working comes back as before. Entries saved before runs were marked are retired by `legacyWorker`.
  if (d.archive) {
    let retired = 0
    for (const o of store.list()) {
      if (o.running || !(o.unattended === true || (o.unattended === undefined && d.legacyWorker?.(o) === true))) continue
      try {
        await d.archive(o)
      } catch (e) {
        d.log(`restore: could not archive finished run ${o.id}: ${(e as Error).message}`)
      }
      store.forget(o.id)
      retired++
    }
    if (retired) d.log(`restore: ${retired} finished routine run(s) archived rather than brought back`)
  }
  const priority = d.priority?.() ?? []
  // R-398: by tier, and within a tier those that were working first; otherwise in the order they were (a stable sort).
  const tierOf = new Map(store.list().map((o) => [o.id, restoreTier(o.cwd, priority)]))
  const list = store
    .list()
    .map((o, i) => ({ o, i }))
    // REV-018 F3: with no priority set, the order they were in, as before (working ones first only within a tier).
    .sort((a, b) =>
      priority.length ? tierOf.get(a.o.id)! - tierOf.get(b.o.id)! || Number(b.o.running) - Number(a.o.running) || a.i - b.i : a.i - b.i,
    )
    .map((x) => x.o)
  if (list.length === 0) return 0
  const restoreStarted = Date.now()
  const tierLeft = new Map<number, number>()
  for (const o of list) tierLeft.set(tierOf.get(o.id)!, (tierLeft.get(tierOf.get(o.id)!) ?? 0) + 1)
  // N25: how long each tier took to be back, from the start of the restore, for the "all back within 2 minutes" target.
  // REV-018 F4: a tier's line says how many of its sessions could not be brought back.
  const tierFailed = new Map<number, number>()
  const tierDone = (o: OpenSession, ok: boolean) => {
    const t = tierOf.get(o.id)!
    if (!ok) tierFailed.set(t, (tierFailed.get(t) ?? 0) + 1)
    const n = (tierLeft.get(t) ?? 1) - 1
    tierLeft.set(t, n)
    if (n === 0 && priority.length) {
      const failed = tierFailed.get(t) ?? 0
      d.log(
        `restore: ${t < priority.length ? priority[t] : "every other folder"} done in ${Math.round((Date.now() - restoreStarted) / 1000)} s${failed ? `; ${failed} session(s) could not be brought back` : ""}`,
      )
    }
  }
  if (d.killed()) {
    d.log(`kill switch engaged: ${list.length} open session(s) wait until it is re-armed`)
    return 0
  }
  const options = (o: OpenSession): StartSessionOptions => ({
    cwd: o.cwd,
    ...(o.kind ? { kind: o.kind } : {}),
    mode: o.mode,
    ...(o.model ? { model: o.model } : {}),
    ...(o.effort ? { effort: o.effort } : {}),
    extreme: o.extreme,
    ...(o.resources ? { resources: o.resources } : {}),
    ...(o.account ? { account: o.account } : {}),
    ...(o.chatProject ? { chatProject: o.chatProject } : {}),
    ...(o.instructions ? { instructions: o.instructions } : {}),
    ...(o.research ? { research: true } : {}),
    ...(o.about ? { about: o.about } : {}),
    ...(o.sdkSessionId ? { resume: o.sdkSessionId } : {}),
    // REV-053 M1, REV-038 M2 (QA-006): a routine's run brought back after a restart stays a worker: unattended, so
    // HQ's lock and the refusals of a session no one watches still hold. Before, it came back attended, was saved so,
    // and could be typed in and approved like the founder's own sessions.
    ...(o.unattended ? { unattended: true } : {}),
    ...(o.startedBy ? { startedBy: o.startedBy } : {}),
    restore: {
      id: o.id,
      createdAt: o.createdAt,
      wasRunning: o.running,
      ...(o.paused ? { paused: o.paused } : {}),
      ...(o.carry ? { carry: o.carry } : {}),
    },
  })
  // Every one is listed first, as starting; then they start a couple at a time.
  for (const o of list) d.expect?.(options(o))
  let n = 0
  let next = 0
  const worker = async (): Promise<void> => {
    for (let o = list[next++]; o; o = list[next++]) {
      const began = Date.now()
      let ok = false
      try {
        await d.start(options(o))
        n++
        ok = true
        d.log(`session ${o.id} came back after ${Math.round((Date.now() - began) / 1000)} s`)
        await d.audit(o).catch(() => undefined)
      } catch (e) {
        d.log(`session ${o.id} was not brought back: ${(e as Error).message}`)
        // R-473: kept for the next start when Claude Code was only still loading the organisation's settings.
        if (!settingsStillLoading((e as Error).message)) store.forget(o.id)
      }
      tierDone(o, ok)
    }
  }
  await Promise.all(Array.from({ length: Math.min(RESTORE_AT_ONCE, list.length) }, worker))
  return n
}
