import { api } from "./api"
import { worthTelling } from "./notifyKinds"
import { screenShareOn } from "./screenshare"

/**
 * E-037 (enhancements rank 37, 3 Dec; ADR 0073): short, distinct sounds for a request that needs you, a turn finished
 * and a turn that failed, for when many sessions run across two screens. Off unless switched on (Settings,
 * Notifications, Sound cues). Never during quiet hours (Settings, Phone and notifications) or while you share your
 * screen (E-091), and finished or failed only when you are not looking at the window and the turn took a while, as the
 * finished notice is. Made by Web Audio here: no sound file, nothing sent.
 */
export type Cue = "needs-you" | "finished" | "failed"

const KEY = "gatehouse.sounds"

export function readSounds(): { on: boolean } {
  try {
    return { on: (JSON.parse(localStorage.getItem(KEY) ?? "{}") as { on?: unknown }).on === true }
  } catch {
    return { on: false }
  }
}

export function writeSounds(on: boolean): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ on }))
  } catch {
    // storage blocked: the choice lasts until the window closes
  }
}

export interface QuietHours {
  start: string
  end: string
  tz: string
}

/** Whether a moment is inside quiet hours ("22:00" to "07:00" crosses midnight), in their own time zone. */
export function inQuiet(now: Date, q: QuietHours | undefined): boolean {
  if (!q) return false
  const mins = (s: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(s)
    return m ? Number(m[1]) * 60 + Number(m[2]) : undefined
  }
  const start = mins(q.start)
  const end = mins(q.end)
  if (start === undefined || end === undefined || start === end) return false
  let hm: string
  try {
    hm = new Intl.DateTimeFormat("en-GB", { timeZone: q.tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now)
  } catch {
    return false
  }
  const at = mins(hm) ?? 0
  return start < end ? at >= start && at < end : at >= start || at < end
}

let quiet: QuietHours | undefined
let asked = false
/** The quiet hours from your settings, read once. */
async function loadQuiet(): Promise<void> {
  if (asked) return
  asked = true
  const r = await api<{ saved?: { quietHours?: QuietHours } }>("GET", "/api/settings")
  if (r.ok) quiet = r.data?.saved?.quietHours
}

const NOTES: Record<Cue, Array<[number, number]>> = {
  // Two notes rising: something needs you.
  "needs-you": [
    [660, 0.12],
    [880, 0.16],
  ],
  // One soft note: done.
  finished: [[740, 0.22]],
  // Two notes falling, lower: it went wrong.
  failed: [
    [440, 0.14],
    [330, 0.22],
  ],
}

let ctx: AudioContext | undefined

/** Whether a cue may sound now. */
export function mayPlay(cue: Cue, o: { on: boolean; now: Date; quiet?: QuietHours; sharing: boolean; durationMs?: unknown; focused: boolean }): boolean {
  if (!o.on || o.sharing || inQuiet(o.now, o.quiet)) return false
  return cue === "needs-you" ? true : worthTelling(o.durationMs, o.focused)
}

/** Plays a cue if it may; never throws (a browser may refuse sound until the page has been used). */
export async function cue(c: Cue, durationMs?: unknown): Promise<void> {
  try {
    const { on } = readSounds()
    if (!on) return
    await loadQuiet()
    const focused = typeof document !== "undefined" && document.hasFocus()
    if (!mayPlay(c, { on, now: new Date(), ...(quiet ? { quiet } : {}), sharing: screenShareOn(), durationMs, focused })) return
    const AC = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext
    if (!AC) return
    ctx ??= new AC()
    let t = ctx.currentTime
    for (const [freq, len] of NOTES[c]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + len)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + len + 0.02)
      t += len
    }
  } catch {
    // no sound
  }
}
