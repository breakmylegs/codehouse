/**
 * E-016 (enhancements rank 16, 2 Dec; ADR 0052): what a service status page says, so "Anthropic is slow" can be told
 * apart from "this session is stuck" while Claude Code retries a request. A connector (owner, 9 Nov): off until switched
 * on and named, asked only while the window shows a retry, at most every two minutes, and it can only inform: nothing
 * it says reaches a decision.
 *
 * The page is a Statuspage summary (`/api/v2/status.json`: `{ status: { indicator, description } }`). Only https, or
 * http to this computer for a copy of your own; no credentials, no redirects, at most 64 KB, five seconds.
 */
export type Indicator = "none" | "minor" | "major" | "critical" | "maintenance" | "unknown"

export interface ServiceStatus {
  /** Whether the connector is switched on and named. */
  on: boolean
  indicator?: Indicator
  /** The page's own words, at most 200 characters. */
  description?: string
  /** When the page was read. */
  checkedAt?: string
  /** Why it could not be read. */
  error?: string
}

export interface StatusSetting {
  enabled?: boolean
  url?: string
}

const TTL_MS = 120_000
const MAX_BYTES = 64 * 1024
const TIMEOUT_MS = 5_000
const INDICATORS: readonly Indicator[] = ["none", "minor", "major", "critical", "maintenance"]

/** An address the connector may ask: https, or http to this computer. */
export function statusUrlOk(raw: string | undefined): boolean {
  if (!raw) return false
  try {
    const u = new URL(raw)
    if (u.username || u.password) return false
    if (u.protocol === "https:") return true
    return u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "[::1]")
  } catch {
    return false
  }
}

/** A Statuspage summary read, anything else taken as unknown. */
export function readSummary(body: unknown): { indicator: Indicator; description?: string } {
  const s = (body as { status?: { indicator?: unknown; description?: unknown } } | null)?.status
  const indicator = INDICATORS.find((i) => i === s?.indicator) ?? "unknown"
  const description = typeof s?.description === "string" ? s.description.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 200) : undefined
  return { indicator, ...(description ? { description } : {}) }
}

/** Asks the page when the window asks, and keeps the answer for two minutes. */
export function statusChecker(o: { fetch?: typeof fetch; now?: () => number } = {}) {
  const get = o.fetch ?? fetch
  const now = o.now ?? Date.now
  let kept: { url: string; at: number; status: ServiceStatus } | undefined
  return async (setting: StatusSetting | undefined): Promise<ServiceStatus> => {
    const url = setting?.url?.trim()
    if (!setting?.enabled || !url) return { on: false }
    if (!statusUrlOk(url)) return { on: true, error: "The status page address must be https (or http to this computer)." }
    if (kept && kept.url === url && now() - kept.at < TTL_MS) return kept.status
    let status: ServiceStatus
    try {
      const r = await get(url, {
        redirect: "error",
        credentials: "omit",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (!r.ok) throw new Error(`the page answered ${r.status}`)
      const text = await r.text()
      if (text.length > MAX_BYTES) throw new Error("the page sent more than a status summary")
      status = { on: true, ...readSummary(JSON.parse(text) as unknown), checkedAt: new Date(now()).toISOString() }
    } catch (e) {
      status = { on: true, error: `The status page could not be read: ${(e as Error).message || "no answer"}.`, checkedAt: new Date(now()).toISOString() }
    }
    kept = { url, at: now(), status }
    return status
  }
}
