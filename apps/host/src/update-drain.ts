/**
 * N34 (Everworld R-406, owner FI-113, 30 Dec): before Codehouse restarts for an update that has waited its longest, the
 * sessions' running tool calls get up to capMs to finish (new ones are refused meanwhile, by the floor hook). A session
 * still running a call at the mark carries on after the restart. Each session's wait is logged and returned.
 */
export interface DrainDeps {
  /** Each live session and how many tool calls it is running. */
  sessions: () => Array<{ id: string; inFlight: number }>
  log: (line: string) => void
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  /** How often it looks again. */
  everyMs?: number
  /** REV-024 L1: stops the wait (Cancel, Later, or automatic installs turned off). */
  signal?: AbortSignal
}

export interface DrainResult {
  sessions: number
  waitedSeconds: Record<string, number>
  cut: number
  tookSeconds: number
}

export async function drainToolCalls(capMs: number, d: DrainDeps): Promise<DrainResult> {
  const now = d.now ?? (() => Date.now())
  const sleep = d.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const started = now()
  const live = () => d.sessions().filter((s) => s.inFlight > 0)
  const waiting = new Set(live().map((s) => s.id))
  d.log(`update: waiting for ${waiting.size} session(s) to finish the tool calls they are running (at most ${Math.round(capMs / 1000)} s)`)
  const waitedSeconds: Record<string, number> = {}
  for (;;) {
    const still = new Set(live().map((s) => s.id))
    for (const id of waiting)
      if (!still.has(id) && waitedSeconds[id] === undefined) {
        waitedSeconds[id] = Math.round((now() - started) / 1000)
        d.log(`update: session ${id} finished its tool calls after ${waitedSeconds[id]} s`)
      }
    if (!still.size || now() - started >= capMs || d.signal?.aborted) break
    await sleep(d.everyMs ?? 1_000)
  }
  const cut = live().map((s) => s.id)
  for (const id of cut)
    d.log(`update: session ${id} still had a tool call running at the ${Math.round(capMs / 1000)} s mark; it carries on after the restart`)
  return { sessions: waiting.size, waitedSeconds, cut: cut.length, tookSeconds: Math.round((now() - started) / 1000) }
}
