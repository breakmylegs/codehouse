import crypto from "node:crypto"

/**
 * O56, feature 2b (owner, 25 Nov; ADR 0028): Approve and Deny on a Web Push notification. A push for a request newly
 * waiting carries single-use codes, one for Deny and, under High (70), one for Approve, as invariant 8's push channels
 * do. They travel only inside the push, which Web Push encrypts to that one device; CNW keeps only their hashes, for the
 * push's window. Using one uses up both. The code is the credential for that one answer: who it was for, which
 * computer and request, and which answer, are what CNW kept, never what the device sends.
 */
export const PUSH_CODE_MS = 10 * 60_000
/** Approve is offered below this risk; High and Severe always open the page (and Severe wants a recent sign-in there). */
export const PUSH_ALLOW_BELOW = 70

export interface PushCode {
  user: string
  computer: string
  requestId: string
  decision: "allow" | "deny"
  until: number
  /** The other code issued with it, used up with it. */
  sibling?: string
}

const hash = (code: string) => crypto.createHash("sha256").update(code).digest("hex")

export class PushCodes {
  readonly #codes = new Map<string, PushCode>()
  readonly #now: () => number

  constructor(now: () => number = Date.now) {
    this.#now = now
  }

  /** Codes for one person's device and one request: Deny always, Approve only under High. */
  issue(user: string, computer: string, requestId: string, risk: number): { allow?: string; deny: string } {
    this.#sweep()
    const until = this.#now() + PUSH_CODE_MS
    const deny = crypto.randomBytes(24).toString("base64url")
    const allow = risk < PUSH_ALLOW_BELOW ? crypto.randomBytes(24).toString("base64url") : undefined
    this.#codes.set(hash(deny), { user, computer, requestId, decision: "deny", until, ...(allow ? { sibling: hash(allow) } : {}) })
    if (allow) this.#codes.set(hash(allow), { user, computer, requestId, decision: "allow", until, sibling: hash(deny) })
    return { deny, ...(allow ? { allow } : {}) }
  }

  /** What a code was issued for, used up with its sibling; undefined for one unknown, used or out of date. */
  use(code: string): PushCode | undefined {
    if (typeof code !== "string" || code.length < 16 || code.length > 100) return undefined
    const h = hash(code)
    const c = this.#codes.get(h)
    if (!c) return undefined
    this.#codes.delete(h)
    if (c.sibling) this.#codes.delete(c.sibling)
    return c.until > this.#now() ? c : undefined
  }

  get size(): number {
    return this.#codes.size
  }

  /** O64: a removed pairing's codes go with it; no other pairing's are touched. */
  forgetComputer(computer: string): void {
    for (const [h, c] of this.#codes) if (c.computer === computer) this.#codes.delete(h)
  }

  #sweep(): void {
    const t = this.#now()
    for (const [h, c] of this.#codes) if (c.until <= t) this.#codes.delete(h)
  }
}
