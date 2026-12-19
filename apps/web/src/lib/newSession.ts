/**
 * UX audit, 18 Dec (personas 20, 11): New session and All sessions opened the same page, scrolled where it was. New
 * session now asks the Sessions page to put you in its start form; the request is kept until the page reads it, as the
 * page may only open after the request is made.
 */
export const NEW_SESSION_EVENT = "codeh:new-session"
let wanted = false

export function askForNewSession(): void {
  wanted = true
  window.dispatchEvent(new Event(NEW_SESSION_EVENT))
}

/** True once per request: the start form then takes the focus. */
export function takeNewSessionAsk(): boolean {
  const was = wanted
  wanted = false
  return was
}
