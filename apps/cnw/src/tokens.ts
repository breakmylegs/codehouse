import crypto from "node:crypto"

/**
 * O56, features 6 and 7 (owner, 25 Nov; ADR 0032): personal API tokens. Each belongs to one person, has a name and
 * scopes, is shown once and kept only as a hash. "read" opens the read routes (GET) as that person, with their role and
 * computers; "metrics" opens /metrics and nothing else. There is no write scope yet: answering a request by token would
 * get round Severe's recent sign-in, so it waits for its own design. A token never manages tokens.
 */
export const TOKEN_SCOPES = ["read", "metrics"] as const
export type TokenScope = (typeof TOKEN_SCOPES)[number]
export const TOKEN_PREFIX = "cnwt_"
export const MAX_TOKENS_EACH = 10

export interface ApiToken {
  id: string
  user: string
  name: string
  scopes: TokenScope[]
  hash: string
  created: string
  lastUsed?: string
}

export interface TokenFile {
  tokens: ApiToken[]
}

export const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex")

/** A new token: the secret to show once, and what is kept. */
export function makeToken(user: string, name: string, scopes: TokenScope[], now: Date): { secret: string; token: ApiToken } {
  const secret = TOKEN_PREFIX + crypto.randomBytes(32).toString("base64url")
  return { secret, token: { id: crypto.randomBytes(6).toString("hex"), user, name, scopes, hash: hashToken(secret), created: now.toISOString() } }
}

/** What a request's Authorization header holds, when it is one of ours: the token it matches, or undefined. */
export function tokenFor(header: unknown, file: TokenFile): ApiToken | undefined {
  if (typeof header !== "string") return undefined
  const m = /^Bearer (cnwt_[A-Za-z0-9_-]{20,100})$/.exec(header.trim())
  if (!m) return undefined
  const h = Buffer.from(hashToken(m[1]!), "hex")
  // Compared in constant time, each one, so how far a guess matched cannot be timed.
  return file.tokens.find((t) => {
    const k = Buffer.from(t.hash, "hex")
    return k.length === h.length && crypto.timingSafeEqual(k, h)
  })
}

/** A token as asked for, checked: a name and known scopes, read unless chosen otherwise. */
export function checkToken(raw: unknown): { name: string; scopes: TokenScope[] } | string {
  const o = (raw && typeof raw === "object" ? raw : {}) as { name?: unknown; scopes?: unknown }
  const name = typeof o.name === "string" ? o.name.trim().slice(0, 60) : ""
  if (!name) return "Give the token a name, so you know what uses it."
  const scopes = Array.isArray(o.scopes) ? [...new Set(o.scopes.filter((s): s is TokenScope => (TOKEN_SCOPES as readonly string[]).includes(s as string)))] : ["read" as const]
  if (!scopes.length) return "Choose what it may do: read, metrics, or both."
  return { name, scopes }
}

/** A token as listed: never its secret or hash. */
export const tokenView = (t: ApiToken) => ({ id: t.id, name: t.name, scopes: t.scopes, created: t.created, ...(t.lastUsed ? { lastUsed: t.lastUsed } : {}) })
