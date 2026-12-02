import { useEffect, useState } from "react"
import { api } from "../lib/api"
import { retryWords, type Retry } from "../lib/retry"

/** What the Host's status connector says (apps/host/src/service-status.ts). */
interface ServiceStatus {
  on: boolean
  indicator?: "none" | "minor" | "major" | "critical" | "maintenance" | "unknown"
  description?: string
  error?: string
}

const SAYS: Record<string, string> = {
  none: "The status page reports no incident, so the trouble may be this connection or this session.",
  minor: "The status page reports a minor incident",
  major: "The status page reports a major incident",
  critical: "The status page reports a critical incident",
  maintenance: "The status page reports maintenance",
}

/** The page's answer in a sentence, or nothing when it is off. */
export function statusWords(s: ServiceStatus | undefined): string | undefined {
  if (!s?.on) return undefined
  if (s.error) return s.error
  if (!s.indicator || s.indicator === "unknown") return "The status page did not say how the service is."
  if (s.indicator === "none") return SAYS.none
  return `${SAYS[s.indicator]}${s.description ? `: ${s.description}` : ""}.`
}

/**
 * E-016: a session's request being tried again, why and when, so a slow service is told apart from a stuck session;
 * with what the status page says when you switched that on (Settings, Connectors, Service status).
 */
export function RetryBanner({ retry }: { retry: Retry | undefined }) {
  const [now, setNow] = useState(() => Date.now())
  const [status, setStatus] = useState<ServiceStatus>()
  const at = retry?.at
  useEffect(() => {
    if (at === undefined) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [at])
  useEffect(() => {
    if (at === undefined) return
    let live = true
    void api<ServiceStatus>("GET", "/api/service-status").then((r) => {
      if (live && r.ok) setStatus(r.data)
    })
    return () => {
      live = false
    }
  }, [at])
  if (!retry) return null
  const says = statusWords(status)
  return (
    <div role="status" className="retry-banner" data-testid="retry-banner">
      <span>{retryWords(retry, Math.max(now, retry.at))}</span>
      {says ? <span className="block text-mut">{says}</span> : null}
    </div>
  )
}
