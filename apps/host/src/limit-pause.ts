import fs from "node:fs"
import path from "node:path"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import type { PlanUsage } from "./plan-usage.js"

/**
 * Owner, 31 Oct: every session pauses when the plan's 5-hour limit reaches 95%, and the ones still paused start
 * again by themselves when it resets. Reaching the limit stops everything at once and wastes the turn in hand, so the
 * Host stops a little short of it, on purpose and on the record.
 */
export const PAUSE_AT_PERCENT = 95

/** How often the limit is looked at while a session is open. */
export const CHECK_EVERY_MS = 60_000

/** After starting an account's sessions again, how long before the same limit may pause them once more. */
const QUIET_AFTER_RESUME_MS = 120_000

/**
 * Owner, 9 Nov: "if a limit is set in the settings for the percentage use and extra spend ... the platform honors this
 * unless a user specifically bypasses it for a specific session. The bypass must offer the user a timer ... or give them
 * a maximum additional spend for the session. The user can set one or both. Once either of the limits is reached the
 * session stops again until the user configures another bypass."
 */
export interface LimitBypass {
  /** When you set it (epoch ms). */
  since: number
  /** When it ends (epoch ms), if you gave it a time. */
  until?: number
  /** The most it may spend while it lasts, in US dollars, if you gave it one. */
  maxUsd?: number
  /** What the session itself reports it used since you set it. */
  spentUsd: number
}

/** The most a bypass may last, and the most it may spend. */
export const BYPASS_MAX_MINUTES = 24 * 60
export const BYPASS_MAX_USD = 1000

/** What the pauser needs of a session. */
export interface PauseTarget {
  id: string
  account: string
  paused?: SessionInfo["paused"]
  /** Your bypass of the limits for this session, while it lasts. Neither limit pauses it meanwhile. */
  bypass?: LimitBypass
  /** FI-197: what it has used in all, as it reports it, so a shared bypass counts it once with its owner's. */
  costUsd?: number
  /** FI-197, REV-070 M3: its bypass has started to cover these sessions (ids), for the record. */
  bypassCovers?(ids: string[]): Promise<void>
  /** When it started (ISO), so a session started under a bypass counts from its start. */
  createdAt?: string
  pause(percent: number, until?: string, reason?: "spend" | "risk" | "heartbeat" | "phone" | "battery" | "storm" | "tripwire"): Promise<void>
  resume(by: "limit-reset"): Promise<boolean>
  /** The bypass ran out: its time, its spending, or the limit it went past reset. */
  endBypass(why: "time" | "spend" | "reset", spentUsd: number): Promise<void>
}

export interface LimitPauserDeps {
  /** The sessions that are open and able to answer. */
  sessions: () => PauseTarget[]
  /** FI-197: each session another's bypass covers, by that session's id (bypass-groups.ts). Absent: none. */
  bypassOwners?: () => ReadonlyMap<string, string>
  /** The account's plan limits, read fresh when asked. Nothing when they cannot be read. */
  planUsage: (account: string, fresh: boolean) => Promise<PlanUsage | undefined>
  now?: () => number
  /** Where to pause, read at each look (Settings): a percentage, or undefined for never. Absent: PAUSE_AT_PERCENT. */
  pauseAt?: () => number | undefined
  /**
   * B20: what was really spent today, and the cap on it (undefined for none). Owner, 6 Nov ("the sessions keep pausing
   * even though we are nowhere near the limit"): work inside a plan costs nothing more, so the API price a session
   * reports never counts. What counts is this, the sessions that pay as they go (a model through a gateway), plus the
   * extra usage each account spent today, which the pauser adds from its plan reading through extraToday.
   */
  spendToday?: () => number
  spendCap?: () => number | undefined
  /** How much of an account's extra usage was spent today, from the amount used so far this month. */
  extraToday?: (account: string, used: number) => number
  /** B26: whether a paused session starts again by itself when the limit resets. Absent: yes (owner, 31 Oct). */
  autoResume?: () => boolean
  /**
   * UX audit, 18 Dec: told once a window, WARN_BEFORE points before the pause point, so a pause is never the first you
   * hear of the limit (the meter only changed colour).
   */
  warn?: (account: string, percent: number, pauseAt: number, resetsAt?: string) => void
  log: (line: string) => void
}

/** How many points before the pause point you are told it is coming. */
export const WARN_BEFORE = 10

/**
 * How much extra usage each account spent today. Claude Code reports only the amount used so far this month, so the
 * first amount seen each day is kept (in a file, so a restart does not forget it) and today's spending is what was used
 * since. When the month starts again the amount falls, and the new amount becomes the start. A Host that first opens
 * part way through a day counts from then.
 */
export class ExtraSpendToday {
  #state: { day: string; start: Record<string, number> }
  readonly #file: string | undefined
  readonly #today: () => string
  #writing: Promise<void> = Promise.resolve()

  constructor(o: { file?: string; today: () => string }) {
    this.#file = o.file
    this.#today = o.today
    this.#state = { day: o.today(), start: {} }
    try {
      const saved = o.file ? (JSON.parse(fs.readFileSync(o.file, "utf8")) as unknown) : undefined
      const s = saved as { day?: unknown; start?: unknown } | undefined
      if (s && typeof s.day === "string" && s.start && typeof s.start === "object")
        this.#state = { ...s, day: s.day, start: s.start as Record<string, number> }
    } catch {
      // None yet, or unreadable: counting starts now.
    }
  }

  spent(account: string, used: number): number {
    const day = this.#today()
    if (this.#state.day !== day) this.#state = { ...this.#state, day, start: {} }
    const start = this.#state.start[account]
    if (typeof start !== "number" || !Number.isFinite(start) || used < start) {
      this.#state.start[account] = used
      this.#save()
      return 0
    }
    return used - start
  }

  #save(): void {
    const file = this.#file
    if (!file) return
    const text = JSON.stringify(this.#state) + "\n"
    this.#writing = this.#writing
      .then(() => {
        fs.mkdirSync(path.dirname(file), { recursive: true })
        return writeFileAtomic(file, text)
      })
      // Kept in memory; the file is written again with the next start.
      .catch(() => undefined)
  }

  /** Waits for the file to be written (tests). */
  flushed(): Promise<void> {
    return this.#writing
  }
}

/** The pause point from the settings: off, a percentage, or the default. */
export function pausePoint(s: { percent: number; off?: boolean } | undefined): number | undefined {
  if (s?.off) return undefined
  return s && Number.isInteger(s.percent) && s.percent >= 50 && s.percent <= 99
    ? s.percent
    : PAUSE_AT_PERCENT
}

/** The 5-hour window as the plan meter shows it: the fullest of the session limits. */
export function fiveHour(
  u: PlanUsage | undefined,
): { percent: number; resetsAt?: string } | undefined {
  const l = u?.limits.filter((x) => x.group === "session").sort((a, b) => b.percent - a.percent)[0]
  return l ? { percent: l.percent, ...(l.resetsAt ? { resetsAt: l.resetsAt } : {}) } : undefined
}

/**
 * Pauses an account's sessions at the pause point and starts them again at the reset. When the limit cannot be read
 * it does nothing: a pause needs a number, and an unknown one never pauses or resumes by itself, except that the
 * reset time passing starts a paused session again.
 */
export class LimitPauser {
  readonly #d: LimitPauserDeps
  readonly #quiet = new Map<string, number>()
  /** Each bypass's account extra usage when it was first seen, by session and when it was set. */
  readonly #extraAtBypass = new Map<string, number>()
  /** Each bypass during which a limit was seen over, so the limit falling back ends it (owner, 17 Dec). */
  readonly #overDuringBypass = new Set<string>()
  /** FI-197: what each covered session had used when first seen under a bypass, by bypass and session. */
  readonly #memberCostAt = new Map<string, { last: number; counted: number }>()
  /** The window each account was last warned in (its reset time), so each window warns once. */
  readonly #warned = new Map<string, string>()
  #timer: NodeJS.Timeout | undefined
  #busy: Promise<void> | undefined

  constructor(deps: LimitPauserDeps) {
    this.#d = deps
  }

  start(everyMs = CHECK_EVERY_MS): void {
    if (this.#timer) return
    this.#timer = setInterval(() => void this.check(), everyMs)
    this.#timer.unref()
  }

  stop(): void {
    clearInterval(this.#timer)
    this.#timer = undefined
  }

  /**
   * Whether a limit in Settings would pause this account's sessions now: the spending cap reached, or the plan's
   * 5-hour limit at or over the pause point. Undefined when nothing would; a reason when something would.
   */
  async over(account: string): Promise<string | undefined> {
    const usage = await this.#d.planUsage(account, true)
    const cap = this.#d.spendCap?.()
    let spent = this.#d.spendToday?.() ?? 0
    if (usage?.extra && this.#d.extraToday) spent += this.#d.extraToday(account, usage.extra.used)
    if (cap !== undefined && spent >= cap)
      return "Today's spending has reached the most Settings allows a day."
    const at = this.#d.pauseAt ? this.#d.pauseAt() : PAUSE_AT_PERCENT
    const limit = fiveHour(usage)
    if (at !== undefined && limit && limit.percent >= at)
      return `The plan's 5-hour limit is at ${Math.round(limit.percent)}%, over the ${at}% set in Settings.`
    return undefined
  }

  /** One look at every account with a session open. Looks do not overlap. */
  check(): Promise<void> {
    this.#busy ??= this.#check()
      .catch((e: Error) => this.#d.log(`limit check failed: ${e.message}`))
      .finally(() => {
        this.#busy = undefined
      })
    return this.#busy
  }

  /**
   * How much a bypass has spent: what the session reports since you set it, or the account's extra usage since then,
   * whichever is more, so it never stops later than it should.
   */
  bypassSpent(s: PauseTarget, usage: PlanUsage | undefined): number {
    const b = s.bypass
    if (!b) return 0
    const key = `${s.id}:${b.since}`
    let extra = 0
    if (usage?.extra) {
      const start = this.#extraAtBypass.get(key)
      if (start === undefined) this.#extraAtBypass.set(key, usage.extra.used)
      else extra = Math.max(0, usage.extra.used - start)
    }
    return Math.max(b.spentUsd, extra)
  }

  async #check(): Promise<void> {
    const now = (this.#d.now ?? Date.now)()
    const usageOf = new Map<string, PlanUsage | undefined>()
    const accounts = new Map<string, PauseTarget[]>()
    for (const s of this.#d.sessions()) accounts.set(s.account, [...(accounts.get(s.account) ?? []), s])
    for (const [account, list] of accounts)
      // Fresh when something is paused for the plan limit, so the reset is seen as soon as it happens, or when a
      // bypass is counting its spending.
      usageOf.set(
        account,
        await this.#d.planUsage(
          account,
          list.some((s) => (s.paused && !s.paused.reason) || s.bypass?.maxUsd !== undefined),
        ),
      )
    // B20: what was really spent today, against the cap in Settings: pay-as-you-go sessions and extra usage.
    const cap = this.#d.spendCap?.()
    let spent = this.#d.spendToday?.() ?? 0
    for (const [account, u] of usageOf)
      if (u?.extra && this.#d.extraToday) spent += this.#d.extraToday(account, u.extra.used)
    const overSpend = cap !== undefined && spent >= cap
    const at = this.#d.pauseAt ? this.#d.pauseAt() : PAUSE_AT_PERCENT
    // Whether a limit would pause this account's sessions now; undefined when the plan limit cannot be read.
    const overNow = (account: string): boolean | undefined => {
      if (overSpend) return true
      if (at === undefined) return false
      const limit = fiveHour(usageOf.get(account))
      return limit ? limit.percent >= at : undefined
    }
    // Owner, 9 Nov: a bypass lasts until its time or its spending runs out, whichever comes first; then the limits in
    // Settings apply to the session again, in this same look. Owner, 17 Dec: "When a bypass is put in but then the
    // limit is reset then this message should disappear automatically". A bypass this pauser has seen the limits over
    // during ends too once they are not (the 5-hour window reset, midnight, or the limit raised in Settings).
    const live = new Set<string>()
    // FI-197: a bypass covers the sessions its session manages, with one counter for them all.
    const owners = this.#d.bypassOwners?.() ?? new Map<string, string>()
    const ended = new Set<string>()
    const all = this.#d.sessions()
    for (const s of all) {
      const b = s.bypass
      if (!b) continue
      const key = `${s.id}:${b.since}`
      const over = overNow(s.account)
      if (over) this.#overDuringBypass.add(key)
      let bypassSpent = this.bypassSpent(s, usageOf.get(s.account))
      const newlyCovered: string[] = []
      for (const m of all) {
        if (owners.get(m.id) !== s.id || m.costUsd === undefined) continue
        const mk = `${key}:${m.id}`
        const seen = this.#memberCostAt.get(mk)
        if (seen === undefined) {
          // REV-070 M1: one started after the bypass was set has spent all it shows under it, so none of its first
          // turn goes uncounted; one that was already running is counted from now.
          const since = m.createdAt ? Date.parse(m.createdAt) : NaN
          const counted = since >= b.since ? m.costUsd : 0
          this.#memberCostAt.set(mk, { last: m.costUsd, counted })
          bypassSpent += counted
          newlyCovered.push(m.id)
        } else {
          // REV-070 L: a total that went down started again (a restart): what it shows now is all new, never a refund.
          seen.counted += m.costUsd >= seen.last ? m.costUsd - seen.last : m.costUsd
          seen.last = m.costUsd
          bypassSpent += seen.counted
        }
        live.add(mk)
      }
      if (newlyCovered.length)
        await s.bypassCovers?.(newlyCovered).catch((e: Error) => this.#d.log(`session ${s.id}: what its bypass covers was not recorded: ${e.message}`))
      const why =
        b.until !== undefined && now >= b.until
          ? "time"
          : b.maxUsd !== undefined && bypassSpent >= b.maxUsd
            ? "spend"
            : over === false && this.#overDuringBypass.has(key)
              ? "reset"
              : undefined
      if (why) {
        ended.add(s.id)
        await s
          .endBypass(why, bypassSpent)
          .catch((e: Error) => this.#d.log(`session ${s.id}: the bypass could not end: ${e.message}`))
      } else live.add(key)
    }
    for (const key of this.#extraAtBypass.keys()) if (!live.has(key)) this.#extraAtBypass.delete(key)
    for (const key of this.#overDuringBypass) if (!live.has(key)) this.#overDuringBypass.delete(key)
    for (const key of this.#memberCostAt.keys()) if (!live.has(key)) this.#memberCostAt.delete(key)
    // A session with a bypass running is left alone, and one a limit had paused carries on: its own, or (FI-197) the
    // bypass of the session that manages it, unless that one just ended.
    const bypassed = (s: PauseTarget) => {
      if (s.bypass !== undefined) return true
      const o = owners.get(s.id)
      return o !== undefined && !ended.has(o) && all.some((x) => x.id === o && x.bypass !== undefined)
    }
    for (const s of this.#d.sessions())
      // E-095: a pause from the phone waits for you on the desktop, whatever the limits say. E-089: one for the battery,
      // for mains power.
      if (bypassed(s) && s.paused && !["risk", "heartbeat", "phone", "battery", "storm", "tripwire"].includes(s.paused.reason ?? ""))
        await s
          .resume("limit-reset")
          .catch((e: Error) => this.#d.log(`session ${s.id} could not start again: ${e.message}`))
    const sessions = () => this.#d.sessions().filter((s) => !bypassed(s))
    const byAccount = new Map<string, PauseTarget[]>()
    for (const s of sessions()) byAccount.set(s.account, [...(byAccount.get(s.account) ?? []), s])
    if (overSpend && cap !== undefined) {
      const midnight = new Date(now)
      midnight.setHours(24, 0, 0, 0)
      for (const s of sessions())
        if (!s.paused)
          await s
            .pause(Math.round((100 * spent) / cap), midnight.toISOString(), "spend")
            .catch(() => undefined)
    }
    // Off pauses nothing new; a session paused already still starts again at the reset.
    for (const [account, list] of byAccount) {
      // A pause for spending is lifted at midnight or when the cap is raised or removed, not by the plan limit.
      const spendPaused = list.filter((s) => s.paused?.reason === "spend")
      for (const s of spendPaused) {
        const until = s.paused?.until ? Date.parse(s.paused.until) : NaN
        if (!(Number.isFinite(until) && now >= until) && overSpend) continue
        await s
          .resume("limit-reset")
          .catch((e: Error) => this.#d.log(`session ${s.id} could not start again: ${e.message}`))
      }
      const paused = list.filter((s) => s.paused && !s.paused.reason)
      const usage = usageOf.get(account)
      // Owner, 9 Nov: the pause point holds whether or not extra usage is left ("I had the limit set to 85% and the
      // app kept going past it anyway"). Going past it is a bypass for one session, with a time or spending limit.
      const limit = fiveHour(usage)
      if (at !== undefined && limit && limit.percent >= at - WARN_BEFORE && limit.percent < at) {
        const window = limit.resetsAt ?? "unknown"
        if (this.#warned.get(account) !== window) {
          this.#warned.set(account, window)
          try {
            this.#d.warn?.(account, Math.round(limit.percent), at, limit.resetsAt)
          } catch (e) {
            this.#d.log(`limit warning failed: ${(e as Error).message}`)
          }
        }
      }
      // B26: off, a paused session waits for you to start it, even after the reset. Pausing goes on as before.
      const resumeByItself = !this.#d.autoResume || this.#d.autoResume()
      for (const s of resumeByItself ? paused : []) {
        const until = s.paused?.until ? Date.parse(s.paused.until) : NaN
        const reset = Number.isFinite(until) && now >= until
        const below = limit !== undefined && (at === undefined || limit.percent < at)
        if (!reset && !below) continue
        try {
          if (await s.resume("limit-reset")) this.#quiet.set(account, now + QUIET_AFTER_RESUME_MS)
        } catch (e) {
          // The kill switch, or a session that closed: it stays paused and is looked at again.
          this.#d.log(`session ${s.id} could not start again: ${(e as Error).message}`)
        }
      }
      if (at === undefined || !limit || limit.percent < at) continue
      if (now < (this.#quiet.get(account) ?? 0)) continue
      for (const s of list)
        if (!s.paused) await s.pause(limit.percent, limit.resetsAt).catch(() => undefined)
    }
  }
}
