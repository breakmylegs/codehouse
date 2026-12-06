/**
 * Owner, 6 Dec 2026 (ADR 0086): scoped, approved exceptions to the secrets-files floor rule. Some work names a secrets
 * file without ever needing its value in the transcript: moving API keys from 0600 files into a vault, the values going
 * file to stdin to the vault and only hashes compared. Today the floor denies every call that names such a file,
 * even a grep for which scripts mention it.
 *
 * An exception lists, for one project, the exact files (or a narrow glob), the command form they may be used in (only
 * inside `ssh pve ...`, say) and which kinds of use it allows:
 *   - reference: the path is named, its contents are not read out (ls -l, stat, hashes, test -f, grep for the name);
 *   - pipe: the contents go into another program, never to the screen or the transcript;
 *   - read-out: the contents are printed or copied somewhere readable. Never allowed unless listed.
 *
 * A call that the exception covers in full is not allowed: the floor answers "ask" instead of "deny", and a person
 * approves it on the desktop, every time, in every mode. Anything the exception does not cover, or that cannot be
 * classified, is denied exactly as before. With no exception defined, nothing changes.
 *
 * Exceptions are written only by the desktop's Policy page, into Codehouse's data folder, which no session can write
 * (D-060, agent-config-tamper).
 */
import fs from "node:fs"

export type SecretUse = "reference" | "pipe" | "read-out"
export const SECRET_USES: readonly SecretUse[] = ["reference", "pipe", "read-out"]

/** The rule a covered call is held by, and the floor rule exceptions apply to. */
export const SECRET_EXCEPTION_RULE = "secret-exception"
export const SECRETS_FILES_RULE = "secrets-files"

/** Expiry unless set, and the longest one may be set to. */
export const DEFAULT_EXPIRY_HOURS = 24
export const MAX_EXPIRY_HOURS = 24 * 7

export interface SecretException {
  /** Lower-case letters, digits and dashes, as shown on the approval card. */
  id: string
  /** The project folder it applies in (the session's project root). */
  project: string
  /** Absolute paths, exactly, or a narrow glob (see checkPattern). */
  paths: string[]
  /** Where the files may be used: "local" (on this computer) or "ssh <host>" (inside an ssh command to that host). */
  via: string[]
  /** Which uses it allows. read-out only when listed. */
  allow: SecretUse[]
  /** When it stops applying. */
  expires: string
  /** It also ends when the session that first used it ends (default true). */
  endsWithSession: boolean
  createdAt: string
  /** The session that first used it, when endsWithSession is on. */
  claimedBy?: string
  revokedAt?: string
  revokedWhy?: string
  note?: string
}

export interface SecretExceptionsFile {
  version: 1
  exceptions: unknown[]
}

const ID = /^[a-z0-9][a-z0-9-]{0,47}$/
const HOST = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/

/**
 * Why a path pattern is too broad, or undefined when it is narrow enough. A pattern must be an absolute path; it may
 * use * and ? inside a folder name, never **; its first two folders and its file name's first character are literal;
 * and its file name is not only wildcards. So `*.key`, `**\/*.key`, `/root/*.key`, `.env` and `/root/homarr/*` are
 * refused, and `/root/homarr/api.key` or `/srv/apps/*\/api.key` are accepted.
 */
export function checkPattern(p: string): string | undefined {
  if (typeof p !== "string" || !p.trim()) return "A path is empty."
  if (p.length > 500) return "A path is longer than 500 characters."
  if (/[\u0000-\u001f]/.test(p)) return "A path has a control character in it."
  const posix = p.replace(/\\/g, "/")
  const abs = posix.startsWith("/") || /^[A-Za-z]:\//.test(posix)
  if (!abs) return `${p} is not an absolute path: say exactly where the file is.`
  if (posix.includes("**")) return `${p} uses **, which matches any depth: name the folders.`
  if (/[{}[\]!]/.test(posix)) return `${p} uses {, }, [, ] or !, which match too much: use the exact name, or * inside one folder name.`
  const parts = posix.split("/").filter((s, i) => s !== "" || i === 0)
  const segs = posix.startsWith("/") ? parts.slice(1) : parts.slice(1)
  if (segs.length < 3) return `${p} is too near the top of the drive: give at least two folders and the file name.`
  const file = segs[segs.length - 1] ?? ""
  if (!file || /^[*?]/.test(file)) return `${p} ends in a wildcard file name: name the file.`
  if (/^[*?.]+$/.test(file.replace(/[*?]/g, "*"))) return `${p} ends in a wildcard file name: name the file.`
  if (/[*?]/.test(segs[0] ?? "") || /[*?]/.test(segs[1] ?? "")) return `${p} has a wildcard in its first two folders: name them.`
  const literal = file.replace(/[*?]/g, "")
  if (literal.replace(/^\./, "").length < 3) return `${p} names too little of the file: give its name.`
  return undefined
}

/** Why a via entry is not one Codehouse knows, or undefined. */
export function checkVia(v: string): string | undefined {
  if (v === "local") return undefined
  const m = /^ssh (\S+)$/.exec(v)
  if (m && HOST.test(m[1] ?? "")) return undefined
  return `"${v}" is not a command form: use "local" or "ssh <host>" (a host name, such as ssh pve).`
}

/** Checks one entry as typed or as read back; the reasons it is refused, or the entry. */
export function checkException(raw: unknown, now = Date.now()): { ok: true; value: SecretException } | { ok: false; errors: string[] } {
  const errors: string[] = []
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const id = typeof o.id === "string" ? o.id : ""
  if (!ID.test(id)) errors.push("The id is lower-case letters, digits and dashes, up to 48.")
  const project = typeof o.project === "string" ? o.project.trim() : ""
  if (!project || !(project.replace(/\\/g, "/").startsWith("/") || /^[A-Za-z]:[\\/]/.test(project))) errors.push("The project is the full path of its folder.")
  const paths = Array.isArray(o.paths) ? o.paths.filter((p): p is string => typeof p === "string") : []
  if (!paths.length || paths.length > 20) errors.push("List 1 to 20 paths.")
  for (const p of paths) {
    const why = checkPattern(p)
    if (why) errors.push(why)
  }
  const via = Array.isArray(o.via) ? o.via.filter((v): v is string => typeof v === "string") : []
  if (!via.length || via.length > 5) errors.push('List 1 to 5 command forms, such as "ssh pve" or "local".')
  for (const v of via) {
    const why = checkVia(v)
    if (why) errors.push(why)
  }
  const allow = Array.isArray(o.allow) ? o.allow.filter((a): a is SecretUse => SECRET_USES.includes(a as SecretUse)) : []
  if (!allow.length || (Array.isArray(o.allow) && allow.length !== o.allow.length)) errors.push("allow lists reference, pipe and read-out only, at least one.")
  const expires = typeof o.expires === "string" ? Date.parse(o.expires) : NaN
  if (!Number.isFinite(expires)) errors.push("expires is a date and time.")
  else if (expires - (Date.parse(String(o.createdAt ?? "")) || now) > MAX_EXPIRY_HOURS * 3600_000 + 60_000) errors.push(`An exception lasts at most ${MAX_EXPIRY_HOURS / 24} days.`)
  if (errors.length) return { ok: false, errors }
  return {
    ok: true,
    value: {
      id,
      project,
      paths,
      via,
      allow: SECRET_USES.filter((u) => allow.includes(u)),
      expires: new Date(expires).toISOString(),
      endsWithSession: o.endsWithSession !== false,
      createdAt: typeof o.createdAt === "string" ? o.createdAt : new Date(now).toISOString(),
      ...(typeof o.claimedBy === "string" && o.claimedBy ? { claimedBy: o.claimedBy } : {}),
      ...(typeof o.revokedAt === "string" ? { revokedAt: o.revokedAt } : {}),
      ...(typeof o.revokedWhy === "string" ? { revokedWhy: o.revokedWhy.slice(0, 200) } : {}),
      ...(typeof o.note === "string" && o.note.trim() ? { note: o.note.trim().slice(0, 300) } : {}),
    },
  }
}

/**
 * The exceptions kept in the file, each checked again: one that no longer passes (a broad pattern written by hand, say)
 * is left out, with why. No file, or one that cannot be read: none (today's behaviour).
 */
export function readSecretExceptions(file: string | undefined): { exceptions: SecretException[]; rejected: Array<{ id: string; errors: string[] }> } {
  if (!file) return { exceptions: [], rejected: [] }
  let raw: SecretExceptionsFile
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8")) as SecretExceptionsFile
  } catch {
    return { exceptions: [], rejected: [] }
  }
  const list = Array.isArray(raw?.exceptions) ? raw.exceptions : []
  const exceptions: SecretException[] = []
  const rejected: Array<{ id: string; errors: string[] }> = []
  for (const e of list) {
    const c = checkException(e, Date.parse(String((e as { createdAt?: unknown })?.createdAt ?? "")) || Date.now())
    if (c.ok) exceptions.push(c.value)
    else rejected.push({ id: String((e as { id?: unknown })?.id ?? "?").slice(0, 48), errors: c.errors })
  }
  return { exceptions, rejected }
}

/** Why an exception does not apply now to this session, or undefined when it does. */
export function inactive(e: SecretException, now: number, sessionId?: string): string | undefined {
  if (e.revokedAt) return e.revokedWhy ? `revoked (${e.revokedWhy})` : "revoked"
  if (Date.parse(e.expires) <= now) return "expired"
  if (e.endsWithSession && e.claimedBy && sessionId && e.claimedBy !== sessionId) return "in use by another session, and ends with it"
  if (e.endsWithSession && e.claimedBy && !sessionId) return "in use by a session"
  return undefined
}

const slash = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "")
/** Whether two project folders are the same, as Windows and the Mac compare them. */
export const sameProject = (a: string, b: string) => slash(a).toLowerCase() === slash(b).toLowerCase()

/** Whether a path named in a command is one a pattern lists: exactly, or by its * and ? inside folder names. */
export function pathMatches(pattern: string, named: string): boolean {
  const p = slash(pattern)
  const n = slash(named)
  // A Windows path compares without case; a Linux or Mac one exactly.
  const windows = /^[A-Za-z]:\//.test(p)
  const a = windows ? p.toLowerCase() : p
  const b = windows ? n.toLowerCase() : n
  if (!/[*?]/.test(a)) return a === b
  const ps = a.split("/")
  const ns = b.split("/")
  if (ps.length !== ns.length) return false
  return ps.every((seg, i) => {
    const re = new RegExp(`^${seg.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]")}$`)
    return re.test(ns[i] ?? "")
  })
}

/** A via entry's host, lower case, or "local". */
export const viaHost = (v: string) => (v === "local" ? "local" : v.replace(/^ssh /, "").toLowerCase())
