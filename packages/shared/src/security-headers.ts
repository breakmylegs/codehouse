/**
 * UX audit, 18 Dec: no answer from the Host carried security headers, and Home Ops found CNW's carried none either.
 * The same set for both, each set only when the route did not set its own: no sniffing, no referrer, framing only by the
 * same origin (the window frames its own previews), no plugins, no <base>, and a page opened from here cannot reach back.
 */
export const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["x-content-type-options", "nosniff"],
  ["referrer-policy", "no-referrer"],
  ["x-frame-options", "SAMEORIGIN"],
  // Persona round, 20 Dec (a penetration tester): scripts from the page's own address only, so an injected script
  // cannot run even if a bug let one in. The window's start-up check is a file for this (public/boot-check.js); the
  // artifact preview sets its own, stricter policy.
  ["content-security-policy", "frame-ancestors 'self'; object-src 'none'; base-uri 'none'; script-src 'self'"],
  ["cross-origin-opener-policy", "same-origin-allow-popups"],
]

/** For a Fastify onSend hook: sets each header the reply does not have yet. */
export function addSecurityHeaders(reply: { hasHeader(name: string): boolean; header(name: string, value: string): unknown }): void {
  for (const [name, value] of SECURITY_HEADERS) if (!reply.hasHeader(name)) reply.header(name, value)
}
