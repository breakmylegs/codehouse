/**
 * N3 (Everworld Games' compute-node programme, 29 Dec): a routine run that stops making progress, or runs too long, held
 * its routine for hours (REV-014, 85 minutes and more), because a routine does not start again while its last run is
 * going. A run with nothing recorded for `idleMs`, or older than `maxMs`, while it is still starting, working or waiting,
 * is stopped and closed, and the stop is recorded (routine_run_stopped), so the routine's next run can go. A run that
 * ends by itself is let go. The watchdog decides nothing else.
 */

export const RUN_IDLE_MS = 15 * 60_000
export const RUN_MAX_MS = 60 * 60_000

interface Watched {
  routineId: string
  startedAt: number
  lastAt: number
  /** This run's own cap, when it has one. */
  maxMs?: number
}

/** R-368 (Everworld, 29 Dec): an interval routine's run may go on for up to two hours (HQ tasks run up to 90 minutes). */
export const INTERVAL_RUN_MAX_MS = 120 * 60_000

export interface WatchdogDeps {
  /** The run's session state, or undefined when it is gone. */
  state: (sessionId: string) => string | undefined
  /** Stops the run and closes its session. */
  stop: (sessionId: string) => Promise<void>
  record: (e: { sessionId: string; routineId: string; why: "idle" | "too-long"; minutes: number }) => Promise<void>
  now?: () => number
  idleMs?: number
  maxMs?: number
}

export class RunWatchdog {
  readonly #runs = new Map<string, Watched>()
  constructor(private readonly d: WatchdogDeps) {}

  #now(): number {
    return this.d.now?.() ?? Date.now()
  }

  watch(sessionId: string, routineId: string, maxMs?: number): void {
    const t = this.#now()
    this.#runs.set(sessionId, { routineId, startedAt: t, lastAt: t, ...(maxMs ? { maxMs } : {}) })
  }

  /** Each audit record of a watched run counts as progress. */
  onRecord(rec: { session?: string }): void {
    const w = rec.session ? this.#runs.get(rec.session) : undefined
    if (w) w.lastAt = this.#now()
  }

  /** Looks at every watched run: one that ended is let go; one that is stuck or too long is stopped and recorded. */
  async check(): Promise<string[]> {
    const stopped: string[] = []
    const t = this.#now()
    for (const [id, w] of [...this.#runs]) {
      const st = this.d.state(id)
      if (!st || st === "ended" || st === "error" || st === "idle") {
        this.#runs.delete(id)
        continue
      }
      const tooLong = t - w.startedAt >= (w.maxMs ?? this.d.maxMs ?? RUN_MAX_MS)
      const idle = t - w.lastAt >= (this.d.idleMs ?? RUN_IDLE_MS)
      if (!tooLong && !idle) continue
      this.#runs.delete(id)
      await this.d.stop(id).catch(() => undefined)
      await this.d
        .record({ sessionId: id, routineId: w.routineId, why: tooLong ? "too-long" : "idle", minutes: Math.round((t - (tooLong ? w.startedAt : w.lastAt)) / 60_000) })
        .catch(() => undefined)
      stopped.push(id)
    }
    return stopped
  }
}
