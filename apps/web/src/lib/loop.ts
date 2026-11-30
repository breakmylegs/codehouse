/**
 * /loop: "/loop 10m check the build" repeats the prompt every 10 minutes (s, m or h; 10m when no interval is given),
 * "/loop 10m 5x check the build" at most 5 times (20 when not said), and "/loop off" stops it.
 */
export type LoopAsk = { off: true } | { prompt: string; everySeconds: number; max?: number } | { error: string }

export function parseLoop(arg: string): LoopAsk {
  const words = arg.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return { error: "Write /loop, how often and the prompt, for example /loop 10m check the build. /loop off stops it." }
  if (words.length === 1 && /^(off|stop)$/i.test(words[0]!)) return { off: true }
  let everySeconds = 600
  const every = /^(\d+)(s|m|h)$/i.exec(words[0]!)
  if (every) {
    const n = Number(every[1])
    everySeconds = every[2]!.toLowerCase() === "h" ? n * 3600 : every[2]!.toLowerCase() === "m" ? n * 60 : n
    words.shift()
  }
  let max: number | undefined
  const times = /^(\d+)x$/i.exec(words[0] ?? "")
  if (times) {
    max = Number(times[1])
    words.shift()
  }
  const prompt = words.join(" ")
  if (!prompt) return { error: "Say what to repeat after the interval, for example /loop 10m check the build." }
  if (everySeconds < 60 || everySeconds > 86_400) return { error: "Repeat it every 1 minute to 24 hours." }
  if (max !== undefined && (max < 1 || max > 100)) return { error: "It can run 1 to 100 times." }
  return { prompt, everySeconds, ...(max !== undefined ? { max } : {}) }
}

/** "every 10 min", "every 2 h", "every 90 s". */
export function everyWords(seconds: number): string {
  if (seconds % 3600 === 0) return `every ${seconds / 3600} h`
  if (seconds % 60 === 0) return `every ${seconds / 60} min`
  return `every ${seconds} s`
}
