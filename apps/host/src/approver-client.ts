import { Verdict } from "@gatehouse/shared"

export interface ApproverClientOptions {
  /** For example http://127.0.0.1:47821/mcp */
  url: string
  token: string
  /**
   * The limit for one evaluation, APPROVER_TIMEOUT_MS unless given. It may be a function, because the optional
   * judge makes a judge-eligible call slower (a model call) and the Host allows for that only while the policy has
   * it on.
   */
  timeoutMs?: number | (() => number)
  /**
   * O30: told when an evaluation timed out and is tried once more (with twice the time), so a stalled Approver shows
   * in the Host's log instead of looking like rules that do not work.
   */
  onRetry?: (call: EvaluateCall, why: string) => void
  /**
   * N36 (Everworld R-443, owner FI-129): when the Approver cannot answer (a timeout or a dropped connection), the same
   * signed rules decide in the Host instead (approver-fallback.ts), at once rather than after retries. Undefined from
   * it means it could not decide either, and the usual retries follow. Never an allow without a rule.
   */
  fallback?: (call: EvaluateCall, ctx: EvaluateCtx) => Promise<Verdict | undefined>
}

export interface EvaluateCall {
  toolName: string
  input: Record<string, unknown>
}

export interface EvaluateCtx {
  cwd: string
  sessionId: string
  projectRoot?: string
  /** /add-dir: the folders you added to this session, inside for its calls. */
  extraRoots?: string[]
  /** Owner, 8 Dec: the session's own Claude Code memory folders, inside for the file tools only. */
  memoryDirs?: string[]
  toolUseId?: string
  /** `options.mcpServer.source` from the SDK for mcp__ tools. */
  mcpSource?: string
  /** A chat or a coding session (CH-03). */
  sessionKind?: "code" | "chat"
}

/**
 * How long the Host waits for one evaluation. The spec said 5 seconds; an answer that takes 30 ms on a quiet
 * laptop took 7 on a busy one, so 15. Past it the call still escalates (invariant 1).
 */
export const APPROVER_TIMEOUT_MS = 15_000

/** N4: a connection to the Approver that dropped or was refused, worth trying again at once. */
const DROPPED = /ECONNRESET|ECONNREFUSED|EPIPE|UND_ERR_SOCKET|UND_ERR_CLOSED|socket hang up|other side closed|fetch failed/i

/** N4b: tools that only read, so asking about the same call again is safe. */
export const READ_ONLY_TOOLS: ReadonlySet<string> = new Set(["Read", "Glob", "Grep", "LS", "NotebookRead"])
/** N4b: how much longer a read waits for an evaluator that could not answer, in growing pauses, before it escalates. */
export const READ_RETRY_MS = 10_000
/** REV-015 M1: the most one evaluation may take, every retry included. Below FLOOR_HOOK_TIMEOUT_S. */
export const EVALUATE_BUDGET_MS = 90_000
/** A retry with less time than this left is not started. */
const MIN_TRY_MS = 200
/**
 * REV-015 M1 (b): the floor hook's timeout, in seconds as the SDK takes it: above the longest evaluation, so a slow
 * check is never cut short by the hook's limit, and with onFailure "block" a hook that still fails or times out blocks
 * the call instead of letting it through.
 */
export const FLOOR_HOOK_TIMEOUT_S = 120
/**
 * REV-021 N1: the floor hook's own deadline, for everything it does (the evaluation and the checks around it), safely
 * below FLOOR_HOOK_TIMEOUT_S; past it the call is asked.
 */
export const FLOOR_HOOK_DEADLINE_MS = 100_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** What the Host acts on whenever the Approver cannot give a valid answer. It is never an allow. */
export function unavailableVerdict(why: string): Verdict {
  return {
    outcome: "escalate",
    ruleId: "evaluator-unavailable",
    reason: `The policy evaluator could not be reached (${why}), so this needs your approval.`,
    risk: 50,
    decidedBy: "evaluator-unavailable",
    policyHash: "none",
  }
}

/**
 * Calls the Approver's evaluate_permission tool. The Approver is stateless, so each call is a single
 * JSON-RPC request. Any failure (down, slow, refused, garbled, wrong shape) becomes an escalation, which is
 * invariant 1: the Host never turns a failure into an allow, and this never throws.
 */
export class ApproverClient {
  readonly #opts: Omit<Required<ApproverClientOptions>, "onRetry" | "fallback"> & Pick<ApproverClientOptions, "onRetry" | "fallback">
  #id = 0
  /** E-026: how long the last evaluations took (ms), and when one timed out, for the computer's health. */
  #took: number[] = []
  #timeouts: number[] = []

  constructor(opts: ApproverClientOptions) {
    this.#opts = { timeoutMs: APPROVER_TIMEOUT_MS, ...opts }
  }

  /**
   * O30 (owner, 14 Nov: "the rules working sometimes"): an evaluation that times out is tried once more with twice the
   * time, because the Approver stalls now and then when the computer is short of memory (its PowerShell parser took
   * 20 and 32 seconds on 12 and 14 Nov) while a decision usually takes a few milliseconds. Only a timeout is retried;
   * a second timeout, or any other failure, still escalates (invariant 1).
   */
  async evaluate(call: EvaluateCall, ctx: EvaluateCtx): Promise<Verdict> {
    const started = Date.now()
    // REV-015 M1 (QA-006, 30 Dec): every retry below shares one budget, so the worst case is EVALUATE_BUDGET_MS whatever
    // happens, and each try's own limit is cut to what is left. The floor hook's timeout (FLOOR_HOOK_TIMEOUT_S) is set
    // above it.
    const deadline = started + EVALUATE_BUDGET_MS
    const left = () => deadline - Date.now()
    const once = (factor: number, by = deadline) => this.#evaluateOnce(call, ctx, factor, by - Date.now())
    const unavailable = (v: Verdict) => v.ruleId === "evaluator-unavailable"
    // N4 (Everworld, 29 Dec): a dropped connection on a loaded computer (ECONNRESET at 09:58 refused a worker's claim) is
    // tried again twice, a moment apart, before it escalates. Still never an allow (invariant 1).
    const afterDrops = async (v: Verdict, factor: number) => {
      for (const pause of [300, 900]) {
        if (!unavailable(v) || !DROPPED.test(v.reason) || left() <= pause + MIN_TRY_MS) break
        this.#opts.onRetry?.(call, "connection dropped")
        await sleep(pause)
        v = await once(factor)
      }
      return v
    }
    let v = await once(1)
    // N36: the Approver could not answer (a timeout or a dropped connection): the same signed rules decide in the Host,
    // at once. Only when that cannot decide either do the retries below follow.
    if (this.#opts.fallback && unavailable(v) && (v.reason.includes("(timed out)") || DROPPED.test(v.reason))) {
      this.#opts.onRetry?.(call, "decided in the Host")
      const f = await this.#opts.fallback(call, ctx).catch(() => undefined)
      if (f) return this.#noted(started, f, v.reason.includes("(timed out)"))
    }
    v = await afterDrops(v, 1)
    let timedOut = false
    if (unavailable(v) && v.reason.includes("(timed out)") && left() > MIN_TRY_MS) {
      this.#opts.onRetry?.(call, "timed out")
      timedOut = true
      // N4b: the retry with twice the time can itself be dropped (07:56 on 30 Dec: a timeout, then ECONNRESET).
      v = await afterDrops(await once(2), 2)
    }
    // N4b (Everworld R-377, 30 Dec): a read that changes nothing is safe to ask about again, so while the evaluator is
    // swamped (a restart bringing many sessions back at once) it is tried again, with growing pauses, for up to
    // READ_RETRY_MS more before it escalates. The Approver still decides; a failure is still never an allow.
    // Only a swamped evaluator (a timeout or a dropped connection) is waited out; a malformed answer or a refusal is not
    // load, and escalates at once as before.
    const swamped = (x: Verdict) => unavailable(x) && (x.reason.includes("(timed out)") || DROPPED.test(x.reason))
    // REV-015 M1 (a): READ_RETRY_MS is a real deadline: each try is cut to the time left in it, not only its start.
    if (swamped(v) && READ_ONLY_TOOLS.has(call.toolName)) {
      const until = Math.min(Date.now() + READ_RETRY_MS, deadline)
      for (const pause of [500, 1_000, 2_000, 3_000, 3_500]) {
        if (!swamped(v) || Date.now() + pause + MIN_TRY_MS > until) break
        this.#opts.onRetry?.(call, "a read, tried again")
        await sleep(pause)
        v = await once(1, until)
      }
    }
    return this.#noted(started, v, timedOut)
  }

  /** E-026: the time an evaluation took, and whether it timed out at all, for the computer's health. The verdict is returned as it is. */
  #noted(started: number, v: Verdict, timedOut: boolean): Verdict {
    const now = Date.now()
    this.#took = [...this.#took, now - started].slice(-100)
    if (timedOut) this.#timeouts.push(now)
    return v
  }

  /** E-026: the 90th percentile of the last evaluations' times, and how many timed out in the last hour. */
  timings(now = Date.now()): { p90Ms?: number; timeouts: number } {
    this.#timeouts = this.#timeouts.filter((t) => now - t < 3_600_000)
    const sorted = [...this.#took].sort((a, b) => a - b)
    const p90 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(0.9 * sorted.length) - 1)] : undefined
    return { ...(p90 !== undefined ? { p90Ms: p90 } : {}), timeouts: this.#timeouts.length }
  }

  async #evaluateOnce(call: EvaluateCall, ctx: EvaluateCtx, factor: number, capMs: number): Promise<Verdict> {
    if (capMs <= 0) return unavailableVerdict("timed out")
    try {
      const result = await this.#callTool(
        "evaluate_permission",
        {
          toolName: call.toolName,
          input: call.input,
          ctx,
        },
        factor,
        capMs,
      )
      const parsed = Verdict.safeParse(result.structuredContent)
      if (!parsed.success) return unavailableVerdict("malformed answer")
      return parsed.data
    } catch (e) {
      return unavailableVerdict(describe(e))
    }
  }

  /**
   * Engages or re-arms the Approver's deny-all switch. Resolves true only when the Approver confirmed the
   * new state. It never throws: when the Approver is down the Host's own flag still denies everything.
   */
  async setKillSwitch(engaged: boolean, by?: string, reason?: string): Promise<boolean> {
    try {
      const result = await this.#callTool("kill_switch", {
        engaged,
        ...(by !== undefined ? { by } : {}),
        ...(reason !== undefined ? { reason } : {}),
      })
      return (result.structuredContent as { engaged?: boolean } | undefined)?.engaged === engaged
    } catch {
      return false
    }
  }

  /** The Approver's policy_status, or undefined when it cannot be reached. */
  async status(): Promise<Record<string, unknown> | undefined> {
    try {
      const result = await this.#callTool("policy_status", {})
      return result.structuredContent as Record<string, unknown>
    } catch {
      return undefined
    }
  }

  async #callTool(
    name: string,
    args: Record<string, unknown>,
    factor = 1,
    capMs = Number.POSITIVE_INFINITY,
  ): Promise<{ structuredContent?: unknown; isError?: boolean }> {
    const res = await fetch(this.#opts.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${this.#opts.token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: ++this.#id,
        method: "tools/call",
        params: { name, arguments: args },
      }),
      signal: AbortSignal.timeout(
        Math.max(
          1,
          Math.min(capMs, factor * (typeof this.#opts.timeoutMs === "function" ? this.#opts.timeoutMs() : this.#opts.timeoutMs)),
        ),
      ),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const body = (await res.json()) as {
      result?: { structuredContent?: unknown; isError?: boolean }
      error?: unknown
    }
    if (body.error !== undefined || body.result === undefined) throw new Error("error reply")
    if (body.result.isError) throw new Error("tool error")
    return body.result
  }
}

function describe(e: unknown): string {
  const err = e as { name?: string; cause?: { code?: string }; message?: string }
  if (err.name === "TimeoutError" || err.name === "AbortError") return "timed out"
  if (err.cause?.code) return err.cause.code
  return err.message ?? "unknown error"
}
