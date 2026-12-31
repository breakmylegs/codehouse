/**
 * N35 (Everworld R-450, owner FI-127): people no longer type into HQ-managed sessions; the founder has a break-glass:
 * "Unlock for 15 minutes", from the desktop with UNLOCK typed, recorded first, which locks again by itself. Held in
 * memory only, so a restart locks every session again.
 */
export const HQ_UNLOCK_MS = 15 * 60_000

export class HqUnlocks {
  readonly #until = new Map<string, number>()

  constructor(
    private readonly d: {
      audit: (sessionId: string, until: string) => Promise<boolean>
      changed: (sessionId: string) => void
      now?: () => number
    },
  ) {}

  /** Until when it is unlocked (ISO), or undefined when it is locked. */
  until(sessionId: string): string | undefined {
    const t = this.#until.get(sessionId)
    if (t === undefined) return undefined
    if (t <= (this.d.now?.() ?? Date.now())) {
      this.#until.delete(sessionId)
      return undefined
    }
    return new Date(t).toISOString()
  }

  /** Unlocks for HQ_UNLOCK_MS; the record comes first, and with no record there is no unlock. */
  async unlock(sessionId: string): Promise<string> {
    const t = (this.d.now?.() ?? Date.now()) + HQ_UNLOCK_MS
    const iso = new Date(t).toISOString()
    if (!(await this.d.audit(sessionId, iso))) throw new Error("The unlock could not be recorded, so the session stays locked.")
    this.#until.set(sessionId, t)
    this.d.changed(sessionId)
    // Says so when it locks again, so the window shows it.
    const timer = setTimeout(() => this.d.changed(sessionId), HQ_UNLOCK_MS + 500)
    timer.unref?.()
    return iso
  }
}
