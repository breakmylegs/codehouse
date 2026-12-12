import { cnwComputer } from "./cnwConnection"

/**
 * O41: served by Neighbourhood Watch, a call to /api/... goes to the chosen computer through CNW (/c/<computer>/api/...),
 * signed in by CNW's cookie, with CNW's CSRF token on every change.
 */
function where(url: string): { url: string; headers: Record<string, string> } {
  const computer = cnwComputer()
  if (computer && url.startsWith("/api/"))
    return { url: `/c/${encodeURIComponent(computer)}${url}`, headers: { "x-csrf-token": sessionStorage.getItem("cnw.csrf") ?? "" } }
  return { url, headers: { authorization: `Bearer ${sessionStorage.getItem("gatehouse.token") ?? ""}` } }
}

/**
 * Owner, 12 Dec: Dismiss on the update banner said "Sign in again" in a CNW tab where everything else worked. CNW's
 * board opens a computer in a new tab without a hold on the board's tab (rel=noopener), so this tab starts without the
 * board's copy of CNW's CSRF token; prompts go over the socket and did not notice. The token is CNW's own answer to
 * /api/me for this signed-in cookie, read here when the tab has none, and again once when CNW refuses a stale one.
 */
export async function cnwCsrf(fresh = false): Promise<string> {
  const kept = sessionStorage.getItem("cnw.csrf")
  if (kept && !fresh) return kept
  try {
    const r = await fetch("/api/me", { headers: { accept: "application/json" } })
    const me = (await r.json()) as { csrf?: unknown }
    if (typeof me.csrf === "string" && me.csrf) {
      sessionStorage.setItem("cnw.csrf", me.csrf)
      return me.csrf
    }
  } catch {
    // CNW not reachable: the call goes without, and CNW's answer says so
  }
  return kept ?? ""
}

/** A POST to CNW's own API (not a computer's), with its CSRF token as cnwFetch sends it. */
export const cnwPost = (url: string, body: unknown): Promise<Response> =>
  cnwFetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })

/** A change through CNW with its CSRF token, read first when this tab has none and again once if CNW refuses it. */
async function cnwFetch(url: string, init: RequestInit): Promise<Response> {
  const send = async (token: string) => fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), "x-csrf-token": token } })
  const first = await send(await cnwCsrf())
  if (first.status !== 403) return first
  const again = await cnwCsrf(true)
  return again ? send(again) : first
}

/** Calls to the Host's admin endpoints. The per-launch token travels as a bearer header, never in a URL. */
export interface ApiResult<T> {
  ok: boolean
  status: number
  data?: T
  error?: string
  errors?: string[]
  /** The whole reply of a refusal, for the callers that show more of it. */
  detail?: unknown
}

export async function api<T = unknown>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  url: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  const to = where(url)
  let res: Response
  try {
    const init: RequestInit = {
      method,
      headers: {
        ...to.headers,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }
    // Through CNW a change carries CNW's CSRF token, fetched when this tab has none (owner, 12 Dec).
    res = cnwComputer() && method !== "GET" && to.url.startsWith("/c/") ? await cnwFetch(to.url, init) : await fetch(to.url, init)
  } catch {
    return { ok: false, status: 0, error: "Could not reach the Host. Is Codehouse still running?" }
  }
  const text = await res.text()
  let json: unknown
  try {
    json = text ? JSON.parse(text) : undefined
  } catch {
    // A reply that is not JSON (a proxy page, an edge block) must say what it was, not fail silently.
    return {
      ok: false,
      status: res.status,
      error: `The Host answered ${res.status} with something that was not JSON.`,
    }
  }
  if (!res.ok) {
    const j = (json ?? {}) as { error?: string; errors?: string[] }
    return {
      ok: false,
      status: res.status,
      error: j.error ?? `The Host answered ${res.status}.`,
      ...(j.errors ? { errors: j.errors } : {}),
      ...(json !== undefined ? { detail: json } : {}),
    }
  }
  return { ok: true, status: res.status, data: json as T }
}

/** T-118: a picture from the Host, as an address for an img (revoke it when done), or the Host's reason it has none. */
export async function fetchImage(url: string): Promise<{ src: string } | { error: string }> {
  const to = where(url)
  try {
    const res = await fetch(to.url, { headers: to.headers })
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string }
      return { error: j.error ?? `The Host answered ${res.status}.` }
    }
    return { src: URL.createObjectURL(await res.blob()) }
  } catch {
    return { error: "Could not reach the Host. Is Codehouse still running?" }
  }
}

export async function download(url: string, filename: string): Promise<string | undefined> {
  const to = where(url)
  const res = await fetch(to.url, { headers: to.headers })
  if (!res.ok) return `The Host answered ${res.status}.`
  const blob = await res.blob()
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  return undefined
}
