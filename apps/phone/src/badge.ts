/**
 * E-014 (enhancements rank 14, 2 Dec; ADR 0050): the number of decisions waiting, on the Home Screen icon. A number
 * only, never what they are (invariant 9). The app sets it from the list it has just read; the service worker, when a
 * request arrives and the app is closed, from the requests' notifications still showing. Where the phone cannot show a
 * badge (before iOS 16.4, or a browser tab), nothing happens.
 */
export interface Badging {
  setAppBadge?: (n?: number) => Promise<void>
  clearAppBadge?: () => Promise<void>
}

/** At most this is shown; past it the icon reads 99. */
const MAX = 99

/** Shows `n` on the icon, or clears it at none. Never throws: a badge is a courtesy. */
export async function showBadge(n: number, where: Badging | undefined = globalThis.navigator as Badging | undefined): Promise<void> {
  try {
    const count = Math.min(MAX, Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)))
    if (count > 0) await where?.setAppBadge?.(count)
    else await where?.clearAppBadge?.()
  } catch {
    /* the phone refused; the icon stays as it was */
  }
}

/** The kind each request's notification carries, so the worker can count them. */
export const REQUEST_KIND = "request"

/** How many of the notifications showing are for decisions waiting. */
export function countRequests(shown: Array<{ data?: unknown }>): number {
  return shown.filter((n) => (n.data as { kind?: unknown } | undefined)?.kind === REQUEST_KIND).length
}
