import { AsyncLocalStorage } from "node:async_hooks"

/**
 * O41, O56 (30 Nov): who a command or API call from Neighbourhood Watch came from, for everything it runs, so that any
 * part of the Host can tell a remote request from one made at this computer: the server's commands, the admin API's
 * routes reached through CNW, and the session manager (a session started from CNW). Set only by HostServer, for
 * what CNW sends it; absent for anything done at the desk, by a schedule or by Claude.
 */
export interface RemoteVia {
  user: string
  signedIn: boolean
}

export const VIA = new AsyncLocalStorage<RemoteVia>()

/** The remote sender of what runs now, or undefined when it was not Neighbourhood Watch. */
export const remoteNow = (): RemoteVia | undefined => VIA.getStore()

/**
 * An API call from Neighbourhood Watch carries its sender in this header (HostServer.localHttp sets it), because the
 * async context does not survive Fastify's inject into the route. A client with the Host's token that sent it would
 * only make its own request stricter: everything it marks is refused or limited, never allowed.
 */
export const VIA_HEADER = "x-codehouse-via"

export function viaOfHeader(h: unknown): RemoteVia | undefined {
  if (typeof h !== "string" || h.length > 300) return undefined
  try {
    const o = JSON.parse(h) as { user?: unknown; signedIn?: unknown }
    return typeof o.user === "string" ? { user: o.user.slice(0, 200), signedIn: o.signedIn === true } : undefined
  } catch {
    return { user: "Neighbourhood Watch", signedIn: false }
  }
}

/** The remote sender of an API request: its header, or the context it runs in. */
export const remoteOf = (headers: Record<string, unknown>): RemoteVia | undefined => viaOfHeader(headers[VIA_HEADER]) ?? remoteNow()
