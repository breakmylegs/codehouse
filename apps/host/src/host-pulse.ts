/**
 * FI-163 (2 Jan 2027): a line in host.log every ten minutes with what the Host's speed comes down to, so each change
 * shows as a number: program starts a minute (on the event loop and by the starter threads), the Host's own CPU, and
 * how late the event loop ran (perf_hooks' delay histogram: p50, p99 and the worst), beside the stall lines.
 */
import { ChildProcess } from "node:child_process"
import { monitorEventLoopDelay } from "node:perf_hooks"
import { offThreadStarts } from "@gatehouse/shared/node"

export const PULSE_MS = 10 * 60_000

let onLoop = 0
let counting = false

/** Counts each program started on the event loop: every spawn and execFile goes through ChildProcess.spawn. */
function countStarts(): void {
  if (counting) return
  counting = true
  const proto = ChildProcess.prototype as unknown as { spawn: (...a: unknown[]) => unknown }
  const spawn = proto.spawn
  proto.spawn = function (this: unknown, ...a: unknown[]) {
    onLoop++
    return spawn.apply(this, a)
  }
}

export interface PulseLine {
  startsOnLoop: number
  startsOffThread: number
  perMinute: number
  cpuPercent: number
  p50Ms: number
  p99Ms: number
  maxMs: number
}

/** The words of one pulse line. */
export function pulseWords(p: PulseLine): string {
  return `pulse: ${p.startsOnLoop + p.startsOffThread} program starts (${p.perMinute.toFixed(1)} a minute; ${p.startsOnLoop} on the event loop, ${p.startsOffThread} by the starter threads), Host CPU ${p.cpuPercent.toFixed(1)}%, event loop late p50 ${p.p50Ms.toFixed(0)} ms, p99 ${p.p99Ms.toFixed(0)} ms, worst ${p.maxMs.toFixed(0)} ms`
}

/** Starts the pulse: a line every `everyMs`, and a stop for shutdown. */
export function startPulse(log: (line: string) => void, everyMs = PULSE_MS): () => void {
  countStarts()
  const h = monitorEventLoopDelay({ resolution: 20 })
  h.enable()
  let loop0 = onLoop
  let off0 = offThreadStarts()
  let cpu0 = process.cpuUsage()
  let t0 = process.hrtime.bigint()
  const timer = setInterval(() => {
    const t1 = process.hrtime.bigint()
    const wallUs = Number(t1 - t0) / 1000
    const cpu = process.cpuUsage(cpu0)
    const loop = onLoop - loop0
    const off = offThreadStarts() - off0
    log(
      pulseWords({
        startsOnLoop: loop,
        startsOffThread: off,
        perMinute: ((loop + off) / wallUs) * 60_000_000,
        cpuPercent: wallUs > 0 ? ((cpu.user + cpu.system) / wallUs) * 100 : 0,
        p50Ms: h.percentile(50) / 1e6,
        p99Ms: h.percentile(99) / 1e6,
        maxMs: h.max / 1e6,
      }),
    )
    h.reset()
    loop0 = onLoop
    off0 = offThreadStarts()
    cpu0 = process.cpuUsage()
    t0 = t1
  }, everyMs)
  timer.unref()
  return () => {
    clearInterval(timer)
    h.disable()
  }
}
