/**
 * E-016 (enhancements rank 16, 2 Dec; ADR 0052): Claude Code trying a request again. The SDK says so with a system
 * message, subtype `api_retry` (SDKAPIRetryMessage: attempt, max_retries, retry_delay_ms, error_status, error, and
 * no_response when no headers came in time); it lasts until the session's next message of any other kind.
 */
export interface Retry {
  attempt: number
  max: number
  delayMs: number
  /** When it was seen, for the count down. */
  at: number
  /** The HTTP status, or null when the connection failed with none. */
  status: number | null
  error: string
  /** How long the failed try waited for an answer to start, when that was the cause. */
  waitedMs?: number
}

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d)

/** The retry an `api_retry` message describes. */
export function retryOf(m: Record<string, unknown>, now = Date.now()): Retry {
  const nr = m.no_response && typeof m.no_response === "object" ? (m.no_response as Record<string, unknown>) : undefined
  return {
    attempt: num(m.attempt, 1),
    max: num(m.max_retries),
    delayMs: num(m.retry_delay_ms),
    at: now,
    status: typeof m.error_status === "number" ? m.error_status : null,
    error: typeof m.error === "string" ? m.error : "unknown",
    ...(nr && typeof nr.waited_ms === "number" ? { waitedMs: num(nr.waited_ms) } : {}),
  }
}

const seconds = (ms: number) => Math.max(1, Math.round(ms / 1000))

/** Why, in plain words. */
export function retryCause(r: Retry): string {
  if (r.waitedMs !== undefined) return `Anthropic's service did not start answering within ${seconds(r.waitedMs)} seconds`
  switch (r.error) {
    case "overloaded":
      return "Anthropic's service is overloaded"
    case "rate_limit":
      return "Anthropic's service is limiting requests just now"
    case "server_error":
      return `Anthropic's service had an error${r.status ? ` (${r.status})` : ""}`
    default:
      return r.status === null ? "The connection to Anthropic's service failed" : `Anthropic's service answered ${r.status}`
  }
}

/** The whole line: why, and when the next try is. */
export function retryWords(r: Retry, now = Date.now()): string {
  const left = r.at + r.delayMs - now
  const next = left > 500 ? `in ${seconds(left)} seconds` : "now"
  const of = r.max > 0 ? ` (retry ${r.attempt} of ${r.max})` : ""
  return `${retryCause(r)}. Claude Code is trying again ${next}${of}.`
}
