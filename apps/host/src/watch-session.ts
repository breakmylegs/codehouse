/**
 * E-048 (enhancements rank 48): "Tell me when this one finishes". A session you asked to hear about tells you once,
 * when its turn next ends, whatever the notification settings: the desktop through the session's own event, the phone
 * as a sealed notice and the push channels with the project only (invariants 9 and 12). Then it is forgotten.
 */
export interface Watched {
  readonly watched: boolean
  readonly project: string
  watch(on: boolean): void
  emit(event: "event", e: { type: "watch_done"; data: Record<string, unknown> }): unknown
}

export interface WatchTell {
  phone: (title: string, body: string, project: string) => Promise<unknown>
  note: (title: string, body: string, project: string) => Promise<unknown>
}

/** Called with each message a session sends; true when it told you. */
export function watchedResult(s: Watched | undefined, message: unknown, tell: WatchTell): boolean {
  const m = (message ?? {}) as { type?: unknown; is_error?: unknown; subtype?: unknown }
  if (m.type !== "result" || !s?.watched) return false
  s.watch(false)
  const failed = m.is_error === true || String(m.subtype ?? "").startsWith("error")
  s.emit("event", { type: "watch_done", data: { failed } })
  const body = failed ? "The turn you asked to hear about ended with an error." : "The turn you asked to hear about has finished."
  void tell.phone(failed ? "Turn failed" : "Turn finished", body, s.project).catch(() => undefined)
  void tell.note(failed ? "turn failed" : "turn finished", body, s.project).catch(() => undefined)
  return true
}
