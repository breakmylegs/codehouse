/**
 * E-019 (enhancements rank 19, 2 Dec; ADR 0055): how much of a session's input came from the prompt cache, and the
 * turns that broke it, with the likely cause and what it cost. A cache break is the largest hidden cost of a long
 * session, and some causes are yours to avoid: a model switch, an instruction file changed part way, or a pause longer
 * than the cache keeps (five minutes for Claude Code's default cache).
 *
 * Read from each turn's result (its `usage`: input, cache read and cache write tokens) and when the turn ran. A cost is
 * given only where your price sheet (Settings, Usage) has the model's cache rates; the tokens always.
 */
import type { ModelPrice } from "./model-pricing.js"

export interface TurnCache {
  /** When the turn was sent, and when its result came (ms). */
  startedAt: number
  endedAt: number
  model?: string
  input: number
  cacheRead: number
  cacheWrite: number
  /** The project's instruction files changed since the turn before (D-059). */
  instructionsChanged?: boolean
}

export type BreakCause = "model-switch" | "instructions" | "idle" | "other"

export interface CacheBreak {
  at: string
  cause: BreakCause
  /** Tokens written to the cache again. */
  tokens: number
  /** What writing them again cost beyond reading them, where the price sheet says. */
  usd?: number
  /** The pause before the turn, for an idle break. */
  idleMinutes?: number
  words: string
}

export interface CacheReport {
  turns: number
  /** Share of all input tokens that were read from the cache (0 to 1), or nothing before any input. */
  share?: number
  readTokens: number
  writeTokens: number
  inputTokens: number
  breaks: CacheBreak[]
  /** The extra cost of every break, where the price sheet says. */
  breaksUsd?: number
}

/** Claude Code's default cache keeps a prompt this long after it was last used. */
export const CACHE_LIFETIME_MS = 5 * 60_000
/** A turn that writes fewer tokens than this to the cache is ordinary growth, not a break. */
export const BREAK_MIN_TOKENS = 2_000

const minutes = (ms: number) => Math.round(ms / 60_000)

function cost(tokens: number, model: string | undefined, prices: readonly ModelPrice[] | undefined): number | undefined {
  const p = model ? prices?.find((x) => x.model === model) : undefined
  if (p?.cacheWritePerM === undefined) return undefined
  return (tokens * (p.cacheWritePerM - (p.cacheReadPerM ?? 0))) / 1_000_000
}

/** The cause of a turn that wrote the cache afresh, judged against the turn before it. */
export function causeOf(t: TurnCache, prev: TurnCache): BreakCause {
  if (t.model && prev.model && t.model !== prev.model) return "model-switch"
  if (t.instructionsChanged) return "instructions"
  if (t.startedAt - prev.endedAt > CACHE_LIFETIME_MS) return "idle"
  return "other"
}

const WORDS: Record<BreakCause, (b: { idleMinutes?: number }) => string> = {
  "model-switch": () => "The model changed, and each model keeps its own cache.",
  instructions: () => "The project's instructions changed part way, so what Claude reads first was new.",
  idle: (b) => `Nothing was sent for ${b.idleMinutes ?? "over 5"} minutes, longer than the cache keeps a prompt.`,
  other: () => "The cache was written again. Claude Code may have compacted the conversation or changed what it sends first.",
}

export function cacheInsight(turns: readonly TurnCache[], prices?: readonly ModelPrice[]): CacheReport {
  const readTokens = turns.reduce((n, t) => n + t.cacheRead, 0)
  const writeTokens = turns.reduce((n, t) => n + t.cacheWrite, 0)
  const inputTokens = turns.reduce((n, t) => n + t.input, 0)
  const all = readTokens + writeTokens + inputTokens
  const breaks: CacheBreak[] = []
  for (let i = 1; i < turns.length; i++) {
    const t = turns[i]!
    // Most of what the turn sent was written again rather than read: the cache did not hold.
    if (t.cacheWrite < BREAK_MIN_TOKENS || t.cacheWrite <= t.cacheRead) continue
    const cause = causeOf(t, turns[i - 1]!)
    const idleMinutes = cause === "idle" ? minutes(t.startedAt - turns[i - 1]!.endedAt) : undefined
    const usd = cost(t.cacheWrite, t.model, prices)
    breaks.push({
      at: new Date(t.startedAt).toISOString(),
      cause,
      tokens: t.cacheWrite,
      ...(usd !== undefined ? { usd } : {}),
      ...(idleMinutes !== undefined ? { idleMinutes } : {}),
      words: WORDS[cause]({ ...(idleMinutes !== undefined ? { idleMinutes } : {}) }),
    })
  }
  const priced = breaks.filter((b) => b.usd !== undefined)
  return {
    turns: turns.length,
    ...(all > 0 ? { share: readTokens / all } : {}),
    readTokens,
    writeTokens,
    inputTokens,
    breaks,
    ...(priced.length ? { breaksUsd: priced.reduce((n, b) => n + (b.usd ?? 0), 0) } : {}),
  }
}
