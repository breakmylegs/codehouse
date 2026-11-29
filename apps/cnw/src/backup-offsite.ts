import { assertOutside, checkUrl } from "./channels.js"

/**
 * O56, feature 6 (owner, 25 Nov; ADR 0034): a backup kept off the server. Each day after an hour (UTC) chosen by an
 * owner, CNW makes the same backup Server, Backup makes (encrypted as a whole with the owner's passphrase: scrypt, then
 * AES-256-GCM) and puts it on a WebDAV store the owner names, as neighbourhood-watch-<day>.cnwbackup. It is encrypted
 * before it leaves; the store sees ciphertext. The passphrase and the store's password are kept sealed and never sent
 * back. Like a channel, the store is a plain https address and never inside CNW's own network. S3 is not built (its
 * request signing is a larger piece, for later); a WebDAV store (Nextcloud, a NAS, rclone serve webdav) covers the need.
 */
export interface OffsiteConfig {
  /** The folder on the WebDAV store, https, ending in /. */
  url: string
  user?: string
  /** 0 to 23, UTC. */
  hour: number
}

export function checkOffsite(raw: unknown): OffsiteConfig | string {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const u = checkUrl(String(o.url ?? ""), "The WebDAV folder")
  if (typeof u === "string") return u
  const hour = Number(o.hour ?? 3)
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return "The hour is 0 to 23 (UTC)."
  const user = typeof o.user === "string" && o.user.trim() ? o.user.trim().slice(0, 100) : undefined
  const url = u.href.endsWith("/") ? u.href : `${u.href}/`
  return { url, hour, ...(user ? { user } : {}) }
}

/** The day a backup is due for (YYYY-MM-DD, UTC), or undefined: past its hour today and not made today yet. */
export function offsiteDue(c: OffsiteConfig | undefined, lastDay: string | undefined, now: Date): string | undefined {
  if (!c || now.getUTCHours() < c.hour) return undefined
  const day = now.toISOString().slice(0, 10)
  return lastDay === day ? undefined : day
}

export const fileFor = (day: string) => `neighbourhood-watch-${day}.cnwbackup`

export type Put = (url: string, init: { method: string; headers: Record<string, string>; body: Buffer }) => Promise<{ status: number }>

/** Puts one backup on the store; throws with a plain reason when it does not take it. */
export async function putOffsite(c: OffsiteConfig, password: string | undefined, day: string, backup: string, put: Put, lookup?: (h: string) => Promise<Array<{ address: string }>>): Promise<string> {
  const target = new URL(fileFor(day), c.url)
  await assertOutside(target.hostname, lookup)
  const headers: Record<string, string> = { "content-type": "application/octet-stream" }
  if (c.user) headers.authorization = `Basic ${Buffer.from(`${c.user}:${password ?? ""}`).toString("base64")}`
  const r = await put(target.href, { method: "PUT", headers, body: Buffer.from(backup, "utf8") })
  if (r.status === 401 || r.status === 403) throw new Error("The store refused the user or password.")
  if (r.status < 200 || r.status >= 300) throw new Error(`The store answered ${r.status}.`)
  return target.href
}
