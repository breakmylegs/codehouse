import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { folderExample, isFullFolder, writeFileAtomic } from "@gatehouse/shared/node" // Mac fork: folders
import type { Trigger } from "./routine-triggers.js"
import { checkFilters, hashHookToken, isTokenHash, newHookToken } from "./webhooks.js"

/**
 * B34: local routines. A routine is a prompt for a folder, started as a normal session on the days and at the time you
 * choose, while Codehouse is open. It starts through the same path as any session, so the kill switch, the sign-in
 * and organisation check, the session limit and every rule apply; with Extreme approval its turn and spending limits
 * do too. Kept in %LOCALAPPDATA%\Gatehouse\routines.json, read tolerantly.
 *
 * A routine may instead start on a new commit in its folder, or when files in it change (routine-triggers.ts). Those
 * are kept apart, under `triggered`, so a version from before them keeps them as they are and never runs them on a
 * schedule.
 */
export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const
export type Day = (typeof DAYS)[number]

export interface Routine {
  id: string
  name: string
  folder: string
  prompt: string
  /** "HH:MM", local time. */
  time: string
  days: Day[]
  extreme?: boolean
  enabled: boolean
  /** Started by a new commit or by files changing, not by the clock; time and days are then not used. */
  trigger?: Trigger
  /** G23: each run works in a new git worktree of its folder, so it never touches your checkout. */
  worktree?: boolean
  /** G32: it may be started from the paired phone, by its name only, signed with the passkey. */
  phone?: boolean
  /** The local day ("YYYY-MM-DD") it last ran, so it runs once a day at most. */
  lastRun?: string
  /** T-119: once only, at this local time ("YYYY-MM-DDTHH:MM"), instead of on days. */
  once?: string
  /**
   * R-314 (Everworld, 29 Dec): every N minutes (5 to 1440), on `days` (none: every day), within `between` when set. A run
   * is skipped while the same routine's last session is still going.
   */
  every?: number
  /** R-314: local "HH:MM" hours an interval routine runs in; one that ends before it starts runs past midnight. */
  between?: { start: string; end: string }
  /** R-314: when an interval routine last started (ISO). */
  lastRunAt?: string
  /** R-337: false keeps an interval routine's quiet runs in the Sessions list; otherwise they are archived. */
  archiveQuiet?: boolean
  /** R-337: how many quiet runs were archived on its last day of runs. */
  quiet?: { day: string; count: number }
  /** T-119: where each run goes: a new conversation (the default), or the last run's, carried on while it is open. */
  into?: "new" | "continue"
  /**
   * The account its sessions run on (owner, 4 Dec: a routine saved while you worked on an added account started on the
   * main one, which was not signed in, and failed). Absent: the account your most recent session used.
   */
  account?: string
  /** Why its last start failed, and when, until it next starts; shown in Settings, Routines. */
  lastError?: { at: string; message: string }
}

/** G23: one time a routine ran, for the review inbox in Settings. */
export interface RoutineRun {
  routineId: string
  name: string
  sessionId: string
  at: string
  /** The worktree's branch, when it ran in one. */
  branch?: string
}

const MAX_RUNS = 50

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const MAX_ROUTINES = 50

export class RoutineError extends Error {}

/** A routine as given, checked: anything wrong is refused with a reason in words. */
const ACCOUNT = /^[\w-]{1,20}$/

/** A routine as it may be saved, with the account it runs on when one is named. */
export function checkRoutine(r: Partial<Routine>): Omit<Routine, "id" | "lastRun" | "lastError" | "lastRunAt" | "quiet"> {
  const ok = checkSchedule(r)
  return typeof r.account === "string" && ACCOUNT.test(r.account) ? { ...ok, account: r.account } : ok
}

function checkSchedule(r: Partial<Routine>): Omit<Routine, "id" | "lastRun" | "lastError" | "account"> {
  const name = String(r.name ?? "").trim()
  const folder = String(r.folder ?? "").trim()
  const prompt = String(r.prompt ?? "").trim()
  if (!name || name.length > 60)
    throw new RoutineError("A routine needs a name of up to 60 characters.")
  if (!isFullFolder(folder)) // Mac fork: a Mac's /Users/... too
    throw new RoutineError(`A routine needs a full folder path, such as ${folderExample("shop")}.`)
  if (!prompt || prompt.length > 8000)
    throw new RoutineError("A routine needs a prompt of up to 8,000 characters.")
  const kind = (r.trigger as { kind?: unknown } | undefined)?.kind
  if (r.trigger !== undefined && kind !== "commit" && kind !== "files" && kind !== "webhook")
    throw new RoutineError("A routine starts on a schedule, a new commit, files changing, or a call from a program on this computer.")
  // T-120: started by a program on this computer calling its address; its token is kept only as a hash.
  if (kind === "webhook") {
    const t = r.trigger as { tokenHash?: unknown; filters?: unknown }
    const filters = checkFilters(t.filters)
    if (typeof filters === "string") throw new RoutineError(filters)
    return {
      name,
      folder,
      prompt,
      time: "00:00",
      days: [],
      ...(r.extreme ? { extreme: true } : {}),
      ...(r.worktree === true ? { worktree: true } : {}),
      ...(r.phone === true ? { phone: true } : {}),
      ...(r.into === "continue" ? { into: "continue" as const } : {}),
      enabled: r.enabled !== false,
      trigger: { kind, ...(isTokenHash(t.tokenHash) ? { tokenHash: t.tokenHash } : {}), ...(filters.length ? { filters } : {}) },
    }
  }
  if (kind === "commit" || kind === "files")
    return {
      name,
      folder,
      prompt,
      time: TIME.test(String(r.time ?? "")) ? String(r.time) : "00:00",
      days: [],
      ...(r.extreme ? { extreme: true } : {}),
      ...(r.worktree === true ? { worktree: true } : {}),
      ...(r.phone === true ? { phone: true } : {}),
      enabled: r.enabled !== false,
      trigger: { kind },
    }
  const into = r.into === "continue" ? { into: "continue" as const } : {}
  // R-314: every N minutes, on chosen days (none: every day), within chosen hours if set.
  if (r.every !== undefined) {
    const every = Number(r.every)
    if (!Number.isInteger(every) || every < 5 || every > 1440)
      throw new RoutineError("An interval routine runs every 5 to 1,440 minutes.")
    const b = r.between
    if (b !== undefined && !(b && TIME.test(String(b.start)) && TIME.test(String(b.end))))
      throw new RoutineError("An interval routine's hours are HH:MM, such as 08:00 and 20:00.")
    const days = [...new Set((r.days ?? []).filter((d): d is Day => (DAYS as readonly string[]).includes(d)))]
    return {
      name,
      folder,
      prompt,
      time: "00:00",
      days,
      every,
      ...(b ? { between: { start: String(b.start), end: String(b.end) } } : {}),
      ...(r.archiveQuiet === false ? { archiveQuiet: false } : {}),
      ...into,
      ...(r.extreme ? { extreme: true } : {}),
      ...(r.worktree === true ? { worktree: true } : {}),
      ...(r.phone === true ? { phone: true } : {}),
      enabled: r.enabled !== false,
    }
  }
  // T-119: once, at a date and time, instead of on days.
  if (r.once !== undefined) {
    const once = String(r.once)
    if (!ONCE.test(once) || Number.isNaN(new Date(once).getTime()))
      throw new RoutineError("A one-off routine needs a date and time, such as 2026-12-01T09:00.")
    return {
      name,
      folder,
      prompt,
      time: once.slice(11),
      days: [],
      once,
      ...into,
      ...(r.extreme ? { extreme: true } : {}),
      ...(r.worktree === true ? { worktree: true } : {}),
      ...(r.phone === true ? { phone: true } : {}),
      enabled: r.enabled !== false,
    }
  }
  if (!TIME.test(String(r.time ?? "")))
    throw new RoutineError("A routine needs a time, such as 07:30.")
  const days = [
    ...new Set((r.days ?? []).filter((d): d is Day => (DAYS as readonly string[]).includes(d))),
  ]
  if (!days.length) throw new RoutineError("A routine needs at least one day.")
  return {
    name,
    folder,
    prompt,
    time: String(r.time),
    days,
    ...into,
    ...(r.extreme ? { extreme: true } : {}),
    ...(r.worktree === true ? { worktree: true } : {}),
    ...(r.phone === true ? { phone: true } : {}),
    enabled: r.enabled !== false,
  }
}

/**
 * How a routine's session starts: in its folder, in Manual mode, on its account (or, for one saved before routines kept
 * an account, the one your most recent session used), with Extreme approval and a new worktree if set.
 */
export function routineSessionOptions(r: Routine, fallbackAccount?: string): {
  cwd: string
  mode: "default"
  account?: string
  extreme?: true
  worktree?: Record<string, never>
  unattended: true
} {
  const account = r.account ?? fallbackAccount
  return {
    cwd: r.folder,
    mode: "default",
    // Owner, 27 Dec (R-278): no one is watching a routine's session; your rules may refuse what would ask in it.
    unattended: true,
    ...(account && account !== "main" ? { account } : {}),
    // N1/N3 (Everworld, R-354, 29 Dec): an interval routine's run is one task, then stop. Max approval's keep-going loop
    // would turn it into hours of automatic turns and hold every later run, so it never applies to one.
    ...(r.extreme && !r.every ? { extreme: true as const } : {}),
    // G23: a run in a worktree of its own never touches your checkout.
    ...(r.worktree ? { worktree: {} } : {}),
  }
}

const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

const ONCE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/

/** Whether a routine is due now: on one of its days, at or after its time today, and not run today. */
export function isDue(r: Routine, now: Date): boolean {
  if (!r.enabled || r.trigger) return false
  // R-314: every N minutes since it last started, on its days and within its hours.
  if (r.every) {
    if (r.days.length && !r.days.includes(DAYS[now.getDay()]!)) return false
    if (r.between) {
      const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
      const n = now.getHours() * 60 + now.getMinutes()
      const s = mins(r.between.start)
      const e = mins(r.between.end)
      if (s !== e && (s < e ? !(n >= s && n < e) : !(n >= s || n < e))) return false
    }
    const last = r.lastRunAt ? Date.parse(r.lastRunAt) : Number.NaN
    return Number.isNaN(last) || now.getTime() - last >= r.every * 60_000
  }
  // T-119: a one-off runs once, within the hour after its time, and never again.
  if (r.once) {
    if (r.lastRun) return false
    const at = new Date(r.once).getTime()
    return now.getTime() >= at && now.getTime() - at < 3_600_000
  }
  if (!r.days.includes(DAYS[now.getDay()]!)) return false
  if (r.lastRun === localDay(now)) return false
  // Within the hour after its time: a laptop asleep at 07:30 and woken at 07:40 still runs it, one woken at noon does not.
  const [h, m] = r.time.split(":").map(Number) as [number, number]
  const minutes = now.getHours() * 60 + now.getMinutes() - (h * 60 + m)
  return minutes >= 0 && minutes < 60
}

export class RoutineStore {
  readonly #file: string
  #all: Routine[] = []
  #runs: RoutineRun[] = []
  #extra: Record<string, unknown> = {}

  constructor(file: string) {
    this.#file = file
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>
      const { routines, triggered, runs, ...rest } = raw
      this.#extra = rest
      for (const x of (Array.isArray(runs) ? runs : []) as Array<Partial<RoutineRun>>)
        if (
          typeof x.routineId === "string" &&
          typeof x.sessionId === "string" &&
          typeof x.at === "string"
        )
          this.#runs.push({
            routineId: x.routineId,
            name: typeof x.name === "string" ? x.name : "",
            sessionId: x.sessionId,
            at: x.at,
            ...(typeof x.branch === "string" ? { branch: x.branch } : {}),
          })
      for (const list of [routines, triggered])
        for (const x of (Array.isArray(list) ? list : []) as Array<Partial<Routine>>) {
          try {
            const ok = checkRoutine(x)
            if (typeof x.id === "string")
              this.#all.push({
                id: x.id,
                ...ok,
                ...(typeof x.lastRun === "string" ? { lastRun: x.lastRun } : {}),
                ...(typeof x.lastRunAt === "string" ? { lastRunAt: x.lastRunAt } : {}),
                ...(x.quiet && typeof x.quiet.day === "string" && Number.isInteger(x.quiet.count) ? { quiet: { day: x.quiet.day, count: x.quiet.count } } : {}),
                ...(x.lastError && typeof x.lastError.at === "string" && typeof x.lastError.message === "string"
                  ? { lastError: { at: x.lastError.at, message: x.lastError.message.slice(0, 500) } }
                  : {}),
              })
          } catch {
            // one a newer version wrote, or a broken one: left out, not lost on the next save
          }
        }
    } catch {
      // none yet
    }
  }

  list(): Routine[] {
    return this.#all.map((r) => ({ ...r }))
  }

  async #save(): Promise<void> {
    fs.mkdirSync(path.dirname(this.#file), { recursive: true })
    await writeFileAtomic(
      this.#file,
      JSON.stringify(
        {
          ...this.#extra,
          version: 1,
          routines: this.#all.filter((r) => !r.trigger),
          triggered: this.#all.filter((r) => r.trigger),
          runs: this.#runs,
        },
        null,
        2,
      ) + "\n",
    )
  }

  async put(r: Partial<Routine>): Promise<Routine> {
    const ok = checkRoutine(r)
    const at = this.#all.findIndex((x) => x.id === r.id)
    if (at < 0 && this.#all.length >= MAX_ROUTINES)
      throw new RoutineError(`Up to ${MAX_ROUTINES} routines.`)
    // T-120: a routine's token is never set from outside; an edit keeps the one it has.
    if (ok.trigger?.kind === "webhook") {
      const had = at >= 0 ? this.#all[at]!.trigger : undefined
      const { tokenHash: _given, ...rest } = ok.trigger
      ok.trigger = { ...rest, ...(had?.kind === "webhook" && had.tokenHash ? { tokenHash: had.tokenHash } : {}) }
    }
    // R-304 (Everworld): a one-off given a new time runs again at it. Otherwise the day it last ran is kept, so an edit
    // never makes a routine run twice in a day.
    const was = at >= 0 ? this.#all[at]! : undefined
    const rearmed = Boolean(ok.once) && ok.once !== was?.once
    const next: Routine = {
      id: was ? was.id : crypto.randomUUID(),
      ...ok,
      ...(was?.lastRun && !rearmed ? { lastRun: was.lastRun } : {}),
      ...(was?.lastRunAt ? { lastRunAt: was.lastRunAt } : {}),
      ...(was?.quiet ? { quiet: was.quiet } : {}),
    }
    if (at >= 0) this.#all[at] = next
    else this.#all.push(next)
    await this.#save()
    return next
  }

  /** T-120: a new token for a routine started by a call; the token once, for you to copy, and only its hash kept. */
  async newHookToken(id: string): Promise<string | undefined> {
    const r = this.#all.find((x) => x.id === id)
    if (r?.trigger?.kind !== "webhook") return undefined
    const token = newHookToken()
    r.trigger = { ...r.trigger, tokenHash: hashHookToken(token) }
    await this.#save()
    return token
  }

  async remove(id: string): Promise<boolean> {
    const before = this.#all.length
    this.#all = this.#all.filter((r) => r.id !== id)
    if (this.#all.length === before) return false
    await this.#save()
    return true
  }

  /** G23: the runs, newest first, for the review inbox. */
  runs(): RoutineRun[] {
    return [...this.#runs].reverse()
  }

  /** G23: notes a run's session, keeping the latest MAX_RUNS. */
  async noteRun(run: RoutineRun): Promise<void> {
    this.#runs = [...this.#runs, run].slice(-MAX_RUNS)
    await this.#save()
  }

  /** Why it did not start, kept on the routine until it next starts, so Settings can say. */
  async failed(id: string, message: string, now: Date = new Date()): Promise<void> {
    const r = this.#all.find((x) => x.id === id)
    if (!r) return
    r.lastError = { at: now.toISOString(), message: message.slice(0, 500) }
    await this.#save()
  }

  /** It started: an earlier failure no longer stands. */
  async started(id: string): Promise<void> {
    const r = this.#all.find((x) => x.id === id)
    if (!r?.lastError) return
    delete r.lastError
    await this.#save()
  }

  /** R-337: one more quiet run of the routine archived today. */
  async quietRun(id: string, now: Date): Promise<void> {
    const r = this.#all.find((x) => x.id === id)
    if (!r) return
    const day = localDay(now)
    r.quiet = { day, count: r.quiet?.day === day ? r.quiet.count + 1 : 1 }
    await this.#save()
  }

  async ran(id: string, now: Date): Promise<void> {
    const r = this.#all.find((x) => x.id === id)
    if (!r) return
    r.lastRun = localDay(now)
    r.lastRunAt = now.toISOString()
    await this.#save()
  }
}

/** Looks every 30 seconds and starts what is due. Never starts one twice on a day, whatever happens to the start. */
export interface RoutineSchedulerDeps {
  store: RoutineStore
  /** Starts the routine's session and sends its prompt; throws when it cannot start. */
  start: (r: Routine) => Promise<unknown>
  log: (line: string) => void
  now?: () => Date
  /** R-314: whether this routine's last session is still starting, working or waiting on you. */
  stillRunning?: (r: Routine) => boolean
}

export class RoutineScheduler {
  readonly #d: RoutineSchedulerDeps
  #timer: NodeJS.Timeout | undefined
  #busy = false

  constructor(d: RoutineSchedulerDeps) {
    this.#d = d
  }

  start(everyMs = 30_000): void {
    if (this.#timer) return
    this.#timer = setInterval(() => void this.check(), everyMs)
    this.#timer.unref()
  }

  stop(): void {
    clearInterval(this.#timer)
    this.#timer = undefined
  }

  async check(): Promise<void> {
    if (this.#busy) return
    this.#busy = true
    try {
      const now = (this.#d.now ?? (() => new Date()))()
      for (const r of this.#d.store.list().filter((x) => isDue(x, now))) {
        // R-314: an interval routine whose last run is still going waits for the next look, unmarked.
        if (r.every && this.#d.stillRunning?.(r)) continue
        // Marked first: a start that fails (the kill switch, signed out) is not tried again and again.
        await this.#d.store.ran(r.id, now)
        try {
          await this.#d.start(r)
        } catch (e) {
          this.#d.log(`routine ${r.name} did not start: ${(e as Error).message}`)
          await this.#d.store.failed(r.id, (e as Error).message, now).catch(() => undefined)
        }
      }
    } finally {
      this.#busy = false
    }
  }
}
