import { tutorOverlay } from "./tutor.js"
import { PORT_CLASH_RULE, portClashReason, serverPort } from "./session-procs.js"
import { BREAKER_EDIT_RULE, breakerEditReason } from "./adversary.js"
import { consumersOf, consumersWords } from "./contract-check.js"
import { LOCKED_TEST_RULE, lockedReason, type TestLocks } from "./test-locks.js"
import { LEASE_MODES, outsideLease, SCOPE_LEASE_RULE, type ScopeLease } from "./scope-lease.js"
import { API_RULE, apiBreak, apiReason, hasApiCompat } from "./api-surface.js"
import { ADR_RULE, adrContradictions, adrReason, readAdrs } from "./adr.js"
import { ARCH_RULE, archCheck, archReason } from "./architecture.js"
import { TEST_FILE, TEST_SCOPE_RULE, TESTS_FIRST_RULE, testScopeReason, testsFirstReason, type Survivor } from "./mutation.js"
import { VULN_RULE, vulnReason, type VulnCommitGuard } from "./vuln-snapshot.js"
import { SAST_RULE, sastReason, UNREAD_COMMIT, type SastCommitGuard, type SastFinding } from "./sast.js"
import { makesCommit } from "./commit-scan.js"
import { INSTRUCTIONS_RULE, instructionsReason, type InstructionPins } from "./instruction-pins.js"
import { dryRunPlan, estimateWords } from "./plan-dry-run.js"
import { INSTALL_SCRIPTS_RULE, INSTALLER_RULE, INTEGRITY_PREFIX, LICENCE_NOT_ALLOWED, LICENCE_UNKNOWN } from "@gatehouse/policy"
import { EGRESS_RULE, GRANTABLE_TOOLS, TAINT_RULE, withProvenance, type Provenance } from "./provenance.js"
import { recommendedAnswers } from "./carry-on.js"
import { HANDOFF_RULE } from "./about-session.js"
import { LINK_REQUEST_RULE, LINK_SUGGEST_RULE } from "./links-service.js"
import type { CanUseTool, PermissionResult } from "@anthropic-ai/claude-agent-sdk"
import {
  checkRemember,
  appendRemember,
  DEFAULT_GRANT_DAYS,
  type GrantLimits,
  evaluateFloorWithExceptions,
  SECRET_EXCEPTION_RULE,
  type Policy,
  type PolicyEngine,
  type PwshWorker,
} from "@gatehouse/policy"
import { canonicalize, type Effects, type Touch, type Verdict } from "@gatehouse/shared"
import { auditChannelOf, type Broker, type Resolution } from "./broker.js"
import { effectsOf, touchesOf, UNKNOWN_EFFECTS } from "./effects.js"
import { CROSS_LOCK_RULE } from "./locks.js"
import { roleOverlay } from "./roles.js"
import type { GrantUses } from "./grant-uses.js"
import type { RememberFor } from "@gatehouse/shared/ws-protocol"
import type { CheckpointManager } from "./checkpoints.js"
import type { ApproverClient } from "./approver-client.js"
import type { HostAudit } from "./hostaudit.js"

export interface CanUseDeps {
  /** ADR 0086: secret exceptions: claimed and hashed when you approve a use. */
  secretExceptions?: import("./secret-exceptions-service.js").SecretExceptionsService
  /** B32: what the session read from outside, to catch a command copied from it. */
  provenance?: Provenance
  /** Verdicts the PreToolUse hook already got from the Approver (Auto and Accept edits), used instead of asking again. */
  verdicts?: Map<string, Verdict>
  /** REV-021 R1: calls the floor hook could not finish checking, by toolUseID, with why: never allowed here. */
  uncheckedCalls?: Map<string, string>
  sessionId: string
  cwd: string
  projectRoot?: string
  /** /add-dir: the folders you added to this session, inside for its calls (the floor is the same in them). */
  extraRoots?: () => string[]
  /** ADR 0088: what a linked-session tool call needs, for this session (links-service.ts gate). */
  linkGate?: (toolName: string, input: Record<string, unknown>) => Pick<Verdict, "outcome" | "ruleId" | "reason" | "risk"> | undefined
  /** Owner, 8 Dec: the session's own Claude Code memory folders, inside for the file tools only. */
  memoryDirs?: () => string[]
  /** A chat or a coding session, for rules scoped to one (CH-03, ADR 0012). */
  sessionKind?: "code" | "chat"
  project: string
  approver: Pick<ApproverClient, "evaluate">
  broker: Broker
  audit: HostAudit
  kill: () => boolean
  policy: () => Policy | undefined
  /** Needed to re-check edited input (invariant 10) and to validate remember rules. */
  engine: PolicyEngine
  pwsh: PwshWorker | undefined
  checkpoints?: CheckpointManager
  /** rules.local.yaml, written only when the desktop asks to remember. */
  localRulesPath?: string
  /** toolUseIDs that went through here, for the PostToolUse audit. */
  decided: Set<string>
  /** Extreme approval mode, read at each call so it applies at once. */
  extreme?: () => boolean
  /** Owner, 13 Nov: whether you allowed every call of this tool in the session, on the desktop. */
  toolGranted?: (tool: string) => boolean
  /** D-018: Extreme approval approved an escalation (it spends the risk budget). */
  onAutoApproved?: (verdict: Verdict) => void
  /** D-015: a Remember was refused, and why, for the screen. */
  onRememberRefused?: (why: string) => void
  /** D-007: the locked tests, and the calls that touched them (so an approved change pins them again). */
  locks?: Pick<TestLocks, "touched">
  /** D-062: the Severe findings in what a commit would add. */
  sast?: Pick<SastCommitGuard, "severe">
  /** D-057: the dependency versions a commit would add that the vulnerability snapshot lists. */
  vulns?: Pick<VulnCommitGuard, "matches">
  /** D-005: the surviving mutant a task is writing a test for; while there is one, edits outside test files ask. */
  mutantTask?: () => Survivor | undefined
  /** D-036: whether the session is writing its tests first and they are not approved yet. */
  testsFirst?: () => boolean
  /** D-084: this session is a breaker; any edit it tries goes to a person. */
  breaker?: boolean
  /** E-029: who listens on a port now, for a command that would start a server on it. */
  portHolder?: (port: number) => Promise<string | undefined>
  /** E-018: what an infrastructure apply meets from the plan it applies (or that no plan was seen). */
  /** E-046: the session's role, an overlay that can only restrict. */
  role?: () => { role: import("./roles.js").Role; root: string } | undefined
  /** E-050: who else holds the file an edit writes or the port a command would serve on, and their name. */
  crossLock?: (toolName: string, input: Record<string, unknown>) => { reason: string } | undefined
  /** E-050: a call went ahead; the session takes what it touched. */
  onCallTaken?: (toolName: string, input: Record<string, unknown>) => void
  /** E-072: tutor mode: edits to files that are not tests are denied, and commands other than test runs ask. */
  tutor?: () => boolean
  /** E-061: what a promotion's gates make of a command, when it promotes to an environment. */
  promotion?: (command: string) => Promise<{ ruleId: string; risk: number; reason: string } | undefined>
  iacPlan?: (command: string) => { ruleId: string; risk: number; reason: string; resources: string[] } | undefined
  /** E-024: what depends on what an apply's plan deletes or replaces, for the card. */
  iacBlast?: (command: string) => import("@gatehouse/shared").Blast[] | undefined
  /** E-019: the monthly change an apply's plan makes, for the card. */
  iacCost?: (command: string) => import("@gatehouse/shared").CostDelta | undefined
  /** D-023: the paths and commands this session may use by itself in Auto and Accept edits. */
  lease?: () => ScopeLease | undefined
  /** D-023: a plan was approved, with its words, so the session can set its lease from it. */
  onPlanApproved?: (plan: string) => void
  lockedCalls?: Map<string, string[]>
  /** D-059: what the project tells Claude, and the calls that changed it (so an approved change pins it again). */
  instructions?: Pick<InstructionPins, "touched">
  instructionCalls?: Map<string, string[]>
  /** D-001: Extreme approval approved a weakening of the tests, which the session then says (pattern, reason). */
  onTestsWeakened?: (pattern: string, reason: string) => void
  /** E-032: whether this request falls under the two-person rule, which Max approval leaves to the two. */
  twoPerson?: (verdict: Verdict) => boolean
  /**
   * Owner, 27 Dec (R-278): whether no one is watching this session (a routine started it) and your rules refuse, in its
   * folder, what would ask. Then an ask becomes a recorded refusal, before Max approval or any grant could answer it.
   */
  refuseUnattended?: () => boolean
  /** R-506: no one watches this session (a routine started it), so a permission question is refused, not asked. */
  unattended?: () => boolean
  /** E-017: a request is going to a person, for the storm brake (it only pauses, never answers). */
  onEscalation?: (tool: string, verdict: Verdict) => void
  /** The session's permission mode now: in Plan mode no file is changed until the plan is approved. */
  mode?: () => string
  /** Tells the phone that a request was approved by Extreme approval mode. Never given the input. */
  notifyAutoApproved?: (toolName: string, project: string) => void
  /** Each tool call's verdict, for the line under it in the transcript. A person's answer comes as its audit record. */
  onDecision?: (toolUseId: string, verdict: Verdict) => void
  /** C-013: counts the uses of remembered rules with a limit. Absent: no limits are counted (tests). */
  grants?: GrantUses
  /** G20: works out what a call would delete or throw away. Absent: effects.ts, in the session's folder. */
  effects?: (toolName: string, input: Record<string, unknown>) => Promise<Effects | undefined>
  log: (line: string) => void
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
 *  - Everything else is judged by the Approver. Allow echoes the input back, deny tells Claude the rule and
 *    reason so it can adapt, and an escalation goes to a person through the broker.
 *  - A person's allow with edited input is checked again, floor first and then the full policy, and a deny
 *    blocks it (invariant 10).
 *  - It never returns updatedPermissions (invariant 5): "remember" writes a Gatehouse rule instead.
 *  - Every decision is audited, and an allow that cannot be recorded is not given (invariants 1 and 13).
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
      // N1/N2 (Everworld, R-348 and R-354, 29 Dec): a session no one is watching, in a folder whose rules refuse what
      // would ask, is never put in front of a person: a question or a plan is refused at once, recorded, and Claude is
      // told to go on with the recommended option or stop. It never waits.
      if ((toolName === "AskUserQuestion" || toolName === "ExitPlanMode") && (deps.refuseUnattended?.() === true || deps.unattended?.() === true)) {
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
              policyHash: deps.policy()?.hash ?? "",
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
      if (deps.unattended?.() === true) {
        const reason = `No one is watching this session (a routine started it), so ${toolName} could not be put to a person. To let sessions here run it without asking, add an allow rule for it to the project's .claude/settings.json.`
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

/** R-506: Max approval answers nothing by itself. S2 deletes what this switches off. */
const MAX_APPROVAL_REMOVED: boolean = true

/** R-506: what a permission question carries now: Claude Code asks, with no rule of Codehouse's and no risk. */
export const PERSON_ASKS: Verdict = {
  outcome: "escalate",
  ruleId: "claude-code-asks",
  reason: "Claude Code's settings leave this to you.",
  risk: 0,
  decidedBy: "rules",
  policyHash: "",
}

/** The rule path before R-506, kept until S2 deletes it. Never called. */
export function createRuleCanUseTool(deps: CanUseDeps): CanUseTool {
  return async (toolName, input, options) => {
    const toolUseID = options.toolUseID
    try {
      const early = deps.verdicts?.get(toolUseID)
      deps.verdicts?.delete(toolUseID)
      const judged =
        early ??
        (await deps.approver.evaluate(
          { toolName, input },
          {
            cwd: deps.cwd,
            sessionId: deps.sessionId,
            toolUseId: toolUseID,
            ...(deps.projectRoot !== undefined ? { projectRoot: deps.projectRoot } : {}),
            ...(deps.extraRoots?.().length ? { extraRoots: deps.extraRoots() } : {}), ...(deps.memoryDirs?.().length ? { memoryDirs: deps.memoryDirs() } : {}),
            ...(deps.sessionKind ? { sessionKind: deps.sessionKind } : {}),
            ...(options.mcpServer?.source !== undefined
              ? { mcpSource: options.mcpServer.source }
              : {}),
          },
        ))
      // REV-021 R1 (QA-006, 31 Dec): the floor hook could not finish its checks for this call (its deadline, or a commit
      // or push secret scan that could not complete or be read). The rules alone may allow it, but nothing here repeats
      // the scan, so it is never allowed: a session no one watches, or one on Max approval, has it refused (it may try
      // again, N36); any other asks you. A deny from the rules stays a deny.
      const unchecked = deps.uncheckedCalls?.get(toolUseID)
      deps.uncheckedCalls?.delete(toolUseID)
      if (unchecked && judged.outcome !== "deny") {
        const reason = `Codehouse could not finish checking this call (${unchecked}), so it was not run without a check.`
        if (deps.refuseUnattended?.() === true || deps.extreme?.() === true) {
          await deps.audit
            .record({ session: deps.sessionId, event: "unchecked_call_refused", channel: "host", tool: toolName, toolUseId: toolUseID, cwd: deps.cwd, project: deps.project, input, verdict: { ...judged, outcome: "deny", ruleId: UNCHECKED_RULE, reason }, latencyMs: 0 })
            .catch(() => false)
          return deny(`${reason} Try it again in a moment. (rule ${UNCHECKED_RULE})`, toolUseID)
        }
        return await escalate(deps, toolName, input, options, { ...judged, outcome: "escalate", ruleId: UNCHECKED_RULE, reason, risk: Math.max(judged.risk, 50) })
      }
      // B32: the hook already applied it to an early verdict; applying it again changes nothing.
      let verdict = withProvenance(judged, toolName, input, deps.provenance, deps.cwd)
      // O34's forced ask is gone (owner, 29 Dec): a chat's prompt for its own code session is decided by its rule,
      // session-handoff, which allows it from the Host's own Companion in a chat.
      // N13 (Everworld, 30 Dec): a shell line that sets where git connects (GIT_SSH_COMMAND, GIT_CONFIG_*, GIT_DIR and the
      // like, or core.sshCommand) asks, whatever the rules allowed. A PowerShell `$env:` assignment is not a command the
      // rules can match, so `$env:GIT_CONFIG_GLOBAL=...; git push github ew/x` was judged as the push alone.
      if ((toolName === "Bash" || toolName === "PowerShell") && verdict.outcome !== "deny" && GIT_REDIRECT_ENV.test(String(input.command ?? "")))
        verdict = { ...verdict, outcome: "escalate", ruleId: "git-redirect", reason: "This line changes where git connects or which settings it reads, so the address behind a remote's name could change. It needs your approval.", risk: Math.max(verdict.risk, 85), decidedBy: "rules" }
      // ADR 0088: a linked-session call is decided by its link, after the rules (unless they denied it): a request asks
      // you unless the link lets it through, a report goes, a suggestion asks, a link a session makes needs your consent,
      // and a session reaches no session it is not linked to.
      if (deps.linkGate && verdict.outcome !== "deny") {
        const g = deps.linkGate(toolName, input)
        if (g) verdict = { ...verdict, ...g, decidedBy: "rules" }
      }
      // D-007: a call that would change a locked test goes to a person, whatever the rules said, unless they denied it.
      // Locks that cannot be read count as touched (fail closed). Recorded before anything is decided.
      if (deps.locks && verdict.outcome !== "deny") {
        const files = await deps.locks
          .touched(deps.cwd, toolName, input)
          .catch(() => ["(the locks could not be read)"])
        if (files.length) {
          verdict = {
            ...verdict,
            outcome: "escalate",
            ruleId: LOCKED_TEST_RULE,
            reason: lockedReason(files),
            risk: Math.max(verdict.risk, 90),
            decidedBy: "rules",
          }
          const written = await deps.audit.record({
            session: deps.sessionId,
            event: "locked_test_escalated",
            channel: "host",
            tool: toolName,
            toolUseId: toolUseID,
            cwd: deps.cwd,
            project: deps.project,
            input: { files },
            verdict,
            latencyMs: 0,
          })
          if (!written)
            return deny("The decision could not be recorded in the audit log, so it was not applied.", toolUseID)
          deps.lockedCalls?.set(toolUseID, files)
        }
      }
      // D-062: a commit that adds code the local analysis rates Severe goes to a person, whatever the rules said, unless
      // they denied it. A commit that cannot be read is treated as one (fail closed).
      if (deps.sast && verdict.outcome !== "deny" && makesCommit(toolName, input)) {
        const severe: SastFinding[] = await deps.sast
          .severe(deps.cwd, String(input.command))
          .catch(() => [UNREAD_COMMIT])
        if (severe.length)
          verdict = {
            ...verdict,
            outcome: "escalate",
            ruleId: SAST_RULE,
            reason: sastReason(severe),
            risk: Math.max(verdict.risk, 85),
            decidedBy: "rules",
          }
      }
      // D-005: a task writing a test for a surviving mutant changes only test files; any other edit goes to a person.
      const task = deps.mutantTask?.()
      if (task && verdict.outcome !== "deny" && ["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(toolName)) {
        const file = String(input.file_path ?? input.notebook_path ?? "")
        if (!TEST_FILE.test(file))
          verdict = { ...verdict, outcome: "escalate", ruleId: TEST_SCOPE_RULE, reason: testScopeReason(file, task), risk: Math.max(verdict.risk, 60), decidedBy: "rules" }
      }
      // D-041: an edit that adds an import the project's architecture rules forbid goes to a person, with the rule named.
      if (verdict.outcome !== "deny" && ["Edit", "Write", "MultiEdit"].includes(toolName)) {
        const broken = await archCheck(deps.projectRoot ?? deps.cwd, toolName, input).catch(() => [])
        if (broken.length)
          verdict = { ...verdict, outcome: "escalate", ruleId: ARCH_RULE, reason: archReason(broken), risk: Math.max(verdict.risk, 65), decidedBy: "rules" }
      }
      // D-044: an edit that adds what one of the project's accepted ADRs rules out goes to a person, with the ADR named.
      if (verdict.outcome !== "deny" && ["Edit", "Write", "MultiEdit"].includes(toolName)) {
        const root = deps.projectRoot ?? deps.cwd
        const against = (() => {
          try {
            return adrContradictions(root, readAdrs(root), toolName, input)
          } catch {
            return []
          }
        })()
        if (against.length)
          verdict = { ...verdict, outcome: "escalate", ruleId: ADR_RULE, reason: adrReason(against), risk: Math.max(verdict.risk, 65), decidedBy: "rules" }
      }
      // D-046: an edit that removes an export from a library's public module goes to a person, with what it removes.
      if (verdict.outcome !== "deny" && ["Edit", "Write", "MultiEdit"].includes(toolName)) {
        const root = deps.projectRoot ?? deps.cwd
        const b = await apiBreak(root, toolName, input).catch(() => undefined)
        // D-052: and names the other repositories here that use what it removes.
        if (b) verdict = { ...verdict, outcome: "escalate", ruleId: API_RULE, reason: apiReason(b, hasApiCompat(root)) + consumersWords(consumersOf(root, b.removed.map((r) => r.name))), risk: Math.max(verdict.risk, 60), decidedBy: "rules" }
      }
      // D-036: in tests-first mode, before the tests are approved, an edit to anything but a test file goes to a person.
      if (deps.testsFirst?.() && verdict.outcome !== "deny" && ["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(toolName)) {
        const file = String(input.file_path ?? input.notebook_path ?? "")
        if (!TEST_FILE.test(file))
          verdict = { ...verdict, outcome: "escalate", ruleId: TESTS_FIRST_RULE, reason: testsFirstReason(file), risk: Math.max(verdict.risk, 60), decidedBy: "rules" }
      }
      // E-029: a command that would start a server on a port something already listens on goes to a person first.
      if (deps.portHolder && verdict.outcome === "allow" && (toolName === "Bash" || toolName === "PowerShell") && typeof input.command === "string") {
        const port = serverPort(input.command)
        const holder = port === undefined ? undefined : await deps.portHolder(port).catch(() => undefined)
        if (port !== undefined && holder) verdict = { ...verdict, outcome: "escalate", ruleId: PORT_CLASH_RULE, reason: portClashReason(port, holder), risk: Math.max(verdict.risk, 30), decidedBy: "rules" }
      }
      // E-046: the role's overlay: a tool it may not use is denied, an edit outside its paths waits; never an allow.
      const role = deps.role?.()
      if (role && verdict.outcome !== "deny") {
        const o = roleOverlay(role.role, toolName, input, role.root, deps.cwd)
        if (o?.outcome === "deny") verdict = { ...verdict, outcome: "deny", ruleId: o.ruleId, reason: o.reason, risk: Math.max(verdict.risk, 60), decidedBy: "rules" }
        else if (o && (verdict.outcome === "allow" || verdict.risk < 50)) verdict = { ...verdict, outcome: "escalate", ruleId: o.ruleId, reason: o.reason, risk: Math.max(verdict.risk, 50), decidedBy: "rules" }
      }
      // E-072: tutor mode only restricts: a deny stays a deny, an edit to a source file is denied, other commands ask.
      if (deps.tutor?.() && verdict.outcome !== "deny") {
        const o = tutorOverlay(toolName, input, deps.projectRoot ?? deps.cwd)
        if (o?.outcome === "deny") verdict = { ...verdict, outcome: "deny", ruleId: o.ruleId, reason: o.reason, risk: Math.max(verdict.risk, 60), decidedBy: "rules" }
        else if (o && (verdict.outcome === "allow" || verdict.risk < 50)) verdict = { ...verdict, outcome: "escalate", ruleId: o.ruleId, reason: o.reason, risk: Math.max(verdict.risk, 50), decidedBy: "rules" }
      }
      // E-050: another session's file or port goes to a person, naming that session; never loosened here.
      if (deps.crossLock && verdict.outcome !== "deny") {
        const held = deps.crossLock(toolName, input)
        if (held) verdict = { ...verdict, outcome: "escalate", ruleId: CROSS_LOCK_RULE, reason: held.reason, risk: Math.max(verdict.risk, 50), decidedBy: "rules" }
      }
      // E-018: an apply inherits the strictest finding of its plan, naming each resource; never loosened here.
      if (deps.iacPlan && verdict.outcome !== "deny" && (toolName === "Bash" || toolName === "PowerShell") && typeof input.command === "string") {
        const f = deps.iacPlan(input.command)
        if (f && (verdict.outcome === "allow" || f.risk >= verdict.risk)) verdict = { ...verdict, outcome: "escalate", ruleId: f.ruleId, reason: f.reason, risk: Math.max(verdict.risk, f.risk), decidedBy: "rules" }
      }
      // E-061: a promotion goes to a person unless its environment's gates pass, and to production always; never loosened here.
      if (deps.promotion && verdict.outcome !== "deny" && (toolName === "Bash" || toolName === "PowerShell") && typeof input.command === "string") {
        const p = await deps.promotion(input.command).catch((e: Error) => ({ ruleId: "promotion-gate", risk: 90, reason: `A promotion's gate could not be checked: ${e.message}.` }))
        if (p && (verdict.outcome === "allow" || p.risk >= verdict.risk)) verdict = { ...verdict, outcome: "escalate", ruleId: p.ruleId, reason: p.reason, risk: Math.max(verdict.risk, p.risk), decidedBy: "rules" }
      }
      // D-084: a breaker tries to break a change, not to change it: any edit goes to a person, whatever the rules said.
      if (deps.breaker && verdict.outcome !== "deny" && ["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(toolName))
        verdict = { ...verdict, outcome: "escalate", ruleId: BREAKER_EDIT_RULE, reason: breakerEditReason(String(input.file_path ?? input.notebook_path ?? "")), risk: Math.max(verdict.risk, 70), decidedBy: "rules" }
      // D-023: in Auto and Accept edits, a write or a command outside the scope lease goes to a person, whatever the rules.
      const lease = LEASE_MODES.has(deps.mode?.() ?? "") ? deps.lease?.() : undefined
      if (lease && verdict.outcome !== "deny") {
        const why = outsideLease(lease, deps.projectRoot ?? deps.cwd, deps.cwd, toolName, input)
        if (why) verdict = { ...verdict, outcome: "escalate", ruleId: SCOPE_LEASE_RULE, reason: why, risk: Math.max(verdict.risk, 60), decidedBy: "rules" }
      }
      // D-057: a commit that adds a dependency version the snapshot lists goes to a person, with the advisories. A
      // lockfile that cannot be read while a snapshot is in use counts as one (fail closed).
      if (deps.vulns && verdict.outcome !== "deny" && verdict.ruleId !== SAST_RULE && makesCommit(toolName, input)) {
        const found = await deps.vulns
          .matches(deps.cwd, String(input.command))
          .catch(() => [{ name: "(a lockfile could not be read)", version: "", ecosystem: "", ids: ["not checked"], lockfile: "" }])
        if (found.length)
          verdict = {
            ...verdict,
            outcome: "escalate",
            ruleId: VULN_RULE,
            reason: vulnReason(found),
            risk: Math.max(verdict.risk, 85),
            decidedBy: "rules",
          }
      }
      // D-059: an agent's change to what the project tells Claude goes to a person the same way, with the change shown.
      if (deps.instructions && verdict.outcome !== "deny" && verdict.ruleId !== LOCKED_TEST_RULE) {
        let files: string[]
        try {
          files = deps.instructions.touched(deps.cwd, toolName, input)
        } catch {
          files = ["(the instruction files could not be read)"]
        }
        if (files.length) {
          verdict = {
            ...verdict,
            outcome: "escalate",
            ruleId: INSTRUCTIONS_RULE,
            reason: instructionsReason(files),
            risk: Math.max(verdict.risk, 80),
            decidedBy: "rules",
          }
          const written = await deps.audit.record({
            session: deps.sessionId,
            event: "instructions_edit_escalated",
            channel: "host",
            tool: toolName,
            toolUseId: toolUseID,
            cwd: deps.cwd,
            project: deps.project,
            input: { files },
            verdict,
            latencyMs: 0,
          })
          if (!written)
            return deny("The decision could not be recorded in the audit log, so it was not applied.", toolUseID)
          deps.instructionCalls?.set(toolUseID, files)
        }
      }
      // REV-035 M1 (QA-006, 31 Dec): an overlay above (git-redirect, a link, a lock and the like) relabels a verdict, so
      // a failure escalation (the evaluator, audit or policy unavailable) could reach Max approval under a rule it answers.
      // What could not be decided is decided on its original verdict; only a deny from an overlay goes further.
      if (FAILURE_ESCALATIONS.has(judged.ruleId) && verdict.outcome !== "deny")
        verdict = { ...judged, risk: Math.max(verdict.risk, judged.risk) }
      if (!early) deps.onDecision?.(toolUseID, verdict)
      if (verdict.outcome === "allow") {
        // C-013: a remembered rule that has used its allowed number of calls asks instead.
        if (deps.grants?.spent(verdict, toolUseID))
          return await escalate(deps, toolName, input, options, {
            ...verdict,
            outcome: "escalate",
            reason: deps.grants.reason(verdict.ruleId),
          })
        // G20: the judge never allows by itself what cannot be undone; your own rules still do.
        if (verdict.decidedBy === "judge") {
          const effects = await effectsFor(deps, toolName, input)
          if (effects && !effects.reversible)
            return await escalate(
              deps,
              toolName,
              input,
              options,
              { ...verdict, outcome: "escalate", reason: `${verdict.reason} ${CANNOT_UNDO_ASKS}` },
              effects,
            )
        }
        return allow(input, toolUseID)
      }
      if (verdict.outcome === "deny") {
        // The Approver records its own verdict; a deny an overlay made here (a role, tutor mode, a lock and the like)
        // is recorded too, so every decision is in the audit log (invariant 13). It is a deny either way.
        if (verdict.ruleId !== judged.ruleId)
          await deps.audit.record({
            session: deps.sessionId,
            event: "overlay_deny",
            channel: "host",
            tool: toolName,
            toolUseId: toolUseID,
            cwd: deps.cwd,
            project: deps.project,
            input,
            verdict,
            latencyMs: 0,
          })
        return deny(`${verdict.reason} (rule ${verdict.ruleId})`, toolUseID)
      }
      const effects = await effectsFor(deps, toolName, input)
      // D-001: a change that weakens the tests is recorded, with its pattern, before anything is decided.
      const weakens = verdict.ruleId.startsWith(INTEGRITY_PREFIX)
      if (weakens) {
        const written = await deps.audit.record({
          session: deps.sessionId,
          event: "test_integrity_escalated",
          channel: "host",
          tool: toolName,
          toolUseId: toolUseID,
          cwd: deps.cwd,
          project: deps.project,
          input: { pattern: verdict.ruleId.slice(INTEGRITY_PREFIX.length), reason: verdict.reason },
          verdict,
          latencyMs: 0,
        })
        if (!written)
          return deny("The decision could not be recorded in the audit log, so it was not applied.", toolUseID)
      }
      // D-055: a dependency whose licence is not allowed, or cannot be read, is recorded before anything is decided.
      if (verdict.ruleId === LICENCE_NOT_ALLOWED || verdict.ruleId === LICENCE_UNKNOWN) {
        const written = await deps.audit.record({
          session: deps.sessionId,
          event: "licence_escalated",
          channel: "host",
          tool: toolName,
          toolUseId: toolUseID,
          cwd: deps.cwd,
          project: deps.project,
          input: { reason: verdict.reason },
          verdict,
          latencyMs: 0,
        })
        if (!written)
          return deny("The decision could not be recorded in the audit log, so it was not applied.", toolUseID)
      }
      // Owner, 27 Dec (R-278): no one is watching this session and your rules refuse what would ask in its folder. A
      // refusal only tightens, so it holds even when the record cannot be written.
      if (deps.refuseUnattended?.() === true) {
        const refused: Verdict = {
          ...verdict,
          outcome: "deny",
          ruleId: UNATTENDED_REFUSE_RULE,
          reason: `No one is watching this session (a routine started it), and your rules refuse what would ask in this folder. It would have asked: ${verdict.reason}`,
          decidedBy: "rules",
        }
        await deps.audit
          .record({ session: deps.sessionId, event: "unattended_refused", channel: "host", tool: toolName, toolUseId: toolUseID, cwd: deps.cwd, project: deps.project, input, verdict: { ...refused, reason: `${refused.reason} (it asked under ${verdict.ruleId})` }, latencyMs: 0 })
          .catch(() => false)
        return deny(`${refused.reason} (rule ${UNATTENDED_REFUSE_RULE}, from ${verdict.ruleId})`, toolUseID)
      }
      // Owner, 13 Nov: a tool you allowed for the whole session on the desktop (WebFetch, WebSearch) is allowed without
      // asking each time, except what Extreme approval may never approve either (a fetch after a prompt-injection flag).
      if (GRANTABLE_TOOLS.has(toolName) && deps.toolGranted?.(toolName) === true && !NEVER_AUTO_APPROVED.has(verdict.ruleId))
        return await grantApprove(deps, toolName, input, toolUseID, verdict)
      if (deps.extreme?.() === true) {
        // N36 (Everworld R-443, owner FI-129: "an issue for something that should have full control"): on Max approval,
        // a call neither the Approver nor the Host's own copy of the rules could check is refused back to the session,
        // which may try it again, rather than put to you. Unchecked is never allowed; it is no longer a question either.
        // A refusal only tightens, so it holds even when its record cannot be written.
        if (verdict.ruleId === "evaluator-unavailable") {
          const reason = "Codehouse could not check this call just now (its rules could not be evaluated in time), so it was not run. Try it again in a moment."
          await deps.audit
            .record({ session: deps.sessionId, event: "evaluator_unavailable_refused", channel: "host", tool: toolName, toolUseId: toolUseID, cwd: deps.cwd, project: deps.project, input, verdict: { ...verdict, outcome: "deny", reason }, latencyMs: 0 })
            .catch(() => false)
          return deny(`${reason} (rule evaluator-unavailable)`, toolUseID)
        }
        // O45 (owner, 20 Nov): one kind, Max approval: it answers every request a rule makes, whatever its risk; a
        // failure (invariant 1) and a chat's hand-off (O34) still wait for you, and a floor deny stays a deny.
        // E-032: a project under the two-person rule leaves its Severe requests to the desktop and the phone.
        if (extremeAnswers(verdict) && deps.twoPerson?.(verdict) !== true) {
          const approved = await extremeApprove(deps, toolName, input, toolUseID, verdict)
          // D-001, the default: approved and flagged, so the session says its tests were weakened.
          if (weakens && approved.behavior === "allow")
            deps.onTestsWeakened?.(verdict.ruleId.slice(INTEGRITY_PREFIX.length), verdict.reason)
          return approved
        }
        // Say why on the card: you chose Extreme approval and would otherwise expect no question.
        return await escalate(
          deps,
          toolName,
          input,
          options,
          {
            ...verdict,
            reason:
              verdict.ruleId === HANDOFF_RULE
                ? `${verdict.reason} ${HANDOFF_ASKS}`
                : verdict.ruleId === SECRET_EXCEPTION_RULE
                  ? `${verdict.reason} Max approval never answers a secret exception (owner, 6 Dec).`
                  : verdict.ruleId === LINK_REQUEST_RULE || verdict.ruleId === LINK_SUGGEST_RULE
                    ? `${verdict.reason} Max approval never answers a linked session's request or a link suggestion (owner, 9 Dec).`
                  : `${verdict.reason} ${EXTREME_CANNOT_APPROVE}`,
          },
          effects,
        )
      }
      return await escalate(deps, toolName, input, options, verdict, effects)
    } catch (e) {
      // Invariant 1: a failure in here is a denial, never an allow.
      deps.log(`canUseTool failed (${(e as Error).name}), the call was denied`)
      return deny("Codehouse could not decide this call safely, so it was denied.", toolUseID)
    }
  }
}

type Options = Parameters<CanUseTool>[2]

/** The tools that change files, which Plan mode sends to canUseTool instead of refusing. */
export const PLAN_EDIT_TOOLS: ReadonlySet<string> = new Set([
  "Write",
  "Edit",
  "MultiEdit",
  "NotebookEdit",
])

/**
 * Escalations that come from something going wrong, not from a rule. Extreme approval mode never turns these into
 * an allow, because a failure must always end in a person or a denial (invariant 1).
 */
export const NEVER_AUTO_APPROVED: ReadonlySet<string> = new Set([
  // B32: a command copied from a web page is always a person's decision.
  TAINT_RULE,
  // D-016: so is one that sends on a value from an untrusted source.
  EGRESS_RULE,
  // D-007: a locked test changes only with a person.
  LOCKED_TEST_RULE,
  // D-096: installing software on Windows runs a publisher's installer with your rights.
  INSTALLER_RULE,
  // D-059: what a project tells Claude changes only with a person.
  INSTRUCTIONS_RULE,
  // D-064: install scripts run with your rights; Run without scripts is a person's choice too.
  INSTALL_SCRIPTS_RULE,
  // D-055: whether a project may use a licence is a person's decision.
  LICENCE_NOT_ALLOWED,
  // D-062: a commit of code rated Severe is looked at by a person.
  SAST_RULE,
  // D-057: so is one that adds a dependency version with a known advisory.
  VULN_RULE,
  // D-005: an edit outside test files while a task writes a test for a surviving mutant.
  TEST_SCOPE_RULE,
  // D-036: an implementation edit before the tests are approved.
  TESTS_FIRST_RULE,
  // D-041: the project's own architecture rules are the owner's to waive.
  ARCH_RULE,
  // D-044: and so are its architecture decisions.
  ADR_RULE,
  // D-046: a library's public API is the owner's to break.
  API_RULE,
  // O34: a chat's prompt for a code session goes there only with you.
  HANDOFF_RULE,
  // ADR 0086: a use of a secrets file under a secret exception, each time.
  SECRET_EXCEPTION_RULE,
  "evaluator-unavailable",
  "audit-failure",
  "policy-unavailable",
  "engine-error",
  "malformed-input",
  "pwsh-unavailable",
  "parse-error",
  "kill-switch",
])

/** Escalations that come from something going wrong (invariant 1: a failure ends in a person or a denial, never an allow). */
export const FAILURE_ESCALATIONS: ReadonlySet<string> = new Set([
  "evaluator-unavailable",
  "audit-failure",
  "policy-unavailable",
  "engine-error",
  "malformed-input",
  "pwsh-unavailable",
  "parse-error",
  "kill-switch",
])

/**
 * O45 (owner, 20 Nov: one option, "Max approval", that behaves exactly as Extreme max approval did): all that Max
 * approval still waits for. A failure (invariant 1: an error is never an allow) and a chat's prompt for a code session
 * (O34: the owner asked for his own approval every single time). Everything else a rule holds, whatever its risk, a
 * locked or strict test too, is approved and audited. A floor deny is a deny in every mode. Everything in
 * NEVER_AUTO_APPROVED still asks in Manual and is never answered by a grant or the judge.
 */
// ADR 0088: a request to a linked session and a link suggestion are yours to answer each time; Max approval never does.
/** Owner, 27 Dec (R-278): what would have asked, refused in a session no one is watching. */
export const UNATTENDED_REFUSE_RULE = "unattended-refuse"
/** REV-021 R1: a call the floor hook could not finish checking. */
export const UNCHECKED_RULE = "unchecked-call"
/** N13: environment and settings that change where git connects, anywhere in a shell line. */
export const GIT_REDIRECT_ENV = /\bGIT_(SSH_COMMAND|SSH|CONFIG\w*|DIR|PROXY_COMMAND|ASKPASS|EXEC_PATH)\b|core\.sshCommand|core\.gitProxy/i

export const EXTREME_ASKS: ReadonlySet<string> = new Set([...FAILURE_ESCALATIONS, HANDOFF_RULE, SECRET_EXCEPTION_RULE, LINK_REQUEST_RULE, LINK_SUGGEST_RULE])

/** The name Extreme max approval's list had; the same list (O45). */
export const MAX_ASKS = EXTREME_ASKS

/** Whether Max approval answers this escalation by itself. */
export function extremeAnswers(v: { ruleId: string }): boolean {
  return !EXTREME_ASKS.has(v.ruleId)
}

/** O34: added to the reason when Extreme approval meets a chat's offer of a prompt to its code session. */
export const HANDOFF_ASKS =
  "You asked to approve each of these yourself, so Max approval does not answer it."

/** Added to the reason when Extreme approval meets one of NEVER_AUTO_APPROVED. */
export const EXTREME_CANNOT_APPROVE =
  "Max approval only approves requests Codehouse could check, so this one waits for you."

/** G20: added to the reason when Extreme approval or the judge meets a call that cannot be undone. */
export const CANNOT_UNDO_ASKS =
  "It cannot be undone, so it is never approved without you, even in Max approval."

/**
 * G20: what the call would delete or throw away. A failure working it out counts as cannot be undone for a shell
 * command (fail closed), and as nothing for any other tool, which deletes nothing this way.
 */
async function effectsFor(
  deps: CanUseDeps,
  toolName: string,
  input: Record<string, unknown>,
): Promise<Effects | undefined> {
  try {
    return await (deps.effects ?? ((t, i) => effectsOf(t, i, deps.cwd)))(toolName, input)
  } catch {
    return toolName === "Bash" || toolName === "PowerShell" ? UNKNOWN_EFFECTS : undefined
  }
}

/** D-014: the paths the call would move or overwrite, read from its words (nothing is run), for the card. */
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

/**
 * Extreme approval mode: an escalation is approved without asking. It is audited first (an allow that cannot be
 * recorded is not given), then the phone is told. The floor already ran before this and every deny verdict
 * returned earlier, so this only ever turns "ask" into "allow".
 */
async function extremeApprove(
  deps: CanUseDeps,
  toolName: string,
  input: Record<string, unknown>,
  toolUseID: string,
  verdict: Verdict,
): Promise<PermissionResult> {
  const recorded: Verdict = {
    ...verdict,
    outcome: "allow",
    decidedBy: "extreme-mode",
    reason: "Approved without asking because Max approval mode is on.",
  }
  const written = await deps.audit.record({
    session: deps.sessionId,
    event: "human_decision",
    channel: "host",
    tool: toolName,
    toolUseId: toolUseID,
    cwd: deps.cwd,
    project: deps.project,
    input,
    verdict: recorded,
    latencyMs: 0,
  })
  if (!written) {
    return deny(
      "The decision could not be recorded in the audit log, so it was not applied.",
      toolUseID,
    )
  }
  try {
    deps.notifyAutoApproved?.(toolName, deps.project)
    deps.onAutoApproved?.(verdict)
  } catch {
    // A notification problem never changes the decision.
  }
  return allow(input, toolUseID)
}

/** Owner, 13 Nov: allowed by the session's grant for the tool, which you gave on the desktop; recorded first. */
async function grantApprove(
  deps: CanUseDeps,
  toolName: string,
  input: Record<string, unknown>,
  toolUseID: string,
  verdict: Verdict,
): Promise<PermissionResult> {
  const written = await deps.audit.record({
    session: deps.sessionId,
    event: "human_decision",
    channel: "host",
    tool: toolName,
    toolUseId: toolUseID,
    cwd: deps.cwd,
    project: deps.project,
    input,
    verdict: {
      ...verdict,
      outcome: "allow",
      decidedBy: "human-desktop",
      reason: `Allowed because you allowed every ${toolName} in this session (held by rule ${verdict.ruleId} otherwise).`,
    },
    latencyMs: 0,
  })
  if (!written) return deny("The decision could not be recorded in the audit log, so it was not applied.", toolUseID)
  return allow(input, toolUseID)
}

async function escalate(
  deps: CanUseDeps,
  toolName: string,
  input: Record<string, unknown>,
  options: Options,
  verdict: Verdict,
  effects?: Effects,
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
    ...(effects ? { effects } : {}),
    ...touchesFor(deps, toolName, input),
    ...blastFor(deps, toolName, input),
    signal: options.signal,
    defaultToNo: options.defaultToNo === true || verdict.risk >= 70,
  })

  let finalInput = input
  let result: PermissionResult
  let recorded: Verdict = humanVerdict(verdict, resolution)

  if (resolution.outcome === "allow") {
    // Its undo point first: the call runs only once the checkpoint is made.
    await checkpoint
    finalInput = resolution.updatedInput ?? input
    // R-506: with no rules there is nothing to check an edit against; what you allowed runs as you edited it.
    if (verdict.ruleId !== PERSON_ASKS.ruleId && !sameInput(input, finalInput)) {
      // Invariant 10: edited input goes through the floor and the full policy again. A deny blocks the allow.
      const blocked = await recheckEdited(deps, toolName, finalInput, options)
      if (blocked) {
        recorded = { ...blocked, decidedBy: blocked.decidedBy }
        result = deny(
          `Your edit was blocked: ${blocked.reason} (rule ${blocked.ruleId})`,
          toolUseID,
        )
        await deps.audit.record({
          session: deps.sessionId,
          event: "edited_input_blocked",
          channel: resolution.channel === "phone" ? "phone" : "desktop",
          tool: toolName,
          toolUseId: toolUseID,
          cwd: deps.cwd,
          project: deps.project,
          input: finalInput,
          verdict: blocked,
          latencyMs: resolution.waitedMs,
        })
        return result
      }
    }
    result = allow(finalInput, toolUseID)
    // ADR 0086: a use of a secrets file you approved on the desktop. Checked again as it is now (it may have expired or
    // been revoked while it waited); claimed and hashed for masking. A Bash command reports its exit status as text, so
    // it always ends through PostToolUse, where its output can be masked (a failure's output cannot be).
    if (verdict.ruleId === SECRET_EXCEPTION_RULE) {
      const policy = deps.policy()
      const still = await evaluateFloorWithExceptions(
        policy,
        { toolName, input: finalInput },
        { cwd: deps.cwd, sessionId: deps.sessionId, ...(deps.projectRoot !== undefined ? { projectRoot: deps.projectRoot } : {}) },
        deps.pwsh,
      )
      if (still?.outcome !== "ask" || resolution.channel !== "desktop") {
        result = deny(still?.outcome === "deny" ? `${still.reason} (rule ${still.ruleId})` : "The secret exception no longer covers this, so it was not run.", toolUseID)
        recorded = { ...recorded, outcome: "deny", reason: "The secret exception no longer covered the call when it was approved." }
      } else {
        await deps.secretExceptions?.approved({ sessionId: deps.sessionId, toolUseId: toolUseID, exceptionIds: still.exceptionIds, uses: still.uses, channel: resolution.channel, cwd: deps.cwd })
        if (toolName === "Bash" && typeof finalInput.command === "string") {
          finalInput = { ...finalInput, command: `${finalInput.command}\necho "[exit status $?]"` }
          result = allow(finalInput, toolUseID)
        }
      }
    }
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
  // An allow that cannot be recorded is not given (invariants 1 and 13).
  if (!written && result.behavior === "allow") {
    return deny(
      "The decision could not be recorded in the audit log, so it was not applied.",
      toolUseID,
    )
  }

  // R-506: a remembered Codehouse rule would never be read again, so remembering is for the rule path only.
  if (verdict.ruleId !== PERSON_ASKS.ruleId && resolution.outcome === "allow" && resolution.remember && resolution.channel === "desktop") {
    await rememberRule(deps, toolName, finalInput, resolution.rememberFor, { why: verdict.reason, channel: auditChannelOf(resolution.channel) })
  }
  return result
}

/** Floor first, then the full policy. Returns a denying verdict if the edited input must not run. */
export async function recheckEdited(
  deps: CanUseDeps,
  toolName: string,
  edited: Record<string, unknown>,
  options: Options,
): Promise<Verdict | undefined> {
  const policy = deps.policy()
  const ctx = {
    cwd: deps.cwd,
    ...(deps.projectRoot !== undefined ? { projectRoot: deps.projectRoot } : {}),
    ...(deps.extraRoots?.().length ? { extraRoots: deps.extraRoots() } : {}), ...(deps.memoryDirs?.().length ? { memoryDirs: deps.memoryDirs() } : {}),
    ...(deps.sessionKind ? { sessionKind: deps.sessionKind } : {}),
  }
  // ADR 0086: the floor with secret exceptions: an edited call they still cover goes on to your decision; a deny blocks it.
  const floor = await evaluateFloorWithExceptions(policy, { toolName, input: edited }, { ...ctx, sessionId: deps.sessionId }, deps.pwsh)
  if (floor && floor.outcome === "deny") {
    return {
      outcome: "deny",
      ruleId: floor.ruleId,
      reason: floor.reason,
      risk: 100,
      decidedBy: "floor",
      policyHash: policy?.hash ?? "none",
    }
  }
  const verdict = await deps.approver.evaluate(
    { toolName, input: edited },
    {
      cwd: deps.cwd,
      sessionId: deps.sessionId,
      toolUseId: options.toolUseID,
      ...(deps.projectRoot !== undefined ? { projectRoot: deps.projectRoot } : {}),
      ...(deps.extraRoots?.().length ? { extraRoots: deps.extraRoots() } : {}), ...(deps.memoryDirs?.().length ? { memoryDirs: deps.memoryDirs() } : {}),
      ...(deps.sessionKind ? { sessionKind: deps.sessionKind } : {}),
      ...(options.mcpServer?.source !== undefined ? { mcpSource: options.mcpServer.source } : {}),
    },
  )
  return verdict.outcome === "deny" ? verdict : undefined
}

/**
 * C-013: a new grant's limits. Unless you chose otherwise: 30 days, in this session's folder, any number of uses.
 */
export function grantLimitsFor(
  rememberFor: RememberFor | undefined,
  cwd: string,
  now = Date.now(),
): GrantLimits {
  const days = rememberFor?.days === undefined ? DEFAULT_GRANT_DAYS : rememberFor.days
  return {
    ...(days !== null ? { expiresAt: new Date(now + days * 86_400_000).toISOString() } : {}),
    ...(rememberFor?.anywhere ? {} : { scope: cwd }),
    ...(rememberFor?.maxUses !== undefined ? { maxUses: rememberFor.maxUses } : {}),
  }
}

async function rememberRule(
  deps: CanUseDeps,
  toolName: string,
  input: Record<string, unknown>,
  rememberFor?: RememberFor,
  made?: { why: string; channel: ReturnType<typeof auditChannelOf> },
): Promise<void> {
  if (!deps.localRulesPath) return
  try {
    const ctx = {
      cwd: deps.cwd,
      ...(deps.projectRoot !== undefined ? { projectRoot: deps.projectRoot } : {}),
      ...(deps.extraRoots?.().length ? { extraRoots: deps.extraRoots() } : {}), ...(deps.memoryDirs?.().length ? { memoryDirs: deps.memoryDirs() } : {}),
      ...(deps.sessionKind ? { sessionKind: deps.sessionKind } : {}),
    }
    const check = await checkRemember(
      deps.engine,
      deps.policy(),
      { toolName, input },
      ctx,
      deps.pwsh,
    )
    if (!check.ok) {
      deps.log(`remember refused: ${check.reason}`)
      return
    }
    // D-015: a rule that what the session read from outside, or an untrusted file, mentions is not remembered; nor
    // a site, the broadest kind, unless you typed it to confirm it.
    const why =
      deps.provenance?.mentions(check.candidate, deps.cwd) ??
      (check.candidate.host && rememberFor?.confirmScope?.trim().toLowerCase() !== check.candidate.host
        ? `Remembering a whole site needs you to type it to confirm (${check.candidate.host}); it is allowed this once, not remembered.`
        : undefined)
    if (why) {
      await deps.audit
        .record({
          session: deps.sessionId,
          event: "remember_refused_provenance",
          channel: "host",
          tool: toolName,
          cwd: deps.cwd,
          project: deps.project,
          input: { candidate: check.candidate },
          verdict: {
            outcome: "deny",
            ruleId: "remember-provenance",
            reason: why,
            risk: 0,
            decidedBy: "rules",
            policyHash: deps.policy()?.hash ?? "",
          },
          latencyMs: 0,
        })
        .catch(() => false)
      deps.onRememberRefused?.(why)
      return
    }
    const { id, added } = await appendRemember(
      deps.localRulesPath,
      check.candidate,
      undefined,
      grantLimitsFor(rememberFor, deps.cwd),
    )
    deps.log(`remember rule ${added ? "added" : "already present"}: ${id}`)
    // E-078: who made the grant, how and why, for the policy exceptions register.
    if (added && made)
      await deps.audit
        .record({
          session: deps.sessionId,
          event: "grant_made",
          channel: made.channel,
          tool: toolName,
          cwd: deps.cwd,
          project: deps.project,
          input: { id, why: made.why, limits: grantLimitsFor(rememberFor, deps.cwd) ?? {} },
          verdict: { outcome: "allow", ruleId: id, reason: `You remembered a grant: ${made.why}`, risk: 0, decidedBy: made.channel === "phone" ? "human-phone" : "human-desktop", policyHash: deps.policy()?.hash ?? "" },
          latencyMs: 0,
        })
        .catch(() => false)
  } catch (e) {
    deps.log(`remember failed (${(e as Error).message})`)
  }
}

async function ask(
  deps: CanUseDeps,
  input: Record<string, unknown>,
  options: Options,
  kind: "question" | "plan",
): Promise<PermissionResult> {
  const toolUseID = options.toolUseID
  const toolName = kind === "question" ? "AskUserQuestion" : "ExitPlanMode"
  // C-012: what the plan's steps would meet under the rules now, judged with nothing run. A failure leaves it out.
  // R-506: there are no rules to judge a plan's steps by.
  const estimate = undefined as Awaited<ReturnType<typeof dryRunPlan>> | undefined
  const words = estimate ? estimateWords(estimate) : ""
  const verdict: Verdict = {
    outcome: "escalate",
    ruleId: kind === "question" ? "ask-user-question" : "exit-plan-mode",
    reason:
      kind === "question"
        ? "Claude is asking you a question."
        : `Claude wants to leave plan mode and start work.${words ? ` ${words}` : ""}`,
    risk: 0,
    decidedBy: "rules",
    policyHash: deps.policy()?.hash ?? "none",
  }
  const counts = estimate ? { estimate: { allow: estimate.allow, escalate: estimate.escalate, deny: estimate.deny } } : {}
  // Extreme approval never waits on you (owner, 30 Oct): the recommended answer, or the plan approved, recorded first.
  const answers = kind === "question" ? recommendedAnswers(input) : {}
  // R-506: Max approval is removed, so a question or a plan always goes to a person (or is refused, unattended, above).
  if (MAX_APPROVAL_REMOVED !== true && deps.extreme?.() === true && answers) {
    const written = await deps.audit.record({
      session: deps.sessionId,
      event: kind === "question" ? "question_answered" : "plan_decision",
      channel: "host",
      tool: toolName,
      toolUseId: toolUseID,
      cwd: deps.cwd,
      project: deps.project,
      input: kind === "question" ? { ...input, answers } : { ...input, ...counts },
      verdict: {
        ...verdict,
        outcome: "allow",
        decidedBy: "extreme-mode",
        reason:
          kind === "question"
            ? "Answered with the recommended option, because Max approval is on."
            : "Plan approved, because Max approval is on.",
      },
      latencyMs: 0,
    })
    if (!written)
      return deny(
        "The decision could not be recorded in the audit log, so it was not applied.",
        toolUseID,
      )
    if (kind === "plan" && typeof input.plan === "string") deps.onPlanApproved?.(input.plan)
    return allow(kind === "question" ? { ...input, answers } : input, toolUseID)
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
  // text may change, and the edited plan goes through the floor and the full policy again (invariant 10).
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
    else if (e.plan !== input.plan) {
      planEdit = e.plan
      blocked = await recheckEdited(deps, toolName, { ...input, plan: planEdit }, options)
    }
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
      ...counts,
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
