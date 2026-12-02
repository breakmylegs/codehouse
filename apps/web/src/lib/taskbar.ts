/**
 * E-025 (enhancements rank 25, 2 Dec; ADR 0061): what the Codehouse window's taskbar button shows on Windows: how many
 * decisions wait (a number only), and a moving bar while a Max approval session carries on by itself. Sent to the
 * window only when it changes; in a browser or on the Mac nothing listens (the Dock has its own badge).
 */
export interface TaskbarState {
  count: number
  busy: boolean
}

/** From the store: the requests waiting for you, and whether any Max approval session is working. */
export function taskbarOf(s: {
  pending: Record<string, unknown>
  sessions: Record<string, { extreme?: boolean; state?: string } | undefined>
}): TaskbarState {
  const count = Object.keys(s.pending).length
  const busy = Object.values(s.sessions).some((i) => i?.extreme === true && (i.state === "running" || i.state === "waiting"))
  return { count, busy }
}

/** What the button starts as: nothing shown, so a page with nothing waiting says nothing at all. */
export const TASKBAR_CLEAR: TaskbarState = { count: 0, busy: false }

/** The messages for a change, in order; none when nothing changed. */
export function taskbarMessages(now: TaskbarState, was: TaskbarState = TASKBAR_CLEAR): Array<`badge:${number}` | "progress:on" | "progress:off"> {
  const out: Array<`badge:${number}` | "progress:on" | "progress:off"> = []
  if (now.count !== was.count) out.push(`badge:${Math.min(999, Math.max(0, now.count))}`)
  if (now.busy !== was.busy) out.push(now.busy ? "progress:on" : "progress:off")
  return out
}
