import { useStore } from "../store"

/**
 * Ask about this session... (owner, 6 Nov; a button on every code session since 11 Dec): opens the session, with its
 * Ask panel on the right, where its questions are and a new one is asked.
 */
const OPEN = "codeh:ask-open"
const waiting = new Set<string>()

export function askAbout(sessionId: string): void {
  const s = useStore.getState()
  // Open beside nothing new: the session itself, as a click on it in the sidebar does.
  s.selectSession(sessionId)
  s.setRoute("workspace")
  // The pane may not be on screen yet; it opens its Ask panel when it is.
  waiting.add(sessionId)
  window.dispatchEvent(new CustomEvent(OPEN, { detail: sessionId }))
}

/** A session pane's way to hear that its Ask panel was asked for; returns the way to stop listening. */
export function onAskOpen(sessionId: string, open: () => void): () => void {
  if (waiting.delete(sessionId)) open()
  const on = (e: Event) => {
    if ((e as CustomEvent<string>).detail !== sessionId) return
    waiting.delete(sessionId)
    open()
  }
  window.addEventListener(OPEN, on)
  return () => window.removeEventListener(OPEN, on)
}
