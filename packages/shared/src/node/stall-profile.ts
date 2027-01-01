/**
 * N36, what holds the loop (31 Dec): after 2.0.1054 the Host's event loop was held for 8 s to 20 s every 15 s to 25 s,
 * with the processor at a third and the heap at 80 MB, so floor-hook calls missed their 100 s deadline. The stall
 * watcher says that and when, not what. This says what: when stalls repeat, it samples where this process spends its
 * time for a short while and logs the functions with the most time of their own.
 *
 * It uses Node's inspector in this process only (`inspector.Session`), which opens no port and no listener
 * (invariant 7), and logs function names, files and lines only, never values.
 */
import type { Session } from "node:inspector"

export interface ProfileNode {
  id: number
  callFrame: { functionName: string; url: string; lineNumber: number }
  hitCount?: number
}

const IDLE = new Set(["(idle)", "(program)", "(root)"])

/** The functions with the most time of their own in a CPU profile, idle left out (garbage collection kept). */
export function topSelfTime(
  profile: { nodes: ProfileNode[]; startTime: number; endTime: number },
  n = 8,
): Array<{ name: string; where: string; ms: number; share: number }> {
  const busy = profile.nodes.filter((x) => (x.hitCount ?? 0) > 0 && !IDLE.has(x.callFrame.functionName))
  const all = profile.nodes.reduce((a, x) => a + (x.hitCount ?? 0), 0)
  if (!all || !busy.length) return []
  const perHit = (profile.endTime - profile.startTime) / 1000 / all
  const byFn = new Map<string, { name: string; where: string; hits: number }>()
  for (const x of busy) {
    const f = x.callFrame
    const file = f.url.replace(/^file:\/+/, "").split(/[\\/]/).slice(-2).join("/")
    const where = file ? `${file}:${f.lineNumber + 1}` : "(native)"
    const name = f.functionName || "(anonymous)"
    const k = `${name}@${where}`
    const e = byFn.get(k) ?? { name, where, hits: 0 }
    e.hits += x.hitCount ?? 0
    byFn.set(k, e)
  }
  return [...byFn.values()]
    .sort((a, b) => b.hits - a.hits)
    .slice(0, n)
    .map((e) => ({ name: e.name, where: e.where, ms: Math.round(e.hits * perHit), share: Math.round((100 * e.hits) / all) }))
}

/** Samples this process for `ms` and logs where the time went. Resolves when done; never throws. */
export async function profileFor(ms: number, log: (line: string) => void, name: string): Promise<void> {
  // REV-050 L1: loaded only when a sample is taken, so a Node built without the inspector loses the sample, not the
  // whole process (everything that loads @gatehouse/shared/node would otherwise fail at start).
  let s: Session | undefined
  const post = <T>(method: string, params?: object) =>
    new Promise<T>((resolve, reject) => s!.post(method, params ?? {}, (e, r) => (e ? reject(e) : resolve(r as T))))
  try {
    const { Session: InspectorSession } = await import("node:inspector")
    s = new InspectorSession()
    s.connect()
    await post("Profiler.enable")
    await post("Profiler.setSamplingInterval", { interval: 1000 })
    await post("Profiler.start")
    await new Promise((r) => setTimeout(r, ms))
    const { profile } = await post<{ profile: { nodes: ProfileNode[]; startTime: number; endTime: number } }>("Profiler.stop")
    const top = topSelfTime(profile)
    log(`stall profile: the ${name} over ${Math.round(ms / 1000)} s, by time of its own: ${top.map((t) => `${t.name} (${t.where}) ${t.ms} ms, ${t.share}%`).join("; ") || "nothing but idle"}`)
  } catch (e) {
    log(`stall profile: could not sample the ${name} (${(e as Error).message})`)
  } finally {
    try {
      s?.disconnect()
    } catch {
      // already gone
    }
  }
}
