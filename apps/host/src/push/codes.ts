import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { offerNotice } from "../about-session.js"
import type { PendingView } from "@gatehouse/shared"
import type { Broker } from "../broker.js"

/**
 * Single-use answer codes for outbound push channels (ntfy, Slack), which cannot carry a passkey. Each request gets
 * its own random allow and deny codes, kept only as hashes; a code works once, for that request only, and expires
 * with the phone window. Allow is issued only at or under the channel's own limit ("Approve from a notification").
 * Owner, 30 Nov (ADR 0047, amending invariant 8): that limit is the only ceiling, so a channel set to "Any risk,
 * including Severe" can approve a Severe request; before, Allow was never issued for Severe. Deny is always issued, and
 * a question is never answered by a code.
 */
export const SEVERE = 85
/** The top of the risk scale: a channel limit of this allows every risk, Severe included. */
export const ANY_RISK = 100

/**
 * A channel's limit as kept: maxRisk stays at most 84 in the settings file, which an older copy reads too (an invalid
 * file would stop it starting), and anyRisk, added, says any risk. An older copy keeps anyRisk and stops at High.
 */
export const limitOf = (s: { maxRisk: number; anyRisk?: boolean }): number => (s.anyRisk ? ANY_RISK : s.maxRisk)
/** A limit chosen in Settings (0 to 100), as kept. */
export const keptLimit = (risk: number): { maxRisk: number; anyRisk?: true } => (risk >= SEVERE ? { maxRisk: SEVERE - 1, anyRisk: true } : { maxRisk: risk })

const sha = (s: string) => createHash("sha256").update(s).digest()
const newCode = () => randomBytes(24).toString("base64url")

export interface IssuedCodes {
  allow?: string
  deny: string
}

export type ReplyResult = "allowed" | "denied" | "refused"

export class PushCodes {
  readonly #broker: Broker
  readonly #expiryMs: () => number
  readonly #onRefused: (reason: string, requestId?: string) => void
  readonly #now: () => number
  readonly #codes = new Map<string, { allow?: Buffer; deny: Buffer; expires: number }>()

  constructor(opts: {
    broker: Broker
    expiryMs: () => number
    onRefused: (reason: string, requestId?: string) => void
    now?: () => number
  }) {
    this.#broker = opts.broker
    this.#expiryMs = opts.expiryMs
    this.#onRefused = opts.onRefused
    this.#now = opts.now ?? Date.now
  }

  /** Codes for one request. Allow only when it is a permission or plan at or under the limit. */
  issue(view: PendingView, maxRisk: number): IssuedCodes {
    const r = view.request
    // ADR 0086: a secret exception's use is allowed on the desktop alone, so a channel never offers Allow for it.
    const allow = r.kind !== "question" && r.verdict.risk <= maxRisk && r.verdict.ruleId !== "secret-exception" ? newCode() : undefined
    const deny = newCode()
    this.#codes.set(r.id, {
      ...(allow ? { allow: sha(allow) } : {}),
      deny: sha(deny),
      expires: this.#now() + this.#expiryMs(),
    })
    return { ...(allow ? { allow } : {}), deny }
  }

  forget(id: string): void {
    this.#codes.delete(id)
  }

  clear(): void {
    this.#codes.clear()
  }

  /** Checks a code and, if it holds, answers the request on the channel `push`. */
  answer(decision: "allow" | "deny", id: string, given: string): ReplyResult {
    const entry = this.#codes.get(id)
    if (!entry) {
      this.#onRefused("a code for a request that is not waiting, or a code used already", id)
      return "refused"
    }
    if (this.#now() > entry.expires) {
      this.#codes.delete(id)
      this.#onRefused("an expired code", id)
      return "refused"
    }
    const want = decision === "allow" ? entry.allow : entry.deny
    const got = sha(given)
    if (!want || want.length !== got.length || !timingSafeEqual(want, got)) {
      this.#onRefused(`a wrong ${decision} code`, id)
      return "refused"
    }
    // Single use: once either code works, both are gone.
    this.#codes.delete(id)
    const r = this.#broker.resolve(id, { kind: "decision", decision }, "push")
    if (!r.ok) {
      this.#onRefused(`an answer the request would not take (${r.reason})`, id)
      return "refused"
    }
    return decision === "allow" ? "allowed" : "denied"
  }
}

const short = (s: string) => (s.length > 300 ? `${s.slice(0, 297)}...` : s)

/** One line about the request, redacted and short. */
export function summarise(view: PendingView, redact: (t: string) => string): string {
  const r = view.request
  if (r.kind === "question") return "Claude has a question for you."
  if (r.kind === "plan") return "Claude has a plan for you to approve."
  // ADR 0086: a secret exception's use names the exception and the files (the reason says so), to decide on the desktop.
  if (r.verdict?.ruleId === "secret-exception") return short(redact(r.verdict.reason))
  // O34: a chat's offer: who offers it, its first line and why.
  const offered = offerNotice(r.toolName, r.input)
  if (offered) return redact(offered)
  const input = r.input as Record<string, unknown>
  const pick = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : undefined)
  const raw = pick("command") ?? pick("file_path") ?? pick("url") ?? pick("path") ?? ""
  const one = redact(raw).replace(/\s+/g, " ").trim()
  return one.length > 160 ? one.slice(0, 157) + "..." : one
}

export function riskBand(risk: number): string {
  return risk >= 85 ? "Severe" : risk >= 70 ? "High" : risk >= 40 ? "Moderate" : "Low"
}
