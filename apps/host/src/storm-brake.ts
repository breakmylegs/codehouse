/**
 * E-017 (enhancements rank 17, 2 Dec; ADR 0053): the escalation storm brake. A session that sends you many requests in
 * a short time (8 in 5 minutes unless Settings says otherwise) is paused at the end of its turn, with one summary of
 * what it asked, instead of a stream of cards: approval fatigue is a way to get a bad call allowed. It only pauses,
 * never allows; a pause is recorded, and only you start the session again.
 *
 * Counted: requests that wait for a person. Max approval answers a rule's requests without asking, so they never reach
 * here; what it cannot answer (a failure, a chat's hand-off) does.
 */
export const STORM_LIMIT = 8
export const STORM_WINDOW_MS = 5 * 60_000

export interface StormSummary {
  count: number
  minutes: number
  /** What was asked, most first: "Bash (git-remote)" and how many. */
  kinds: Array<{ what: string; n: number }>
  /** One sentence for the card, the audit and the phone. */
  words: string
}

export interface StormSetting {
  off?: boolean
  limit?: number
}

/** The limit Settings gives, kept to 3 to 50; absent, 8. */
export function stormLimit(s: StormSetting | undefined): number | undefined {
  if (s?.off) return undefined
  const n = s?.limit
  return typeof n === "number" && Number.isInteger(n) ? Math.min(50, Math.max(3, n)) : STORM_LIMIT
}

export class StormBrake {
  #asked: Array<{ at: number; what: string }> = []
  #tripped: StormSummary | undefined
  readonly #now: () => number
  readonly #limit: () => number | undefined

  constructor(o: { limit: () => number | undefined; now?: () => number }) {
    this.#limit = o.limit
    this.#now = o.now ?? Date.now
  }

  /** A request went to you. True when this one trips the brake. */
  note(tool: string, ruleId: string): boolean {
    const limit = this.#limit()
    const now = this.#now()
    this.#asked = [...this.#asked.filter((a) => now - a.at < STORM_WINDOW_MS), { at: now, what: `${tool} (${ruleId})` }]
    if (limit === undefined || this.#tripped || this.#asked.length < limit) return false
    this.#tripped = summarise(this.#asked, now)
    return true
  }

  /** The storm waiting to pause the session at the end of its turn. */
  get tripped(): StormSummary | undefined {
    return this.#tripped
  }

  /** Takes the storm for its pause, and starts counting afresh. */
  take(): StormSummary | undefined {
    const s = this.#tripped
    this.#tripped = undefined
    this.#asked = []
    return s
  }
}

export function summarise(asked: Array<{ at: number; what: string }>, now: number): StormSummary {
  const counts = new Map<string, number>()
  for (const a of asked) counts.set(a.what, (counts.get(a.what) ?? 0) + 1)
  const kinds = [...counts].map(([what, n]) => ({ what, n })).sort((a, b) => b.n - a.n || a.what.localeCompare(b.what))
  const first = asked[0]?.at ?? now
  const minutes = Math.max(1, Math.ceil((now - first) / 60_000))
  const top = kinds.slice(0, 3).map((k) => `${k.what} ${k.n}`)
  const words = `${asked.length} requests to you in ${minutes} ${minutes === 1 ? "minute" : "minutes"}, mostly ${top.join(", ")}. Codehouse paused the session at the end of its turn so you can look at them together.`
  return { count: asked.length, minutes, kinds, words }
}
