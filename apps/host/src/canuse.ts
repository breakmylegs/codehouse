import type { CanUseTool, PermissionResult } from "@anthropic-ai/claude-agent-sdk"
import type { Policy } from "@gatehouse/policy"
import { canonicalize, type Touch, type Verdict } from "@gatehouse/shared"
import { auditChannelOf, type Broker, type Resolution } from "./broker.js"
import { touchesOf } from "./effects.js"
import type { CheckpointManager } from "./checkpoints.js"
import type { HostAudit } from "./hostaudit.js"

export interface CanUseDeps {
  sessionId: string
  cwd: string
  projectRoot?: string
  /** ADR 0088: what a linked-session tool call needs, for this session (links-service.ts gate). */
  linkGate?: (toolName: string, input: Record<string, unknown>) => Pick<Verdict, "outcome" | "ruleId" | "reason" | "risk"> | undefined
  project: string
  broker: Broker
  audit: HostAudit
  kill: () => boolean
  /** Only for the policy hash on a record; R-506 leaves no Codehouse rules to decide by. */
  policy?: () => Policy | undefined
  checkpoints?: CheckpointManager
  /** toolUseIDs that went through here, for the PostToolUse audit. */
  decided: Set<string>
  /** E-024: what depends on what an apply's plan deletes or replaces, for the card. */
  iacBlast?: (command: string) => import("@gatehouse/shared").Blast[] | undefined
  /** E-019: the monthly change an apply's plan makes, for the card. */
  iacCost?: (command: string) => import("@gatehouse/shared").CostDelta | undefined
  /** D-023: a plan was approved, with its words, so the session can set its lease from it. */
  onPlanApproved?: (plan: string) => void
  /** R-506: no one watches this session (a routine started it), so a permission question is refused, not asked. */
  unattended?: () => boolean
  /** R-506 programme policy: HQ runs this session (programme or hq), so a permission question is refused, not asked. */
  hqRun?: () => boolean
  /** E-017: a request is going to a person, for the storm brake (it only pauses, never answers). */
  onEscalation?: (tool: string, verdict: Verdict) => void
  /** The session's permission mode now: in Plan mode no file is changed until the plan is approved. */
  mode?: () => string
  log: (line: string) => void
  /**
   * R-506: no longer read. Kept optional so the many test set-ups that still pass an Approver stub, an engine or a
   * PowerShell worker type-check unchanged.
   */
  approver?: unknown
  engine?: unknown
  pwsh?: unknown
}

const allow = (input: Record<string, unknown>, toolUseID: string): PermissionResult => ({
  behavior: "allow",
  updatedInput: input,
  toolUseID,
})
const deny = (message: string, toolUseID: string): PermissionResult => ({
  behavior: "deny",
  message,
  toolUseID,
})

function label(toolName: string, input: Record<string, unknown>): string {
  const main =
    input.command ??
    input.file_path ??
    input.notebook_path ??
    input.path ??
    input.url ??
    input.query
  const text = typeof main === "string" ? main : toolName
  return `${toolName} ${text}`.slice(0, 80)
}

/** The longest plan you may approve after editing it. */
export const MAX_PLAN_EDIT = 100_000

function withoutPlan(o: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...o }
  delete rest.plan
  return rest
}

function sameInput(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  try {
    return canonicalize(a) === canonicalize(b)
  } catch {
    return false
  }
}

function humanVerdict(base: Verdict, r: Resolution): Verdict {
  const decidedBy: Verdict["decidedBy"] =
    r.channel === "desktop" || r.channel === "cnw"
      ? "human-desktop"
      : r.channel === "phone"
        ? "human-phone"
        : r.channel === "push"
          ? "human-push"
          : r.channel === "timeout"
            ? "timeout"
            : "rules"
  const outcome: Verdict["outcome"] = r.outcome === "allow" ? "allow" : "deny"
  const on = r.channel === "cnw" ? "Neighbourhood Watch" : r.channel
  const reason =
    r.outcome === "allow"
      ? `Approved on ${on}.`
      : r.outcome === "deny"
        ? `Denied on ${on}${r.message ? `: ${r.message}` : "."}`
        : r.outcome === "timeout"
          ? "Timed out waiting for approval."
          : `Cancelled: ${r.message ?? "the session was interrupted"}.`
  return {
    ...base,
    outcome,
    decidedBy,
    reason,
    ruleId: r.outcome === "cancelled" ? "cancelled" : base.ruleId,
  }
}

/**
 * The canUseTool handler: every call that Claude Code could not approve by itself arrives here.
 *
 *  - Kill switch engaged: deny.
 *  - AskUserQuestion goes to the broker as a question, ExitPlanMode as a plan.
 *  - A linked-session call is decided by its link; the Host's own Companion tools run.
 *  - Everything else goes to a person through the broker (R-506: Claude Code's settings left it open), or is refused
 *    in a session no one watches.
 *  - It never returns updatedPermissions.
 *  - Every decision is audited, and an allow that cannot be recorded is not given (invariant 13).
 */
export function createCanUseTool(deps: CanUseDeps): CanUseTool {
  return async (toolName, input, options) => {
    const toolUseID = options.toolUseID
    deps.decided.add(toolUseID)
    try {
      if (deps.kill()) {
        return deny(
          "The Codehouse kill switch is engaged. Everything is denied until the user re-arms it.",
          toolUseID,
        )
      }
      // N1/N2 (Everworld, R-348 and R-354, 29 Dec): a session no one is watching is never put in front of a person: a
      // question or a plan is refused at once, recorded, and Claude is told to go on with the recommended option or
      // stop. It never waits.
      if ((toolName === "AskUserQuestion" || toolName === "ExitPlanMode") && deps.unattended?.() === true) {
        const reason = `No one is watching this session (a routine started it), so ${toolName === "AskUserQuestion" ? "no question can be asked: choose the recommended option yourself, or stop and report what you need" : "no plan can be approved: go on without plan approval if your instructions allow, or stop and report"}.`
        await deps.audit
          .record({ session: deps.sessionId, event: "unattended_refused", channel: "host", tool: toolName, toolUseId: toolUseID, cwd: deps.cwd, project: deps.project, input, verdict: { outcome: "deny", ruleId: UNATTENDED_REFUSE_RULE, reason: `${reason} (it would have asked you)`, risk: 0, decidedBy: "rules", policyHash: "" }, latencyMs: 0 })
          .catch(() => false)
        return deny(`${reason} (rule ${UNATTENDED_REFUSE_RULE})`, toolUseID)
      }
      if (toolName === "AskUserQuestion") return await ask(deps, input, options, "question")
      if (toolName === "ExitPlanMode") return await ask(deps, input, options, "plan")
      // Plan mode sends edits here rather than refusing them; nothing is changed until the plan is approved.
      if (deps.mode?.() === "plan" && PLAN_EDIT_TOOLS.has(toolName)) {
        await deps.audit
          .record({
            session: deps.sessionId,
            event: "decision",
            channel: "host",
            tool: toolName,
            toolUseId: toolUseID,
            cwd: deps.cwd,
            project: deps.project,
            input,
            verdict: {
              outcome: "deny",
              ruleId: "plan-mode-no-edits",
              reason: "In Plan mode nothing is changed until the plan is approved.",
              risk: 0,
              decidedBy: "rules",
              policyHash: deps.policy?.()?.hash ?? "",
            },
            latencyMs: 0,
          })
          .catch(() => false)
        return deny(
          "This session is in Plan mode, so no file is changed. Finish the plan and ask for it to be approved first.",
          toolUseID,
        )
      }

      // R-506: Codehouse's own tools (the in-process Companion the Host gives every session) are part of Codehouse, not
      // something Claude Code's settings know of: they run, as the rules always let them. The one exception is kept with
      // linked-session messaging (ADR 0088): a linked-session call is decided by its link, so a request asks you unless
      // the link lets it through, a report goes, and a session reaches no session it is not linked to.
      const link = deps.linkGate?.(toolName, input)
      if (link) {
        // Invariant 13 still binds for linked messages: each link decision is recorded, as it was under the rules.
        if (link.outcome !== "escalate") {
          const written = await deps.audit
            .record({ session: deps.sessionId, event: "decision", channel: "host", tool: toolName, toolUseId: toolUseID, cwd: deps.cwd, project: deps.project, input, verdict: { ...PERSON_ASKS, ...link, decidedBy: "rules" }, latencyMs: 0 })
            .catch(() => false)
          if (!written && link.outcome === "allow") return deny("The decision could not be recorded in the audit log, so it was not applied.", toolUseID)
        }
        if (link.outcome === "allow") return allow(input, toolUseID)
        if (link.outcome === "deny") return deny(`${link.reason} (rule ${link.ruleId})`, toolUseID)
        if (deps.unattended?.() === true)
          return deny(`No one is watching this session, so this could not be put to a person: ${link.reason} (rule ${link.ruleId})`, toolUseID)
        return await escalate(deps, toolName, input, options, { ...PERSON_ASKS, ruleId: link.ruleId, reason: link.reason })
      }
      if (options.mcpServer?.source === "sdk" || toolName.startsWith(COMPANION_TOOL_PREFIX)) return allow(input, toolUseID)
      // R-506 (owner, 1 Jan 2027): Codehouse has no rules of its own. Claude Code's own settings (allow, ask, deny) and
      // its permission mode decided this call should ask, so it goes to a person as it is, with no rule and no risk. A
      // session no one watches has no one to ask, so it is refused at once, saying how to allow it.
      // R-506 programme policy (Everworld): a session HQ runs (the programme session and HQ's own) works only within its
      // folder's settings too; what they leave open is refused, not asked, as for a routine.
      const hqRun = deps.hqRun?.() === true
      if (deps.unattended?.() === true || hqRun) {
        const reason = hqRun
          ? `This session runs for Everworld HQ within its folder's settings, which do not allow ${toolName}, so it was refused rather than asked. To allow it, add an allow rule for it to the project's .claude/settings.json.`
          : `No one is watching this session (a routine started it), so ${toolName} could not be put to a person. To let sessions here run it without asking, add an allow rule for it to the project's .claude/settings.json.`
        await deps.audit
          .record({ session: deps.sessionId, event: "unattended_refused", channel: "host", tool: toolName, toolUseId: toolUseID, cwd: deps.cwd, project: deps.project, input, verdict: { ...PERSON_ASKS, outcome: "deny", reason }, latencyMs: 0 })
          .catch(() => false)
        return deny(reason, toolUseID)
      }
      return await escalate(deps, toolName, input, options, PERSON_ASKS)
    } catch (e) {
      deps.log(`canUseTool: ${(e as Error).message}`)
      return deny("Codehouse could not put this to you, so it was not run. Try again.", toolUseID)
    }
  }
}

/** R-506: the Host's own in-process Companion's tools, as Claude Code names them. */
export const COMPANION_TOOL_PREFIX = "mcp__companion__"

/** R-506: what a permission question carries now: Claude Code asks, with no rule of Codehouse's and no risk. */
export const PERSON_ASKS: Verdict = {
  outcome: "escalate",
  ruleId: "claude-code-asks",
  reason: "Claude Code's settings leave this to you.",
  risk: 0,
  decidedBy: "rules",
  policyHash: "",
}

type Options = Parameters<CanUseTool>[2]

/** The tools that change files, which Plan mode sends to canUseTool instead of refusing. */
export const PLAN_EDIT_TOOLS: ReadonlySet<string> = new Set([
  "Write",
  "Edit",
  "MultiEdit",
  "NotebookEdit",
])

/** Owner, 27 Dec (R-278): what would have asked, refused in a session no one is watching. */
export const UNATTENDED_REFUSE_RULE = "unattended-refuse"

/** E-024: the blast radius of an apply, for its card; nothing when it is not one or a failure stops the reading. */
function blastFor(deps: CanUseDeps, toolName: string, input: Record<string, unknown>): { blast?: import("@gatehouse/shared").Blast[]; cost?: import("@gatehouse/shared").CostDelta } {
  if ((toolName !== "Bash" && toolName !== "PowerShell") || typeof input.command !== "string") return {}
  const command = input.command
  const tryIt = <T>(f: (() => T) | undefined): T | undefined => {
    try {
      return f?.()
    } catch {
      return undefined
    }
  }
  const blast = tryIt(deps.iacBlast && (() => deps.iacBlast!(command)))
  const cost = tryIt(deps.iacCost && (() => deps.iacCost!(command)))
  return { ...(blast?.length ? { blast } : {}), ...(cost ? { cost } : {}) }
}

function touchesFor(deps: CanUseDeps, toolName: string, input: Record<string, unknown>): { touches?: Touch[] } {
  try {
    const touches = touchesOf(toolName, input, deps.cwd)
    return touches.length ? { touches } : {}
  } catch {
    return {}
  }
}

async function escalate(
  deps: CanUseDeps,
  toolName: string,
  input: Record<string, unknown>,
  options: Options,
  verdict: Verdict,
): Promise<PermissionResult> {
  const toolUseID = options.toolUseID
  // The checkpoint is taken while you are asked, not before: nothing runs while the session waits, and git can take
  // seconds (8.8 s on the owner's new laptop, 16 Dec), which held every request back from you and from its time
  // limit. An allowed call waits for it below, so its undo point is still made before it runs. It never throws.
  const checkpoint = Promise.resolve(deps.checkpoints?.beforeEscalation(deps.sessionId, deps.cwd, label(toolName, input))).catch(() => undefined)
  // E-017: counted for the storm brake; a fault there never changes the answer.
  try {
    deps.onEscalation?.(toolName, verdict)
  } catch {
    /* the brake is a courtesy; the request still goes to you */
  }
  const resolution = await deps.broker.request({
    kind: "permission",
    sessionId: deps.sessionId,
    toolUseId: toolUseID,
    toolName,
    input,
    cwd: deps.cwd,
    project: deps.project,
    verdict,
    ...touchesFor(deps, toolName, input),
    ...blastFor(deps, toolName, input),
    signal: options.signal,
    defaultToNo: options.defaultToNo === true,
  })

  let finalInput = input
  let result: PermissionResult
  const recorded: Verdict = humanVerdict(verdict, resolution)

  if (resolution.outcome === "allow") {
    // Its undo point first: the call runs only once the checkpoint is made.
    await checkpoint
    // R-506: with no rules there is nothing to check an edit against; what you allowed runs as you edited it.
    finalInput = resolution.updatedInput ?? input
    result = allow(finalInput, toolUseID)
  } else if (resolution.outcome === "deny") {
    result = deny(
      resolution.message ? `Denied by the user: ${resolution.message}` : "Denied by the user.",
      toolUseID,
    )
  } else if (resolution.outcome === "timeout") {
    result = deny("Timed out waiting for approval", toolUseID)
  } else {
    result = deny(`Cancelled: ${resolution.message ?? "the session was interrupted"}`, toolUseID)
  }

  const written = await deps.audit.record({
    session: deps.sessionId,
    event: "human_decision",
    channel: auditChannelOf(resolution.channel),
    tool: toolName,
    toolUseId: toolUseID,
    cwd: deps.cwd,
    project: deps.project,
    input: finalInput,
    verdict: recorded,
    latencyMs: resolution.waitedMs,
  })
  // An allow that cannot be recorded is not given (invariant 13).
  if (!written && result.behavior === "allow") {
    return deny(
      "The decision could not be recorded in the audit log, so it was not applied.",
      toolUseID,
    )
  }
  return result
}

async function ask(
  deps: CanUseDeps,
  input: Record<string, unknown>,
  options: Options,
  kind: "question" | "plan",
): Promise<PermissionResult> {
  const toolUseID = options.toolUseID
  const toolName = kind === "question" ? "AskUserQuestion" : "ExitPlanMode"
  // R-506: a question or a plan always goes to a person (or is refused, unattended, above).
  const verdict: Verdict = {
    outcome: "escalate",
    ruleId: kind === "question" ? "ask-user-question" : "exit-plan-mode",
    reason: kind === "question" ? "Claude is asking you a question." : "Claude wants to leave plan mode and start work.",
    risk: 0,
    decidedBy: "rules",
    policyHash: deps.policy?.()?.hash ?? "none",
  }
  const resolution = await deps.broker.request({
    kind,
    sessionId: deps.sessionId,
    toolUseId: toolUseID,
    toolName,
    input,
    cwd: deps.cwd,
    project: deps.project,
    verdict,
    signal: options.signal,
  })
  // The plan as you edited it before approving (the broker takes an edit only from the desktop, invariant 11). Only its
  // text may change (R-506: there are no rules to check the edited plan against).
  let planEdit: string | undefined
  let blocked: Verdict | undefined
  if (kind === "plan" && resolution.outcome === "allow" && resolution.updatedInput !== undefined) {
    const e = resolution.updatedInput
    if (typeof e.plan !== "string" || !e.plan.trim() || e.plan.length > MAX_PLAN_EDIT || !sameInput(withoutPlan(e), withoutPlan(input)))
      blocked = {
        ...verdict,
        outcome: "deny",
        ruleId: "plan-edit-invalid",
        reason: `Only the plan's text can be edited, up to ${MAX_PLAN_EDIT} characters.`,
      }
    else if (e.plan !== input.plan) planEdit = e.plan
  }
  const recorded = blocked ?? humanVerdict(verdict, resolution)
  const written = await deps.audit.record({
    session: deps.sessionId,
    event: kind === "question" ? "question_answered" : "plan_decision",
    channel: auditChannelOf(resolution.channel),
    tool: toolName,
    toolUseId: toolUseID,
    cwd: deps.cwd,
    project: deps.project,
    // D-038: a question's answers are kept with it (redacted like any record), so the decision can become an ADR.
    input: {
      ...input,
      ...(planEdit !== undefined ? { plan: planEdit, planBefore: input.plan, edited: true } : {}),
      ...(kind === "question" && resolution.answers ? { answers: resolution.answers } : {}),
    },
    verdict: recorded,
    latencyMs: resolution.waitedMs,
  })
  if (resolution.outcome === "allow") {
    if (!written)
      return deny(
        "The decision could not be recorded in the audit log, so it was not applied.",
        toolUseID,
      )
    if (kind === "question") {
      return allow({ ...input, answers: resolution.answers ?? {} }, toolUseID)
    }
    if (blocked) return deny(`Your edit of the plan was blocked: ${blocked.reason} (rule ${blocked.ruleId})`, toolUseID)
    if (planEdit !== undefined) {
      deps.onPlanApproved?.(planEdit)
      return allow({ ...input, plan: planEdit }, toolUseID)
    }
    if (typeof input.plan === "string") deps.onPlanApproved?.(input.plan)
    return allow(input, toolUseID)
  }
  if (resolution.outcome === "deny") {
    return deny(
      resolution.message ??
        (kind === "question" ? "The user did not answer." : "The plan was not approved."),
      toolUseID,
    )
  }
  return deny(
    resolution.outcome === "timeout"
      ? "Timed out waiting for approval"
      : `Cancelled: ${resolution.message ?? "interrupted"}`,
    toolUseID,
  )
}
