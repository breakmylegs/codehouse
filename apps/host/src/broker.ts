import { EventEmitter } from "node:events"
import {
  computePayloadHash,
  newNonce,
  uuidv7,
  type Effects,
  type Touch,
  type Blast,
  type CostDelta,
  type EscalationRequest,
  type Verdict,
} from "@gatehouse/shared"
import type { RememberFor } from "@gatehouse/shared/ws-protocol"
import { msUntilPhoneAllowed, phoneHeld, type QuietHours } from "./quiet-hours.js"
import { HANDOFF_RULE } from "./about-session.js"
import { SECRET_EXCEPTION_RULE } from "@gatehouse/policy"
import { AUTONOMY_RAISE_RULE } from "./autonomy.js"

/** `push` is an outbound notification channel such as ntfy: it answers with a one-time code. */
/** O41: "cnw" is Codehouse Neighbourhood Watch, your own server, with the desktop's scope. */
export type Channel = "desktop" | "phone" | "push" | "cnw"

/**
 * The channel the audit log records. Neighbourhood Watch drives the desktop interface, so its decisions are recorded
 * as the desktop's (older copies read the log after an update is undone, and know no other channel); each command
 * from it is recorded first as cnw_command, with the CNW user (server.ts).
 */
export const auditChannelOf = (c: Channel | "timeout" | "host"): Exclude<Channel, "cnw"> | "timeout" | "host" =>
  c === "cnw" ? "desktop" : c
export type RequestKind = EscalationRequest["kind"]

export type Answer =
  | {
      kind: "decision"
      decision: "allow" | "deny"
      /** Said to the agent. At most 500 characters. */
      message?: string
      /** Desktop only: the user edited the input before allowing (invariant 10 re-checks it). */
      updatedInput?: Record<string, unknown>
      /** Desktop only: also write a narrow remember rule. */
      remember?: boolean
      /** C-013: and how it is limited. */
      rememberFor?: RememberFor
    }
  | { kind: "answers"; answers: Record<string, string> }

export interface Resolution {
  outcome: "allow" | "deny" | "timeout" | "cancelled"
  /** Who decided. `timeout` and `host` are not people. */
  channel: Channel | "timeout" | "host"
  message?: string
  updatedInput?: Record<string, unknown>
  answers?: Record<string, string>
  remember?: boolean
  rememberFor?: RememberFor
  at: string
  waitedMs: number
  /** E-032: allowed under the two-person rule, by the desktop and the phone's passkey both. */
  coSigned?: true
}

export type ResolveResult =
  | { ok: true; resolution: Resolution }
  | {
      ok: false
      reason: "not-pending" | "invalid-answer" | "not-allowed-on-channel" | "co-sign-pending"
      detail?: string
    }

export interface BrokerRequestSpec {
  kind: RequestKind
  sessionId: string
  toolUseId: string
  toolName: string
  /** The real input. The desktop shows it. The copy in the request is redacted. */
  input: Record<string, unknown>
  cwd: string
  project: string
  verdict: Verdict
  /** G20: what the call would delete or throw away, shown on the desktop and the phone. */
  effects?: Effects
  /** D-014: the paths it would move or overwrite. */
  touches?: Touch[]
  /** E-024: what depends on what an apply deletes or replaces. */
  blast?: Blast[]
  /** E-019: the monthly change an apply's plan makes. */
  cost?: CostDelta
  /** The SDK's abort signal for this call. */
  signal?: AbortSignal
  /** The ask must not be approvable by a stray keystroke. */
  defaultToNo?: boolean
}

export interface PendingView {
  request: EscalationRequest
  rawInput: Record<string, unknown>
  defaultToNo: boolean
  phone: "none" | "held" | "delivered" | "expired" | "desk"
  hardDeadline: string
}

/** What the relay side provides. Added with the relay in a later phase. */
export interface PhoneChannel {
  deliver(request: EscalationRequest): Promise<void>
  /** Told when a request is answered elsewhere, so the phone can show the outcome. */
  cancel(id: string, summary: string): Promise<void>
}

export interface BrokerOptions {
  phoneExpiryMs: number
  hardTimeoutMs: number
  quietHours?: () => QuietHours | undefined
  /**
   * E-094, the escalation ladder: how long the phone and the push channels (ntfy, Slack) wait before they are told of a
   * request. Off unless set: then every channel is told at once. It only delays telling; the request's deadlines are
   * unchanged, and an answer from any channel still counts at any time.
   */
  ladder?: () => { phoneMs?: number; pushMs?: number; onlyWhenHere?: boolean } | undefined
  /** Mac fork (owner, 18 Nov): nobody is using the computer. With the ladder's onlyWhenHere, away tells every channel at once. */
  away?: () => Promise<boolean>
  phone?: PhoneChannel
  /**
   * E-032, the two-person rule (opt-in per project): whether this request's allow needs both the desktop and the
   * paired phone's passkey. A deny from either is a deny; the deadlines are unchanged, so waiting for the second is a
   * timeout and a deny.
   */
  coSign?: (spec: BrokerRequestSpec) => boolean
  /** Makes the redacted copy of the input that the phone and the audit see (invariant 12). */
  redact: <T>(value: T) => T
  now?: () => Date
}

export interface BrokerEvents {
  created: [PendingView]
  resolved: [{ id: string; sessionId: string; request: EscalationRequest; resolution: Resolution }]
  phone: [{ id: string; status: PendingView["phone"] }]
  /** E-094: the push channels may tell you of it now (at once, or after the ladder's wait). */
  push_due: [PendingView]
  /** E-032: the first of the two allows the two-person rule needs, and from which side. */
  half: [{ id: string; sessionId: string; side: "desktop" | "phone" }]
}

interface Entry {
  view: PendingView
  spec: BrokerRequestSpec
  createdMs: number
  resolve: (r: Resolution) => void
  timers: NodeJS.Timeout[]
  abort?: { signal: AbortSignal; listener: () => void }
  /** Mac fork: what the ladder holds back only while you are here (onlyWhenHere), for hurry(). */
  held?: Array<{ timer: NodeJS.Timeout; tell: () => boolean }>
  /** E-032: the first allow, when the two-person rule needs two. */
  half?: "desktop" | "phone"
  /** E-036: you chose on the phone to decide it at your desk: no more pings. */
  atDesk?: true
}

const MAX_MESSAGE = 500
const MAX_ANSWER = 4000

export function describeResolution(r: Resolution): string {
  const when = r.at.slice(11, 16)
  switch (r.outcome) {
    case "allow":
      return `Approved on ${r.channel} at ${when}`
    case "deny":
      return `Denied on ${r.channel} at ${when}`
    case "timeout":
      return "Timed out waiting for approval"
    case "cancelled":
      return "Cancelled"
  }
}

/**
 * Holds every request that needs a person and takes the first valid answer from the desktop or the phone.
 * Each request has one deadline for the phone (10 minutes by default) and one hard deadline (30 minutes),
 * after which it is denied. A request leaves the table the instant it is answered, so a second answer
 * from the other channel finds nothing to answer. The broker decides nothing itself.
 */
export class Broker extends EventEmitter<BrokerEvents> {
  readonly #opts: BrokerOptions
  readonly #pending = new Map<string, Entry>()

  constructor(opts: BrokerOptions) {
    super()
    this.#opts = opts
  }

  #now(): Date {
    return (this.#opts.now ?? (() => new Date()))()
  }

  list(): PendingView[] {
    return [...this.#pending.values()].map((e) => e.view)
  }

  get(id: string): PendingView | undefined {
    return this.#pending.get(id)?.view
  }

  countFor(sessionId: string): number {
    return [...this.#pending.values()].filter((e) => e.spec.sessionId === sessionId).length
  }

  /** Waits for an answer. Always resolves, never rejects: a timeout and a cancellation are resolutions. */
  request(spec: BrokerRequestSpec): Promise<Resolution> {
    const created = this.#now()
    const expiresAt = new Date(created.getTime() + this.#opts.phoneExpiryMs)
    const base: Omit<EscalationRequest, "payloadHash"> = {
      id: uuidv7(created.getTime()),
      nonce: newNonce(),
      kind: spec.kind,
      sessionId: spec.sessionId,
      toolUseId: spec.toolUseId,
      toolName: spec.toolName,
      input: this.#opts.redact(spec.input),
      cwd: this.#opts.redact(spec.cwd),
      project: this.#opts.redact(spec.project),
      verdict: this.#opts.redact(spec.verdict),
      ...(spec.effects ? { effects: this.#opts.redact(spec.effects) } : {}),
      ...(spec.touches?.length ? { touches: this.#opts.redact(spec.touches) } : {}),
      ...(spec.blast?.length ? { blast: this.#opts.redact(spec.blast) } : {}),
      ...(spec.cost ? { cost: this.#opts.redact(spec.cost) } : {}),
      createdAt: created.toISOString(),
      expiresAt: expiresAt.toISOString(),
    }
    const request: EscalationRequest = { ...base, payloadHash: computePayloadHash(base) }
    const hardDeadline = new Date(created.getTime() + this.#opts.hardTimeoutMs)
    const view: PendingView = {
      request,
      rawInput: spec.input,
      defaultToNo: spec.defaultToNo === true,
      phone: "none",
      hardDeadline: hardDeadline.toISOString(),
    }

    return new Promise<Resolution>((resolve) => {
      const entry: Entry = { view, spec, createdMs: created.getTime(), resolve, timers: [] }
      this.#pending.set(request.id, entry)

      const signal = spec.signal
      if (signal) {
        if (signal.aborted) {
          this.#finish(
            request.id,
            this.#resolution("cancelled", "host", { message: "The session was interrupted" }),
          )
          return
        }
        const listener = () =>
          this.#finish(
            request.id,
            this.#resolution("cancelled", "host", { message: "The session was interrupted" }),
          )
        signal.addEventListener("abort", listener, { once: true })
        entry.abort = { signal, listener }
      }

      entry.timers.push(
        setTimeout(
          () =>
            this.#finish(
              request.id,
              this.#resolution("timeout", "timeout", { message: "Timed out waiting for approval" }),
            ),
          this.#opts.hardTimeoutMs,
        ),
      )
      entry.timers.push(setTimeout(() => this.#phoneExpired(request.id), this.#opts.phoneExpiryMs))

      this.emit("created", view)
      // E-094: the phone and the push channels at once, or each after its wait on the ladder.
      const ladder = this.#opts.ladder?.()
      const after = (ms: number | undefined, f: () => void) => {
        if (!ms || ms <= 0) return f()
        // Once only: hurry() may tell it before its time.
        let told = false
        const once = (): boolean => {
          if (told) return false
          told = true
          f()
          return true
        }
        const t = setTimeout(once, ms)
        t.unref?.()
        entry.timers.push(t)
        if (ladder?.onlyWhenHere) (entry.held ??= []).push({ timer: t, tell: once })
      }
      const tell = (l: typeof ladder) => {
        after(l?.phoneMs, () => this.#deliverToPhone(request.id))
        after(l?.pushMs, () => {
          // E-036: not once you chose to decide it at your desk.
          if (this.#pending.has(request.id) && !this.#pending.get(request.id)?.atDesk) this.emit("push_due", view)
        })
      }
      const away = this.#opts.away
      if (ladder?.onlyWhenHere && away && (ladder.phoneMs || ladder.pushMs))
        void away().then((a) => tell(a ? undefined : ladder), () => tell(ladder))
      else tell(ladder)
    })
  }

  /**
   * Mac fork (owner, 25 Nov): you have left the computer (the screen locked or the Mac went to sleep), so what the
   * ladder holds back only while you are here is told now. A wait the ladder has without onlyWhenHere is kept. Returns
   * how many tellings went early. It only tells sooner: nothing is decided.
   */
  hurry(): number {
    let n = 0
    for (const e of this.#pending.values()) {
      const held = e.held ?? []
      e.held = []
      for (const h of held) {
        clearTimeout(h.timer)
        if (h.tell()) n++
      }
    }
    return n
  }

  #resolution(
    outcome: Resolution["outcome"],
    channel: Resolution["channel"],
    extra: Partial<Resolution> = {},
  ): Resolution {
    return { outcome, channel, at: this.#now().toISOString(), waitedMs: 0, ...extra }
  }

  #deliverToPhone(id: string): void {
    const entry = this.#pending.get(id)
    const phone = this.#opts.phone
    if (!entry || !phone || entry.atDesk) return
    const now = this.#now()
    const quiet = this.#opts.quietHours?.()
    if (phoneHeld(now, quiet)) {
      this.#setPhone(entry, "held")
      const wait = msUntilPhoneAllowed(now, quiet)
      if (wait !== undefined) {
        const t = setTimeout(() => this.#deliverToPhone(id), wait)
        t.unref?.()
        entry.timers.push(t)
      }
      return
    }
    if (now.getTime() >= new Date(entry.view.request.expiresAt).getTime()) return
    this.#setPhone(entry, "delivered")
    phone.deliver(entry.view.request).catch(() => this.#setPhone(entry, "none"))
  }

  #setPhone(entry: Entry, status: PendingView["phone"]): void {
    if (entry.view.phone === status) return
    entry.view.phone = status
    this.emit("phone", { id: entry.view.request.id, status })
  }

  #phoneExpired(id: string): void {
    const entry = this.#pending.get(id)
    if (!entry) return
    if (entry.view.phone === "delivered" || entry.view.phone === "held") {
      this.#setPhone(entry, "expired")
      void this.#opts.phone
        ?.cancel(id, "Expired on the phone. Still waiting on the desktop.")
        ?.catch(() => undefined)
    }
  }

  /**
   * E-036: "Decide at my desk", from the phone: the request stops pinging the phone and the push channels and goes to
   * the top of the desktop's list. It only defers: it decides nothing, and the request still times out to a deny.
   */
  defer(id: string): boolean {
    const entry = this.#pending.get(id)
    if (!entry) return false
    entry.atDesk = true
    for (const h of entry.held ?? []) clearTimeout(h.timer)
    entry.held = []
    this.#setPhone(entry, "desk")
    void this.#opts.phone?.cancel(id, "You chose to decide this at your desk.")?.catch(() => undefined)
    return true
  }

  /** Takes an answer. The first valid one for a request wins, whichever channel it came from. */
  resolve(id: string, answer: Answer, channel: Channel): ResolveResult {
    const entry = this.#pending.get(id)
    if (!entry) return { ok: false, reason: "not-pending" }
    const problem = this.#validate(entry, answer, channel)
    if (problem) return problem

    const waitedMs = this.#now().getTime() - entry.createdMs
    // E-032: under the two-person rule an allow needs the desktop and the phone's passkey, one after the other.
    let coSigned = false
    if (answer.kind === "decision" && answer.decision === "allow" && entry.view.request.kind === "permission" && this.#opts.coSign?.(entry.spec)) {
      if (answer.updatedInput !== undefined || answer.remember || answer.rememberFor)
        return { ok: false, reason: "invalid-answer", detail: "Under the two-person rule a request is allowed as it is, never edited or remembered." }
      const side = channel === "phone" ? "phone" : channel === "desktop" || channel === "cnw" ? "desktop" : undefined
      if (!side)
        return { ok: false, reason: "not-allowed-on-channel", detail: "Under the two-person rule this needs the desktop and your phone's passkey, not a notification's code." }
      if (entry.half === side) return { ok: false, reason: "co-sign-pending", detail: "Already allowed here: it needs the other one now." }
      if (!entry.half) {
        entry.half = side
        this.emit("half", { id, sessionId: entry.spec.sessionId, side })
        return {
          ok: false,
          reason: "co-sign-pending",
          detail: side === "desktop" ? "Allowed here. Under the two-person rule, allow it with your phone's passkey too before it times out." : "Allowed on the phone. Under the two-person rule, allow it on the desktop too before it times out.",
        }
      }
      coSigned = true
    }
    let resolution: Resolution
    if (answer.kind === "answers") {
      resolution = this.#resolution("allow", channel, { answers: answer.answers, waitedMs })
    } else {
      resolution = this.#resolution(answer.decision, channel, {
        waitedMs,
        ...(answer.message !== undefined ? { message: answer.message } : {}),
        ...(answer.updatedInput !== undefined ? { updatedInput: answer.updatedInput } : {}),
        ...(answer.remember ? { remember: true } : {}),
        ...(answer.remember && answer.rememberFor ? { rememberFor: answer.rememberFor } : {}),
      })
    }
    if (coSigned) resolution = { ...resolution, coSigned: true }
    this.#finish(id, resolution)
    return { ok: true, resolution }
  }

  #validate(entry: Entry, answer: Answer, channel: Channel): ResolveResult | undefined {
    const kind = entry.view.request.kind
    // O34: a chat's prompt for a code session is allowed only by you, on the desktop, each time: never remembered.
    if (entry.view.request.verdict.ruleId === HANDOFF_RULE && answer.kind !== "answers") {
      if (answer.remember || answer.rememberFor)
        return { ok: false, reason: "invalid-answer", detail: "This is approved each time; it cannot be remembered" }
      if (answer.decision === "allow" && channel !== "desktop" && channel !== "cnw")
        return {
          ok: false,
          reason: "not-allowed-on-channel",
          detail: "Only you, on the desktop, can send a chat's prompt to a session",
        }
    }
    // ADR 0086 (owner, 6 Dec): a use of a secrets file under a secret exception is allowed only by you, on this computer's
    // desktop, each time: never remembered, never from the phone, a push channel or Neighbourhood Watch. Deny works anywhere.
    if (entry.view.request.verdict.ruleId === SECRET_EXCEPTION_RULE && answer.kind !== "answers") {
      if (answer.remember || answer.rememberFor)
        return { ok: false, reason: "invalid-answer", detail: "A secret exception is approved each time; it cannot be remembered" }
      if (answer.decision === "allow" && channel !== "desktop")
        return { ok: false, reason: "not-allowed-on-channel", detail: "Only you, on the desktop, can approve a use of a secrets file" }
    }
    // D-019: raising a cap you accepted on the desktop is confirmed by the paired phone's passkey alone, never remembered.
    if (entry.view.request.verdict.ruleId === AUTONOMY_RAISE_RULE && answer.kind !== "answers") {
      if (answer.remember || answer.rememberFor || answer.updatedInput !== undefined)
        return { ok: false, reason: "invalid-answer", detail: "This is confirmed as it is, each time" }
      if (answer.decision === "allow" && channel !== "phone")
        return { ok: false, reason: "not-allowed-on-channel", detail: "Only your paired phone's passkey can confirm raising a cap" }
    }
    if (answer.kind === "answers") {
      if (kind !== "question")
        return { ok: false, reason: "invalid-answer", detail: "This request is not a question" }
      const questions = (entry.spec.input.questions as { question?: unknown }[] | undefined) ?? []
      const wanted = questions.map((q) => String(q.question ?? ""))
      const keys = Object.keys(answer.answers)
      if (keys.length === 0 || keys.some((k) => !wanted.includes(k))) {
        return {
          ok: false,
          reason: "invalid-answer",
          detail: "Answers must be keyed by the question text",
        }
      }
      if (wanted.some((q) => !keys.includes(q))) {
        return { ok: false, reason: "invalid-answer", detail: "Every question needs an answer" }
      }
      for (const v of Object.values(answer.answers)) {
        if (typeof v !== "string" || v.length === 0 || v.length > MAX_ANSWER) {
          return { ok: false, reason: "invalid-answer", detail: "An answer is empty or too long" }
        }
      }
      return undefined
    }
    if (kind === "question") {
      // A question can also be declined.
      if (answer.decision !== "deny")
        return { ok: false, reason: "invalid-answer", detail: "A question needs answers" }
    }
    if (answer.decision !== "allow" && answer.decision !== "deny") {
      return { ok: false, reason: "invalid-answer", detail: "Decision must be allow or deny" }
    }
    if (
      answer.message !== undefined &&
      (typeof answer.message !== "string" || answer.message.length > MAX_MESSAGE)
    ) {
      return {
        ok: false,
        reason: "invalid-answer",
        detail: `The message is limited to ${MAX_MESSAGE} characters`,
      }
    }
    // Invariant 11: the phone and push channels can allow, deny, answer and kill. They cannot edit input or create rules.
    if (
      channel !== "desktop" &&
      channel !== "cnw" &&
      (answer.updatedInput !== undefined || answer.remember || answer.rememberFor)
    ) {
      return {
        ok: false,
        reason: "not-allowed-on-channel",
        detail: "The phone cannot edit input or remember rules",
      }
    }
    if (
      answer.updatedInput !== undefined &&
      (typeof answer.updatedInput !== "object" || answer.updatedInput === null)
    ) {
      return { ok: false, reason: "invalid-answer", detail: "updatedInput must be an object" }
    }
    if (answer.decision === "deny" && (answer.updatedInput !== undefined || answer.remember)) {
      return {
        ok: false,
        reason: "invalid-answer",
        detail: "A denial cannot carry edits or remember",
      }
    }
    return undefined
  }

  #finish(id: string, resolution: Resolution): void {
    const entry = this.#pending.get(id)
    if (!entry) return
    this.#pending.delete(id)
    for (const t of entry.timers) clearTimeout(t)
    if (entry.abort) entry.abort.signal.removeEventListener("abort", entry.abort.listener)
    if (resolution.waitedMs === 0) resolution.waitedMs = this.#now().getTime() - entry.createdMs
    entry.resolve(resolution)
    this.emit("resolved", {
      id,
      sessionId: entry.spec.sessionId,
      request: entry.view.request,
      resolution,
    })
    // Tell the other channel the outcome. Best effort: the answer is already final.
    if (entry.view.phone === "delivered" || entry.view.phone === "held") {
      void this.#opts.phone?.cancel(id, describeResolution(resolution))?.catch(() => undefined)
    }
  }

  /** Cancels every request of one session (an interrupt). */
  cancelSession(sessionId: string, message = "The session was interrupted"): number {
    let n = 0
    for (const [id, e] of [...this.#pending]) {
      if (e.spec.sessionId === sessionId) {
        this.#finish(id, this.#resolution("cancelled", "host", { message }))
        n++
      }
    }
    return n
  }

  /** Cancels everything (the kill switch). */
  cancelAll(message = "The kill switch was engaged"): number {
    let n = 0
    for (const id of [...this.#pending.keys()]) {
      this.#finish(id, this.#resolution("cancelled", "host", { message }))
      n++
    }
    return n
  }
}
