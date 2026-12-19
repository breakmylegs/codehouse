/**
 * Extreme approval carries on by itself until the build queue is empty (owner, 30 Oct; CLAUDE.md invariant 3). After
 * each turn the Host sends CARRY_ON_PROMPT, until Claude ends a reply with QUEUE EMPTY, a limit is reached, a turn
 * fails, or you stop it. Your own message starts a new run, with its own count and spend.
 */
export const CARRY_ON_PROMPT =
  "Carry on with the next item in your build queue, without asking me anything: where you would ask, choose the recommended option yourself. When nothing is left in the queue, end your reply with the line QUEUE EMPTY."

/** Sent to a session that was working when Codehouse closed, restarted or updated, so it picks up by itself (owner, 31 Oct). */
export const RESUME_PROMPT =
  "Codehouse restarted while you were working, which stopped your last turn part way. Carry on from where you were, without starting again."

/** Sent to a session Codehouse paused at the plan limit while it was working, when it starts again. */
export const LIMIT_RESUME_PROMPT =
  "Codehouse paused you because the plan's 5-hour limit was nearly used up, which stopped your last turn part way. You may carry on now. Continue from where you were, without starting again."

/**
 * Whether a reply ends with the line `word` (O11: it matched anywhere, so a reply that only quoted the instruction ended
 * the run). Only the last line with words counts; markdown around it (bold, a quote mark, a full stop) is allowed.
 */
function endsWithLine(text: string, word: string): boolean {
  const last = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .at(-1)
  return last !== undefined && new RegExp(`^[>*_\`\\s]*${word}[*_\`.!\\s]*$`).test(last)
}
const QUEUE_EMPTY = { test: (t: string) => endsWithLine(t, "QUEUE EMPTY") }
const GOAL_MET = { test: (t: string) => endsWithLine(t, "GOAL MET") }

/** B25: a goal is one line, the check to run, such as "npm test". */
export const MAX_GOAL = 300
export const goalOk = (check: string): boolean =>
  check.trim().length > 0 && check.length <= MAX_GOAL && !/[\r\n]/.test(check)

/**
 * B25 (goal mode): what Extreme approval sends after each turn when the session has a goal. The check runs as
 * Claude's own tool call, so the floor and the Approver decide it like any other.
 */
export const goalPrompt = (check: string): string =>
  `Carry on towards the goal, without asking me anything: where you would ask, choose the recommended option yourself. When you think it is met, run exactly this check: ${check.trim()} . If it passes, end your reply with the line GOAL MET. If it fails, fix what it shows and keep going; never end with GOAL MET unless that check passed just now.`

/**
 * What your phone is told (backlog O16) when a run of Extreme approval ends, or a turn may be stuck. A run that ended
 * because the queue is empty is told as that, and one you stopped needs no telling, so those give nothing.
 */
export function noteFor(
  type: "carry_on_end" | "stuck",
  data: Record<string, unknown>,
): { title: string; body: string } | undefined {
  if (type === "stuck")
    return {
      title: "Possibly stuck",
      body: "Nothing has come from Claude for two minutes, and nothing is waiting for you. Look in Codehouse; Interrupt stops it.",
    }
  const turns = typeof data.turns === "number" ? data.turns : 0
  const done = `after ${turns} automatic turn${turns === 1 ? "" : "s"}`
  switch (data.why) {
    case "goal":
      return { title: "Goal met", body: `The goal's check passed ${done}.` }
    case "turns":
      return {
        title: "Stopped at the turn limit",
        body: `Max approval stopped ${done}, the most Settings allows. Send a message to carry on.`,
      }
    case "spend":
      return {
        title: "Stopped at the spending limit",
        body: `Max approval stopped ${done}, at the spending Settings allows. Send a message to carry on.`,
      }
    case "stalled":
      return {
        title: "Stopped: no work done",
        body: `Two turns in a row did no work, so Max approval stopped ${done}.`,
      }
    case "repeating":
      return {
        title: "Stopped: saying the same thing",
        body: `Three replies in a row said much the same, so Max approval stopped ${done}. It is probably waiting for something only you can do; your next message carries on.`,
      }
    case "fitness":
      return {
        title: "Not done: a fitness check fails",
        body: `Claude said it was done ${done}, but ${typeof data.fitness === "string" ? data.fitness : "one of the project's fitness checks fails"}. Look in Codehouse.`,
      }
    case "error":
      return {
        title: "Stopped: a turn failed",
        body: `A turn failed, so Max approval stopped ${done}. Look in Codehouse.`,
      }
    default:
      return undefined
  }
}

/**
 * Owner, 8 Dec ("when the session is waiting for something to happen otherwise it just keeps repeating"): while the
 * session has a background task running (a command, a monitor, a subagent), carrying on is held until the tasks end, and
 * Claude Code wakes the session itself when one finishes. Held no longer than this, so a server left running cannot
 * stop the run for good.
 */
export const CARRY_ON_HOLD_MS = 30 * 60_000

/** The background tasks a `background_tasks_changed` message says are live, leaving out Claude Code's own watchers. */
export function liveTasks(m: Record<string, unknown>): string[] {
  const tasks = Array.isArray(m.tasks) ? (m.tasks as { task_id?: unknown; ambient?: unknown }[]) : []
  return tasks.filter((t) => t && typeof t.task_id === "string" && t.ambient !== true).map((t) => t.task_id as string)
}

/** Claude ended a reply saying its build queue is empty, in any mode (owner, 3 Nov: tell me when it is). */
export const saysQueueEmpty = (text: string): boolean => QUEUE_EMPTY.test(text)

/** Why carrying on stopped. Stalled: two turns in a row did no work, so nothing seems left to do. */
/** Goal: the goal's check passed (B25). */
/** Fitness (D-045): Claude said it was done, but one of the project's fitness checks fails, so it is not. */
/**
 * Repeating (owner, 16 Dec: "codehouse needs a way to identify if the session just keeps repeating the same message and
 * stop the session"): three replies in a row said much the same. A turn that runs one check and reports the same
 * blocker counts as work, so "stalled" never caught it.
 */
export type CarryOnEnd = "done" | "goal" | "turns" | "spend" | "stopped" | "error" | "stalled" | "fitness" | "repeating"

/** The words of a reply, as a set: lower case, numbers and punctuation left out, so "round 12" and "round 13" match. */
export function wordsOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  )
}

/** How alike two replies are, 0 to 1: the words they share over the words either has. */
export function likeness(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1
  let shared = 0
  for (const w of a) if (b.has(w)) shared++
  return shared / (a.size + b.size - shared)
}

/** Replies at least this alike count as saying the same thing. */
export const SAME_REPLY = 0.75
/** A run stops after this many replies in a row that say the same thing. */
export const SAME_REPLIES_TO_STOP = 3
/** A light turn: Claude called at most this many times (one or two tool calls). Only light turns count as repeating. */
export const LIGHT_TURN_STEPS = 3

export interface CarryOnLimits {
  /** Automatic turns after one message of yours. None: no limit. */
  turns?: number
  /** Dollars spent after one message of yours. None: no limit. */
  usd?: number
}

/** Owner, 31 Oct: a session should not stop while its queue has work, so the limits are high, and yours to set. */
export const CARRY_ON_DEFAULTS = { turns: 200, usd: 500 } as const

/** The limits as Settings has them: a number each, or No limit, which an older version reads as its highest. */
export function carryOnLimits(c?: {
  turns?: number
  usd?: number
  noTurnLimit?: boolean
  noSpendLimit?: boolean
}): CarryOnLimits {
  return {
    ...(c?.noTurnLimit ? {} : { turns: c?.turns ?? CARRY_ON_DEFAULTS.turns }),
    ...(c?.noSpendLimit ? {} : { usd: c?.usd ?? CARRY_ON_DEFAULTS.usd }),
  }
}

export interface CarryOnStatus {
  turns: number
  maxTurns?: number
  spentUsd: number
  maxUsd?: number
  ended?: CarryOnEnd
}

export type CarryOnStep =
  | { go: true; turn: number; of?: number }
  | { go: false; why: CarryOnEnd; turns: number; spentUsd: number }

/** The count and spend of one run, from your message to the end of the queue. */
export class CarryOn {
  readonly #limits: () => CarryOnLimits
  #turns = 0
  #costAtStart = 0
  #spent = 0
  /** Turns in a row that did no work: no tool call, only words. */
  #idle = 0
  /** The words of the last few replies, to see when they keep saying the same thing. */
  #recent: Set<string>[] = []
  #ended: CarryOnEnd | undefined

  constructor(limits: () => CarryOnLimits) {
    this.#limits = limits
  }

  /** You sent a message: a new run starts, counting what is spent from here (the session's total so far). */
  started(costSoFar = 0): void {
    this.#turns = 0
    this.#costAtStart = costSoFar
    this.#spent = 0
    this.#idle = 0
    this.#recent = []
    this.#ended = undefined
  }

  /**
   * Review, 19 Dec (Host 7): brought back after Codehouse restarted, or Claude Code crashed, in the middle of a run: it
   * goes on counting from the turns and spend it had, so a restart never gives a run a fresh allowance.
   */
  resumed(was: { turns: number; spentUsd: number }, costSoFar = 0): void {
    this.started(costSoFar - was.spentUsd)
    this.#turns = was.turns
    this.#spent = was.spentUsd
  }

  /** You stopped the session: nothing carries on until you send a message. */
  stopped(): void {
    this.#ended ??= "stopped"
  }

  /**
   * After a turn: whether to send the carry-on prompt. `costUsd` is the session's total so far, as the result says;
   * `steps` is how many times Claude was called in the turn (1 means it only wrote, with no tool call). Once a run
   * has ended it says so only once, and stays ended until your next message.
   */
  next(r: {
    text: string
    isError: boolean
    costUsd?: number
    steps?: number
  }): CarryOnStep | undefined {
    if (this.#ended) return undefined
    if (typeof r.costUsd === "number") this.#spent = Math.max(0, r.costUsd - this.#costAtStart)
    const limits = this.#limits()
    const end = (why: CarryOnEnd): CarryOnStep => {
      this.#ended = why
      return { go: false, why, turns: this.#turns, spentUsd: this.#spent }
    }
    if (r.isError) return end("error")
    if (GOAL_MET.test(r.text)) return end("goal")
    if (QUEUE_EMPTY.test(r.text)) return end("done")
    this.#idle = r.steps !== undefined && r.steps <= 1 ? this.#idle + 1 : 0
    if (this.#idle >= 2) return end("stalled")
    // Three light turns in a row (a check or two each) whose replies say much the same: going round in circles. A turn
    // that did real work (more tool calls than that) starts the count again, so a run working through a list of
    // like items, reporting each the same way, is not stopped.
    if (r.steps !== undefined && r.steps > LIGHT_TURN_STEPS) this.#recent = []
    else {
      const words = wordsOf(r.text)
      const earlier = this.#recent.slice(-(SAME_REPLIES_TO_STOP - 1))
      this.#recent = [...earlier, words]
      if (words.size >= 5 && earlier.length === SAME_REPLIES_TO_STOP - 1 && earlier.every((w) => likeness(w, words) >= SAME_REPLY))
        return end("repeating")
    }
    if (limits.turns !== undefined && this.#turns >= limits.turns) return end("turns")
    if (limits.usd !== undefined && this.#spent >= limits.usd) return end("spend")
    this.#turns++
    return {
      go: true,
      turn: this.#turns,
      ...(limits.turns !== undefined ? { of: limits.turns } : {}),
    }
  }

  status(): CarryOnStatus {
    const l = this.#limits()
    return {
      turns: this.#turns,
      ...(l.turns !== undefined ? { maxTurns: l.turns } : {}),
      spentUsd: this.#spent,
      ...(l.usd !== undefined ? { maxUsd: l.usd } : {}),
      ...(this.#ended ? { ended: this.#ended } : {}),
    }
  }
}

/**
 * Answers for AskUserQuestion when Extreme approval is on: the option marked Recommended, or else the first, for
 * each question (every recommended one for a question that takes several). Undefined when a question has no options
 * to choose from, so it goes to you instead.
 */
export function recommendedAnswers(
  input: Record<string, unknown>,
): Record<string, string> | undefined {
  const qs = Array.isArray(input.questions) ? input.questions : []
  if (qs.length === 0) return undefined
  const out: Record<string, string> = {}
  for (const raw of qs) {
    const q = (raw ?? {}) as { question?: unknown; options?: unknown; multiSelect?: unknown }
    const labels = Array.isArray(q.options)
      ? q.options
          .map((o) => (o as { label?: unknown } | null)?.label)
          .filter((l): l is string => typeof l === "string" && l.trim() !== "")
      : []
    if (typeof q.question !== "string" || labels.length === 0) return undefined
    const rec = labels.filter((l) => /\(recommended\)/i.test(l))
    out[q.question] = (
      rec.length ? (q.multiSelect === true ? rec : rec.slice(0, 1)) : labels.slice(0, 1)
    ).join(", ")
  }
  return out
}
