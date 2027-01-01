/**
 * N25 (Everworld R-379, 30 Dec): sessions said they were short of computer while the laptop ran at a third of its
 * processor. The Approver decides in milliseconds (p99 27 ms on 30 Dec), yet the Host timed out waiting for it 48 times
 * in a day. Something held a process's event loop. This notes, in the log, every time the loop was held past a limit,
 * and for how long, so the next slow spell shows which process was stuck and when.
 *
 * A timer that should fire every `everyMs` is checked for lateness; a stall is reported at most once per `quietMs`,
 * with the longest and how many in between.
 */
export interface StallWatch {
  stop: () => void
}

/** N36: when stalls repeat (`after` within a minute), where the time goes is sampled for `forMs`, at most every `gapMs`. */
export interface StallProfiling {
  after: number
  forMs: number
  gapMs: number
  /** How to sample (stall-profile.ts's profileFor; a test gives its own). */
  profile: (ms: number) => Promise<void>
}

export function watchStalls(
  name: string,
  log: (line: string) => void,
  o: { everyMs?: number; limitMs?: number; quietMs?: number; now?: () => number; profiling?: StallProfiling } = {},
): StallWatch {
  const every = o.everyMs ?? 500
  const limit = o.limitMs ?? 1_000
  const quiet = o.quietMs ?? 10_000
  const now = o.now ?? (() => Date.now())
  let last = now()
  let lastSaid = Number.NEGATIVE_INFINITY
  let held = 0
  let longest = 0
  const recent: number[] = []
  let profiledAt = Number.NEGATIVE_INFINITY
  let profiling = false
  const t = setInterval(() => {
    const at = now()
    const late = at - last - every
    last = at
    if (late >= limit) {
      held++
      longest = Math.max(longest, late)
      const p = o.profiling
      if (p) {
        recent.push(at)
        while (recent.length && at - recent[0]! > 60_000) recent.shift()
        if (!profiling && recent.length >= p.after && at - profiledAt >= p.gapMs) {
          profiling = true
          profiledAt = at
          recent.length = 0
          void p.profile(p.forMs).finally(() => (profiling = false))
        }
      }
    }
    // REV-018 F6: stalls counted during the quiet period are said once it is over, even with no new stall then.
    if (!held || at - lastSaid < quiet) return
    log(`stall: the ${name}'s event loop was held for ${Math.round(longest)} ms${held > 1 ? ` (${held} times since the last note)` : ""}`)
    lastSaid = at
    held = 0
    longest = 0
  }, every)
  t.unref?.()
  return { stop: () => clearInterval(t) }
}
