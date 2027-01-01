import { tutorOverlay } from "./tutor.js"
import { pullRequestsOpened } from "./pr-links.js"
import { consumersOf, consumersWords } from "./contract-check.js"
import { LEASE_MODES, outsideLease, type ScopeLease } from "./scope-lease.js"
import {
  fromOutside,
  TAINT_RULE,
  UNTRUSTED_FILES,
  withProvenance,
  type Provenance,
} from "./provenance.js"
import { apiBreak, apiReason } from "./api-surface.js"
import { adrContradictions, adrReason, readAdrs } from "./adr.js"
import { archCheck, archReason } from "./architecture.js"
import { vulnReason, type VulnCommitGuard } from "./vuln-snapshot.js"
import { compileGlobs } from "@gatehouse/policy"

const untrusted = (globs: readonly string[]) => compileGlobs(globs.map((g) => g.toLowerCase()))
import {
  makesCommit,
  scanCommit,
  makesPush,
  repoTop,
  secretReason,
  SECRET_IN_COMMIT_RULE,
  type Found,
} from "./commit-scan.js"
import type { SecretHolds } from "./secret-holds.js"
import { HONEYTOKEN_RULE } from "./honeytokens.js"
import type { HookCallback, HookJSONOutput } from "@anthropic-ai/claude-agent-sdk"
import { evaluateFloorWithExceptions, resolvePath, type Policy, type PwshWorker } from "@gatehouse/policy"
import type { Verdict } from "@gatehouse/shared"
import { FLOOR_HOOK_DEADLINE_MS, type ApproverClient } from "./approver-client.js"
import type { CheckpointManager } from "./checkpoints.js"
import type { GrantUses } from "./grant-uses.js"
import { LOCKED_TEST_RULE, lockedReason, type TestLocks } from "./test-locks.js"
import { sastReason, UNREAD_COMMIT, type SastCommitGuard } from "./sast.js"
import { INSTRUCTIONS_RULE, instructionsReason, type InstructionPins } from "./instruction-pins.js"
import { quarantined, scanForInjection, type InjectionFinding } from "./injection-scan.js"
import type { HostAudit } from "./hostaudit.js"

/**
 * The only output the floor hook can produce besides "no decision". There is no function here that returns
 * an allow, so the floor cannot grant anything (invariant 2).
 */
export function denyOutput(reason: string): HookJSONOutput {
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  }
}

/**
 * "Ask": the call goes to canUseTool, and so to the Approver and, for an escalation, to a person, whatever the mode
 * would have done. It is stricter than no decision and is never an allow.
 */
export function askOutput(reason: string): HookJSONOutput {
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: reason,
    },
  }
}

const NO_DECISION: HookJSONOutput = {}

/**
 * Manual mode (owner decision 1 Nov, O14, CLAUDE.md invariant 2): the hook answers ask once the floor passes, so every
 * call reaches canUseTool and the Approver. Claude Code ranks deny above ask above allow, so a plugin's or settings'
 * PreToolUse hook answering allow can no longer skip the Approver.
 *
 * Plan mode too (2 Nov, owner delegated; Agent SDK permissions page, checked 2 Nov): plan mode does not refuse
 * edits, it sends them to canUseTool, and where auto mode is available its classifier can approve read-only calls such
 * as WebFetch before canUseTool sees them, which would skip the Approver's check of what leaves the computer. Asking
 * sends every call to canUseTool, which denies file edits in Plan mode (canuse.ts).
 */
export const ASK_ALWAYS_MODES: ReadonlySet<string> = new Set(["default", "plan"])

/** Modes in which Claude Code approves calls by itself, so the hook has to bring the Approver in. */
export const SELF_APPROVING_MODES: ReadonlySet<string> = new Set(["acceptEdits", "auto"])
/** From High risk up, a request is asked even in Auto and Accept edits (the same bands as everywhere in Codehouse). */
export const ASK_FROM_RISK = 70
/** Escalations that mean the decision could not be made. They are always asked. */
const COULD_NOT_DECIDE: ReadonlySet<string> = new Set([
  "evaluator-unavailable",
  "audit-failure",
  "policy-unavailable",
  "engine-error",
  "malformed-input",
  "pwsh-unavailable",
  "parse-error",
])
/** Handled by canUseTool in its own way (a question, a plan), never judged as a tool call. */
const NOT_JUDGED: ReadonlySet<string> = new Set(["AskUserQuestion", "ExitPlanMode"])

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {}
}

export interface SessionHookDeps {
  sessionId: string
  cwd: string
  /** O67: other folders whose files are the session's own (an Ask about code chat's code session), as its cwd is. */
  ownFolders?: string[]
  policy: () => Policy | undefined
  pwsh: PwshWorker | undefined
  audit: HostAudit
  kill: () => boolean
  /** N34: while Codehouse waits to restart for an update, the reason a new tool call is refused; otherwise undefined. */
  updateHold?: () => string | undefined
  checkpoints?: CheckpointManager
  /** C-013: counts the uses of remembered rules that have a limit. */
  grants?: GrantUses
  /** D-007: the locked tests, and the calls a person approved that touched them. */
  locks?: Pick<TestLocks, "touched" | "repin">
  /** D-062: the Severe findings in what a commit would add; in Auto and Accept edits such a commit is asked about. */
  sast?: Pick<SastCommitGuard, "severe">
  /** D-057: the same for dependency versions the vulnerability snapshot lists. */
  vulns?: Pick<VulnCommitGuard, "matches">
  lockedCalls?: Map<string, string[]>
  /** D-059: what the project tells Claude, and the calls a person approved that changed it. */
  instructions?: Pick<InstructionPins, "touched" | "repin">
  instructionCalls?: Map<string, string[]>
  /** toolUseIDs that went through canUseTool, so PostToolUse can tell which calls Claude Code approved itself. */
  decided: Set<string>
  /** The session's permission mode now. In acceptEdits and auto the hook asks the Approver too. */
  mode?: () => string
  /** E-072: tutor mode: an edit to a file that is not a test is refused here, in every mode. */
  tutor?: () => boolean
  /** E-061: the environment a command promotes to; in acceptEdits and auto it is asked, and canUseTool checks its gate. */
  promotes?: (command: string) => string | undefined
  /** D-023: the scope lease; in acceptEdits and auto a call outside it is asked. */
  lease?: () => ScopeLease | undefined
  /** The Approver, for the modes in which Claude Code would otherwise decide alone. */
  approver?: Pick<ApproverClient, "evaluate">
  projectRoot?: string
  /** ADR 0086: secret exceptions: an approved use's output is masked and the use recorded. */
  secretExceptions?: import("./secret-exceptions-service.js").SecretExceptionsService
  /** /add-dir: the folders you added to this session, inside for its calls (the floor is the same in them). */
  extraRoots?: () => string[]
  /** Owner, 8 Dec: the session's own Claude Code memory folders, inside for the file tools only. */
  memoryDirs?: () => string[]
  /** A chat or a coding session, for rules scoped to one (CH-03, ADR 0012). */
  sessionKind?: "code" | "chat"
  /** The Approver's verdict by toolUseID, so canUseTool uses it instead of asking again (one decision, one record). */
  verdicts?: Map<string, Verdict>
  /** Session events for the UI: notification, stop, subagent start and stop. */
  onEvent: (
    type: "notification" | "stop" | "subagent_start" | "subagent_stop",
    data: Record<string, unknown>,
  ) => void
  /** Each tool call's verdict, for the line under it in the transcript. */
  onDecision?: (toolUseId: string, verdict: Verdict) => void
  /** B32: what the session read from outside, to catch a command copied from it. */
  provenance?: Provenance
  /** D-018: a call Claude Code approved by itself, with the verdict the Approver gave it. */
  onSelfApproved?: (verdict: Verdict) => void
  /** D-015: the files whose words are not the project's own (globs). Absent: UNTRUSTED_FILES. */
  untrustedFiles?: () => readonly string[]
  /** A file the session wrote or edited, by its path, so its pane can open it even outside the folder (owner, 4 Nov). */
  onWritten?: (filePath: string) => void
  /** D-030: the session made a commit, in this folder. */
  onCommitted?: (cwd: string) => void
  /** D-008: what a shell command printed, read for counterexamples. */
  onToolOutput?: (tool: string, output: string) => void
  /** O56: the pull requests a command opened (gh pr create), for the fleet view. */
  onPullRequests?: (urls: string[]) => void
  /** G19: how each call ended: with the error when it failed, undefined when it worked. */
  /** D-061: a result that looked like prompt injection, for the screen and the record. */
  onInjection?: (tool: string, findings: InjectionFinding[], toolUseId?: string) => void
  /** D-003: how a shell command ended (the error when it failed), for the change's evidence. */
  onCommandEnded?: (toolUseId: string, error: string | undefined) => void
  /** E-018: what a Bash or PowerShell call printed, when it succeeded (an infrastructure plan is kept). */
  onCommandOutput?: (output: unknown) => void
  /** E-050: a Bash or PowerShell call ran (successfully or not), with its input, so the session takes its port. */
  onCommandStarted?: (input: Record<string, unknown>) => void
  /** G19, D-075: how each call ended; words returned go to Claude with the call's result (a warning it is repeating). */
  onToolOutcome?: (tool: string, input: unknown, error: string | undefined) => string | undefined
  /** G22: commits are checked for secrets unless this is false (tests only). */
  scanCommits?: boolean
  /** Tests only: stands in for reading the commit. */
  commitScanner?: (cwd: string, command: string) => Promise<Found[]>
  /** O59: what secret-in-commit held in each repository, and a finding the owner allowed once there. */
  secretHolds?: SecretHolds
  /** E-018: why a call touches a planted decoy credential, or nothing (honeytokens.ts). */
  tripwire?: (tool: string, input: Record<string, unknown>, cwd: string) => string | undefined
  /** E-018: a decoy was touched; the session pauses until you start it. */
  onTripwire?: (tool: string, reason: string) => void
  log: (line: string) => void
  /** For tests: the floor hook's own deadline (FLOOR_HOOK_DEADLINE_MS). */
  hookDeadlineMs?: number
  /** REV-021 R1: calls this hook could not finish checking, by toolUseID, with why; canUseTool never allows them. */
  uncheckedCalls?: Map<string, string>
}

/**
 * The PreToolUse floor. Claude Code approves some calls on its own (reads inside the working folder,
 * read-only commands) and those never reach canUseTool, so this hook is the one place that sees every call.
 * It denies what the floor covers. In Auto and Accept edits, where Claude Code approves much more by itself, it
 * also asks the Approver: what your rules deny is denied, and a High or Severe escalation, or one the Approver
 * could not decide, is asked, which sends it through canUseTool to a person. In Manual mode every call that passes the
 * floor is asked, so it reaches the Approver whatever another hook says. Anything else is left to the mode.
 * It never allows. If anything goes wrong it denies, which keeps it fail closed.
 */
/** R-466: a commit or push scan that failed sooner than this is tried once more (two fit inside the hook's deadline). */
export const SCAN_RETRY_WITHIN_MS = 40_000

/**
 * R-506 (owner, 1 Jan 2027): what runs before each call now that Codehouse has no rules of its own. It never allows and
 * never asks, so Claude Code's own settings and permission mode decide. It only:
 * - refuses while the kill switch is engaged (kept);
 * - refuses a new call while Codehouse drains for an update (N34, kept with updates);
 * - takes the undo points before edits and before commands that would throw work away (G27).
 * A fault in the undo points is logged and the call goes on, since they are not a check.
 */
export function createHoldHook(deps: SessionHookDeps): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== "PreToolUse") return NO_DECISION
    if (deps.kill()) return denyOutput("The Codehouse kill switch is engaged. Everything is denied until the user re-arms it.")
    const holding = deps.updateHold?.()
    if (holding) return denyOutput(holding)
    try {
      const toolInput = asRecord(input.tool_input)
      const cwd = typeof input.cwd === "string" && input.cwd !== "" ? input.cwd : deps.cwd
      await deps.checkpoints?.noteEdit(deps.sessionId, cwd, input.tool_name)
      await deps.checkpoints?.beforeEffects(deps.sessionId, cwd, input.tool_name, toolInput)
    } catch (e) {
      deps.log(`undo point before ${input.tool_name}: ${(e as Error).message}`)
    }
    return NO_DECISION
  }
}

export function createFloorHook(deps: SessionHookDeps): HookCallback {
  const body = floorHookBody(deps)
  // REV-021 N1 (QA-006, 30 Dec): the evaluator's 90 s budget is not all the hook does (the PowerShell parse, the commit
  // and push secret scan, checkpoints and the checks after the evaluator take their time too), and the SDK documents
  // "block" for a callback that throws or answers wrongly, not for one cut off by its timeout. So the hook has its own
  // deadline, FLOOR_HOOK_DEADLINE_MS, safely below the matcher's timeout: past it, the call is asked. REV-021 R1: asking
  // alone is not enough, because canUseTool allows what the rules allow and does not repeat the hook's checks (the secret
  // scan above all), so the call is also marked unchecked (uncheckedCalls): canUseTool then never allows it; it asks a
  // person, or refuses it in a session no one watches or one on Max approval. The hook body, which may still be running,
  // never clears that mark.
  return async (input, toolUseId, options) => {
    if (input.hook_event_name !== "PreToolUse") return NO_DECISION
    let timer: NodeJS.Timeout | undefined
    const deadline = new Promise<HookJSONOutput>((resolve) => {
      timer = setTimeout(() => {
        deps.uncheckedCalls?.set(String(input.tool_use_id), "its checks ran past their time limit")
        deps.log(`floor hook: ${input.tool_name} not decided within ${Math.round((deps.hookDeadlineMs ?? FLOOR_HOOK_DEADLINE_MS) / 1000)} s; asked`)
        resolve(askOutput("Codehouse could not finish checking this call in time, so it needs your approval. (rule floor-hook-deadline)"))
      }, deps.hookDeadlineMs ?? FLOOR_HOOK_DEADLINE_MS)
      timer.unref?.()
    })
    try {
      return await Promise.race([body(input, toolUseId, options), deadline])
    } finally {
      clearTimeout(timer)
    }
  }
}

function floorHookBody(deps: SessionHookDeps): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== "PreToolUse") return NO_DECISION
    try {
      const toolInput = asRecord(input.tool_input)
      const cwd = typeof input.cwd === "string" && input.cwd !== "" ? input.cwd : deps.cwd
      // D-017: a subagent is starting; what it reads while it runs taints what it reports.
      if (input.tool_name === "Task" || input.tool_name === "Agent")
        deps.provenance?.subagentStarted(String(input.tool_use_id))
      if (deps.kill())
        return denyOutput(
          "The Codehouse kill switch is engaged. Everything is denied until the user re-arms it.",
        )
      const policy = deps.policy()
      // E-018: a planted decoy credential touched: a floor deny, and the session is paused. Checked before the floor
      // rules, which deny some of the same calls (secrets-files) without the pause. A fault in the check is a fault of the
      // hook, which denies (fail closed).
      const tripped = deps.tripwire?.(input.tool_name, toolInput, cwd)
      if (tripped) {
        const verdict: Verdict = {
          outcome: "deny",
          ruleId: HONEYTOKEN_RULE,
          reason: tripped,
          risk: 100,
          decidedBy: "floor",
          policyHash: policy?.hash ?? "none",
        }
        // REV-021 I4: the deny and the pause do not wait on the record. A slow write could otherwise let the hook's
        // deadline answer ask first, and canUseTool knows nothing of decoys. A deny only tightens, so it stands even if
        // the record fails, which is logged.
        void deps.audit
          .record({
            session: deps.sessionId,
            event: "floor_deny",
            channel: "host",
            tool: input.tool_name,
            toolUseId: input.tool_use_id,
            cwd,
            input: toolInput,
            verdict,
            latencyMs: 0,
          })
          .catch((e: Error) => deps.log(`decoy deny record: ${e.message}`))
        deps.onTripwire?.(input.tool_name, tripped)
        return denyOutput(`${tripped} The session is paused until the person looks at it. (rule ${HONEYTOKEN_RULE})`)
      }
      // N34 (Everworld R-406): Codehouse is about to restart for an update, waiting only for calls already running. A new
      // call is refused (never held past the hook's limit), and the session carries on after the restart. After the decoy
      // check (REV-024 I1), so a decoy touched during a drain is still recorded and the session paused.
      const holding = deps.updateHold?.()
      if (holding) return denyOutput(holding)
      // ADR 0086: the same floor as the engine's, secret exceptions included, so the two agree.
      const hit = await evaluateFloorWithExceptions(
        policy,
        { toolName: input.tool_name, input: toolInput },
        { cwd, sessionId: deps.sessionId, ...(deps.projectRoot !== undefined ? { projectRoot: deps.projectRoot } : {}) },
        deps.pwsh,
      )
      if (hit?.outcome === "ask") {
        // A secret exception covers it: it goes to canUseTool and so to a person, whatever the mode. Never an allow.
        return askOutput(`${hit.reason} (rule ${hit.ruleId})`)
      }
      if (hit) {
        const verdict: Verdict = {
          outcome: "deny",
          ruleId: hit.ruleId,
          reason: hit.reason,
          risk: 100,
          decidedBy: "floor",
          policyHash: policy?.hash ?? "none",
        }
        await deps.audit.record({
          session: deps.sessionId,
          event: "floor_deny",
          channel: "host",
          tool: input.tool_name,
          toolUseId: input.tool_use_id,
          cwd,
          input: toolInput,
          verdict,
          latencyMs: 0,
        })
        return denyOutput(`${hit.reason} (rule ${hit.ruleId})`)
      }
      // G22: a commit that would add a secret is refused; one that cannot be checked goes to a person. D-058: a push too.
      if (
        deps.scanCommits !== false &&
        (makesCommit(input.tool_name, toolInput) || makesPush(input.tool_name, toolInput))
      ) {
        let found: Found[]
        try {
          // R-466: a scan that fails quickly (a git step cut off by a busy computer) is tried once more, well inside the
          // hook's deadline; the reason is logged either way, so a refusal can be traced to its step.
          const scan = deps.commitScanner ?? scanCommit
          const t0 = performance.now()
          found = await scan(cwd, String(toolInput.command)).catch(async (e: Error) => {
            const took = performance.now() - t0
            deps.log(`commit scan: ${input.tool_name} not scanned in ${Math.round(took / 1000)} s (${e.message.split("\n")[0]})${took < SCAN_RETRY_WITHIN_MS ? "; trying once more" : ""}`)
            if (took >= SCAN_RETRY_WITHIN_MS) throw e
            return await scan(cwd, String(toolInput.command)).catch((e2: Error) => {
              deps.log(`commit scan: ${input.tool_name} not scanned on the second try (${e2.message.split("\n")[0]})`)
              throw e2
            })
          })
        } catch {
          // REV-021 R1: marked, so canUseTool never allows it on the rules alone (it does not repeat the scan).
          deps.uncheckedCalls?.set(String(input.tool_use_id), "the secret scan of this commit or push could not be completed")
          return askOutput(
            "Codehouse could not check this commit or push for secrets, so it asks you before it runs.",
          )
        }
        // O59: a finding the owner allowed once in this repository (Settings, Safety, Held for secrets) is let through
        // once, recorded; anything else found is refused as before, and kept for that list.
        const repo = found.length && deps.secretHolds ? await repoTop(cwd) : cwd
        if (found.length && deps.secretHolds) {
          const { left, used } = deps.secretHolds.excuse(repo, found)
          if (used.length) {
            await deps.audit.record({
              session: deps.sessionId,
              event: "secret_allowed_once_used",
              channel: "host",
              tool: input.tool_name,
              toolUseId: input.tool_use_id,
              cwd,
              input: { repo, findings: used.map((f) => ({ kind: f.kind, file: f.file, line: f.line, commit: f.commit, branch: f.branch })) },
              verdict: {
                outcome: "allow",
                ruleId: SECRET_IN_COMMIT_RULE,
                reason: `Let through once, as you allowed: ${secretReason(used).replace(/^This would commit or push what looks like a secret \((.*)\)\..*$/s, "$1")}.`,
                risk: 100,
                decidedBy: "human-desktop",
                policyHash: policy?.hash ?? "none",
              },
              latencyMs: 0,
            })
          }
          found = left
        }
        if (found.length) {
          deps.secretHolds?.held(repo, found)
          const reason = secretReason(found)
          await deps.audit.record({
            session: deps.sessionId,
            event: "floor_deny",
            channel: "host",
            tool: input.tool_name,
            toolUseId: input.tool_use_id,
            cwd,
            input: toolInput,
            verdict: {
              outcome: "deny",
              ruleId: SECRET_IN_COMMIT_RULE,
              reason,
              risk: 100,
              decidedBy: "floor",
              policyHash: policy?.hash ?? "none",
            },
            latencyMs: 0,
          })
          return denyOutput(`${reason} (rule ${SECRET_IN_COMMIT_RULE})`)
        }
      }
      // E-072: in tutor mode an edit to a file that is not a test is refused, whatever the mode.
      if (deps.tutor?.()) {
        const o = tutorOverlay(input.tool_name, toolInput, deps.projectRoot ?? cwd)
        if (o?.outcome === "deny") {
          await deps.audit.record({
            session: deps.sessionId,
            event: "floor_deny",
            channel: "host",
            tool: input.tool_name,
            toolUseId: input.tool_use_id,
            cwd,
            input: toolInput,
            verdict: { outcome: "deny", ruleId: o.ruleId, reason: o.reason, risk: 60, decidedBy: "floor", policyHash: policy?.hash ?? "none" },
            latencyMs: 0,
          })
          return denyOutput(`${o.reason} (rule ${o.ruleId})`)
        }
      }
      // The call passed the floor. If it is an edit, take a checkpoint at the start of a burst of edits.
      await deps.checkpoints?.noteEdit(deps.sessionId, cwd, input.tool_name)
      // G27: and if it is a command that would delete files or throw work away, an undo point before it runs.
      await deps.checkpoints?.beforeEffects(deps.sessionId, cwd, input.tool_name, toolInput)
      const mode = deps.mode?.() ?? "default"
      // D-007: a call that would change a locked test is asked in these modes too; canUseTool records and decides it.
      if (SELF_APPROVING_MODES.has(mode) && deps.locks) {
        const files = await deps.locks
          .touched(cwd, input.tool_name, toolInput)
          .catch(() => ["(the locks could not be read)"])
        if (files.length) return askOutput(lockedReason(files))
      }
      // D-023: and so is a write or a command outside the scope lease.
      const lease = LEASE_MODES.has(mode) ? deps.lease?.() : undefined
      if (lease) {
        const why = outsideLease(lease, deps.projectRoot ?? cwd, cwd, input.tool_name, toolInput)
        if (why) return askOutput(`Codehouse asks about this even in ${mode === "auto" ? "Auto" : "Accept edits"} mode: ${why}`)
      }
      // E-061: and so is a promotion to an environment, whose gate canUseTool checks.
      if (SELF_APPROVING_MODES.has(mode) && deps.promotes && (input.tool_name === "Bash" || input.tool_name === "PowerShell") && typeof toolInput.command === "string") {
        let env: string | undefined
        try {
          env = deps.promotes(toolInput.command)
        } catch {
          env = "an environment (the environments could not be read)"
        }
        if (env) return askOutput(`Codehouse asks about this even in ${mode === "auto" ? "Auto" : "Accept edits"} mode: it promotes to ${env}, whose gate is checked first.`)
      }
      // D-059: and so is a change to what the project tells Claude.
      if (SELF_APPROVING_MODES.has(mode) && deps.instructions) {
        let files: string[]
        try {
          files = deps.instructions.touched(cwd, input.tool_name, toolInput)
        } catch {
          files = ["(the instruction files could not be read)"]
        }
        if (files.length) return askOutput(instructionsReason(files))
      }
      if (deps.approver && SELF_APPROVING_MODES.has(mode) && !NOT_JUDGED.has(input.tool_name)) {
        const judged = await deps.approver.evaluate(
          { toolName: input.tool_name, input: toolInput },
          {
            cwd,
            sessionId: deps.sessionId,
            toolUseId: input.tool_use_id,
            ...(deps.projectRoot !== undefined ? { projectRoot: deps.projectRoot } : {}),
            ...(deps.extraRoots?.().length ? { extraRoots: deps.extraRoots() } : {}), ...(deps.memoryDirs?.().length ? { memoryDirs: deps.memoryDirs() } : {}),
            ...(deps.sessionKind ? { sessionKind: deps.sessionKind } : {}),
            ...(input.mcp_server?.source !== undefined
              ? { mcpSource: input.mcp_server.source }
              : {}),
          },
        )
        // B32: a command copied from what Claude read goes to a person, even in these modes.
        const verdict = withProvenance(judged, input.tool_name, toolInput, deps.provenance, cwd)
        deps.verdicts?.set(input.tool_use_id, verdict)
        deps.onDecision?.(input.tool_use_id, verdict)
        if (verdict.outcome === "deny")
          return denyOutput(`${verdict.reason} (rule ${verdict.ruleId})`)
        // D-041: so does an edit that breaks the project's architecture rules, and (D-044) one against an ADR.
        if (["Edit", "Write", "MultiEdit"].includes(input.tool_name)) {
          const root = deps.projectRoot ?? cwd
          const broken = await archCheck(root, input.tool_name, toolInput).catch(() => [])
          if (broken.length) return askOutput(archReason(broken))
          let against: ReturnType<typeof adrContradictions> = []
          try {
            against = adrContradictions(root, readAdrs(root), input.tool_name, toolInput)
          } catch {
            against = []
          }
          if (against.length) return askOutput(adrReason(against))
          // D-046: and one that removes a library's export.
          const b = await apiBreak(root, input.tool_name, toolInput).catch(() => undefined)
          if (b) return askOutput(apiReason(b) + consumersWords(consumersOf(root, b.removed.map((r) => r.name))))
        }
        // D-062: a commit of code rated Severe reaches canUseTool, which sends it to a person.
        if (deps.sast && makesCommit(input.tool_name, toolInput)) {
          const severe = await deps.sast
            .severe(cwd, String(toolInput.command))
            .catch(() => [UNREAD_COMMIT])
          if (severe.length) return askOutput(sastReason(severe))
        }
        if (deps.vulns && makesCommit(input.tool_name, toolInput)) {
          const found = await deps.vulns
            .matches(cwd, String(toolInput.command))
            .catch(() => [
              {
                name: "(a lockfile could not be read)",
                version: "",
                ecosystem: "",
                ids: ["not checked"],
                lockfile: "",
              },
            ])
          if (found.length) return askOutput(vulnReason(found))
        }
        // C-013: a remembered rule that has used its allowed number of calls asks instead.
        if (deps.grants?.spent(verdict, input.tool_use_id))
          return askOutput(deps.grants.reason(verdict.ruleId))
        if (
          verdict.outcome === "escalate" &&
          (verdict.risk >= ASK_FROM_RISK ||
            COULD_NOT_DECIDE.has(verdict.ruleId) ||
            verdict.ruleId === TAINT_RULE)
        )
          return askOutput(
            `Codehouse asks about this even in ${mode === "auto" ? "Auto" : "Accept edits"} mode: ${verdict.reason}`,
          )
      }
      if (ASK_ALWAYS_MODES.has(mode))
        return askOutput(
          `Codehouse's Approver decides every call in ${mode === "plan" ? "Plan" : "Manual"} mode.`,
        )
      return NO_DECISION
    } catch (e) {
      deps.log(`floor hook failed (${(e as Error).name}), the call was blocked`)
      return denyOutput("The Codehouse floor check failed, so this call was blocked.")
    }
  }
}

const SELF_APPROVED: Omit<Verdict, "policyHash"> = {
  outcome: "allow",
  ruleId: "claude-code-auto",
  reason:
    "Claude Code approved this itself (a read inside the working folder, a read-only command or a managed rule). The Codehouse floor had already checked it.",
  risk: 0,
  decidedBy: "rules",
}

/** Audits calls that ran without ever reaching canUseTool (invariant 13), from PostToolUse. */
/** The tools that write a file Claude made or changed. */
const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"])
/** Pictures, read as images rather than words: never scanned for prompt injection. */
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|bmp|ico|tiff?)$/i
/** A path as the policy resolves it (.., junctions, 8.3 names), forward slashes, lower case; as written if it cannot be. */
function resolvedKey(p: string, cwd: string): string {
  try {
    return resolvePath(p, cwd).abs.split(String.fromCharCode(92)).join("/").toLowerCase()
  } catch {
    return p.split(String.fromCharCode(92)).join("/").toLowerCase()
  }
}

/** What you pasted or attached in the prompt box: your own input, never scanned as someone else's words. */
const OWN_ATTACHMENT = /(^|\/)\.codehouse\/attachments\//
/** O58: the folders inside a project that hold other people's code, read as outside content. */
const DEPENDENCY_DIR = /\/(node_modules|vendor|third_party)\//

/**
 * O58: whether a file (forward slashes, lower case) is the session's own: inside its folder and not in a dependency's
 * folder there. Its own files are never scanned for prompt injection; anything else read is.
 */
export function ownFile(where: string, cwd: string, others: string[] = []): boolean {
  return [cwd, ...others].some((folder) => {
    const root = folder.replace(/\\/g, "/").toLowerCase().replace(/\/+$/, "")
    // The folder itself (a search over all of it) counts, as does anything inside it.
    if (!root || (where !== root && !where.startsWith(`${root}/`))) return false
    return !DEPENDENCY_DIR.test(where.slice(root.length) + "/")
  })
}

/** O67: where a Grep or Glob looked: its path, or the folder the call ran in. Forward slashes, lower case. */
function searchedWhere(input: Record<string, unknown>, cwd: string): string {
  const p = typeof input.path === "string" && input.path.trim() ? input.path : cwd
  const abs = /^([a-z]:[\\/]|[\\/])/i.test(p) ? p : `${cwd.replace(/[\\/]+$/, "")}/${p}`
  return abs.replace(/\\/g, "/").toLowerCase().replace(/\/+$/, "")
}

/** R-506: the injection scan is switched off; S2 deletes it. */
const INJECTION_SCAN_REMOVED: boolean = true

export function createPostToolHook(deps: SessionHookDeps): HookCallback {
  // D-075: words for Claude about the call just ended (it is repeating itself), by tool use id, for the hook's answer.
  const notes = new Map<string, string>()
  // D-061: a result with prompt injection in it, as Claude is to read it instead, by tool use id.
  const replacements = new Map<string, string>()
  /** D-061: a result from an untrusted source, scanned; a finding raises the taint, is told, and replaces what Claude reads. */
  const scan = (id: string, tool: string, response: unknown, where: string) => {
    // R-506 (owner, 1 Jan 2027): no prompt-injection scan, banner or taint. What Claude reads is left as it came.
    if (INJECTION_SCAN_REMOVED) return
    let text: string
    try {
      text = typeof response === "string" ? response : JSON.stringify(response)
    } catch {
      return
    }
    const findings = scanForInjection(text.slice(0, 400_000))
    if (!findings.length) return
    deps.provenance?.raise(`${where} that held what looks like prompt injection`)
    deps.onInjection?.(tool, findings, id)
    replacements.set(id, quarantined(text.slice(0, 400_000), findings))
  }
  const inner: HookCallback = async (input) => {
    if (input.hook_event_name !== "PostToolUse" && input.hook_event_name !== "PostToolUseFailure")
      return NO_DECISION
    try {
      // ADR 0086: an approved use of a secrets file: its output masked before Claude or the transcript sees it, and recorded.
      if (deps.secretExceptions?.has(String(input.tool_use_id))) {
        const masked = await deps.secretExceptions.output({
          sessionId: deps.sessionId,
          toolUseId: String(input.tool_use_id),
          tool: input.tool_name,
          input: input.tool_input,
          response: input.hook_event_name === "PostToolUse" ? input.tool_response : String(input.error ?? ""),
          cwd: typeof input.cwd === "string" && input.cwd !== "" ? input.cwd : deps.cwd,
        })
        if (masked !== undefined && input.hook_event_name === "PostToolUse") replacements.set(String(input.tool_use_id), masked)
      }
      // G19: the loop guard hears how each call ended.
      const note = deps.onToolOutcome?.(
        input.tool_name,
        input.tool_input,
        input.hook_event_name === "PostToolUseFailure" && input.is_interrupt !== true
          ? String(input.error ?? "")
          : undefined,
      )
      if (note) notes.set(String(input.tool_use_id), note)
      const interrupted =
        input.hook_event_name === "PostToolUseFailure" && input.is_interrupt === true
      if ((input.tool_name === "Bash" || input.tool_name === "PowerShell") && !interrupted)
        deps.onCommandEnded?.(
          String(input.tool_use_id),
          input.hook_event_name === "PostToolUseFailure"
            ? String(input.error ?? "failed")
            : undefined,
        )
      // E-018: a plan the session printed is kept for the apply that follows.
      if (input.hook_event_name === "PostToolUse" && (input.tool_name === "Bash" || input.tool_name === "PowerShell")) deps.onCommandOutput?.(input.tool_response)
      // O56: a pull request the session opened, for Neighbourhood Watch's fleet view.
      if (input.hook_event_name === "PostToolUse" && (input.tool_name === "Bash" || input.tool_name === "PowerShell") && deps.onPullRequests) {
        const urls = pullRequestsOpened(asRecord(input.tool_input).command, input.tool_response)
        if (urls.length) deps.onPullRequests(urls)
      }
      if ((input.tool_name === "Bash" || input.tool_name === "PowerShell") && !interrupted) deps.onCommandStarted?.(asRecord(input.tool_input))
      // D-017: a subagent's report carries the taint of what it read.
      if (
        input.hook_event_name === "PostToolUse" &&
        (input.tool_name === "Task" || input.tool_name === "Agent")
      )
        deps.provenance?.subagentFinished(String(input.tool_use_id), input.tool_response)
      // B32: what came from outside is remembered, so a command copied from it can be caught.
      if (input.hook_event_name === "PostToolUse" && fromOutside(input.tool_name))
        scan(
          String(input.tool_use_id),
          input.tool_name,
          input.tool_response,
          input.tool_name === "WebFetch" ? "a fetched page" : `a result from ${input.tool_name}`,
        )
      if (input.hook_event_name === "PostToolUse" && fromOutside(input.tool_name))
        deps.provenance?.add(
          input.tool_response,
          input.tool_name === "WebFetch" && typeof asRecord(input.tool_input).url === "string"
            ? `the page ${String(asRecord(input.tool_input).url).slice(0, 120)}`
            : `what ${input.tool_name} returned`,
        )
      // D-015: a file that is not the project's own words (a README, a dependency's code), read in the session.
      if (
        input.hook_event_name === "PostToolUse" &&
        input.tool_name === "Read" &&
        deps.provenance
      ) {
        const file = asRecord(input.tool_input).file_path
        // 13 Nov: only those files are scanned. Without the braces every file read was, so a project that tests for
        // prompt injection (this one) or a pasted screenshot (its bytes look like an encoded payload) raised the taint
        // and made every push ask, even in Extreme approval. A picture is never scanned: its bytes are not words.
        const where = typeof file === "string" ? file.replace(/\\/g, "/").toLowerCase() : ""
        if (typeof file === "string" && !IMAGE_FILE.test(where) && !OWN_ATTACHMENT.test(where)) {
          // D-015, as before: a file whose words are not the project's own is not where a rule is remembered from.
          if (untrusted(deps.untrustedFiles?.() ?? UNTRUSTED_FILES)(where))
            deps.provenance.addUntrustedFile(input.tool_response, file)
          // O58 (owner, 27 Nov): the session's own files are not outside content, so they are never scanned or changed
          // (this repository's prompt-injection fixtures had a session working on it flagged and reading its own files
          // cut). What comes from outside still is: a file outside its folder, whatever its name, and a dependency's.
          // Review, 19 Dec: judged on the file as resolved (.., junctions, 8.3 names), not the path as written: a read of
          // C:/proj/../Downloads/evil.md, or of a junction in the project that points out, counted as its own and was
          // not scanned.
          if (!ownFile(resolvedKey(file, deps.cwd), resolvedKey(deps.cwd, deps.cwd), (deps.ownFolders ?? []).map((f) => resolvedKey(f, deps.cwd))))
            scan(String(input.tool_use_id), input.tool_name, input.tool_response, `the file ${file}`)
        }
      }
      // O67 (owner, 30 Nov): a search reads files as surely as Read does, so the same rule: what it found in the
      // session's own folders is never scanned, and what it found anywhere else is.
      if (input.hook_event_name === "PostToolUse" && (input.tool_name === "Grep" || input.tool_name === "Glob") && deps.provenance) {
        const where = searchedWhere(asRecord(input.tool_input), typeof input.cwd === "string" && input.cwd ? input.cwd : deps.cwd)
        if (!ownFile(where, deps.cwd, deps.ownFolders)) scan(String(input.tool_use_id), input.tool_name, input.tool_response, `what ${input.tool_name} found in ${where}`)
      }
      // D-030: a commit the session made gets a note of its approvals' lineage.
      if (
        input.hook_event_name === "PostToolUse" &&
        makesCommit(input.tool_name, asRecord(input.tool_input))
      )
        deps.onCommitted?.(typeof input.cwd === "string" && input.cwd !== "" ? input.cwd : deps.cwd)
      // D-008: a shell command's output, read for a property test's or a fuzz run's counterexample.
      if (deps.onToolOutput && (input.tool_name === "Bash" || input.tool_name === "PowerShell")) {
        const r =
          input.hook_event_name === "PostToolUse"
            ? input.tool_response
            : (input as { error?: unknown }).error
        const text = typeof r === "string" ? r : JSON.stringify(r ?? "")
        if (text) deps.onToolOutput(input.tool_name, text.slice(0, 200_000))
      }
      if (input.hook_event_name === "PostToolUse" && WRITE_TOOLS.has(input.tool_name)) {
        const p = asRecord(input.tool_input)
        const file = p.file_path ?? p.notebook_path
        if (typeof file === "string" && file) deps.onWritten?.(file)
      }
      // D-018: a call Claude Code approved by itself (it never reached canUseTool) spends the risk budget.
      const early = deps.verdicts?.get(input.tool_use_id)
      if (early && !deps.decided.has(input.tool_use_id) && input.hook_event_name === "PostToolUse")
        deps.onSelfApproved?.(early)
      deps.verdicts?.delete(input.tool_use_id)
      // D-007: a locked test changed with a person's approval is pinned again as it now is, and that is recorded.
      const cwd = typeof input.cwd === "string" && input.cwd !== "" ? input.cwd : deps.cwd
      const locked = deps.lockedCalls?.get(input.tool_use_id)
      if (input.hook_event_name === "PostToolUse" && locked && deps.locks) {
        deps.lockedCalls?.delete(input.tool_use_id)
        await deps.locks.repin(cwd, locked).catch(() => undefined)
        await deps.audit.record({
          session: deps.sessionId,
          event: "test_lock_repinned",
          channel: "host",
          tool: input.tool_name,
          toolUseId: input.tool_use_id,
          cwd,
          input: { files: locked },
          verdict: {
            outcome: "allow",
            ruleId: LOCKED_TEST_RULE,
            reason: "A locked test was changed with your approval, so it is locked as it now is.",
            risk: 0,
            decidedBy: "rules",
            policyHash: deps.policy()?.hash ?? "none",
          },
          latencyMs: 0,
        })
      }
      // D-059: so is an instruction file a person approved changing, and that is recorded.
      const instructed = deps.instructionCalls?.get(input.tool_use_id)
      if (input.hook_event_name === "PostToolUse" && instructed && deps.instructions) {
        deps.instructionCalls?.delete(input.tool_use_id)
        // REV-015 L2: a re-pin that failed (its pins did not verify) is recorded as failed, never as done; the change is
        // then shown for review at the next start, as any unpinned change is.
        const failed = await deps.instructions.repin(cwd, instructed).then(
          () => undefined,
          (e: Error) => e.message,
        )
        await deps.audit.record({
          session: deps.sessionId,
          event: failed ? "instructions_repin_failed" : "instructions_repinned",
          channel: "host",
          tool: input.tool_name,
          toolUseId: input.tool_use_id,
          cwd,
          input: { files: instructed, ...(failed ? { why: failed.slice(0, 300) } : {}) },
          verdict: {
            outcome: failed ? "escalate" : "allow",
            ruleId: INSTRUCTIONS_RULE,
            reason: failed
              ? "What the project tells Claude was changed with your approval, but it could not be pinned again, so it will be shown for review."
              : "What the project tells Claude was changed with your approval, so it is pinned as it now is.",
            risk: 0,
            decidedBy: "rules",
            policyHash: deps.policy()?.hash ?? "none",
          },
          latencyMs: 0,
        })
      }
      if (deps.decided.has(input.tool_use_id)) return NO_DECISION
      await deps.audit.record({
        session: deps.sessionId,
        event: input.hook_event_name === "PostToolUse" ? "self_approved" : "self_approved_failed",
        channel: "host",
        tool: input.tool_name,
        toolUseId: input.tool_use_id,
        cwd: typeof input.cwd === "string" ? input.cwd : deps.cwd,
        input: asRecord(input.tool_input),
        verdict: { ...SELF_APPROVED, policyHash: deps.policy()?.hash ?? "none" },
        latencyMs: 0,
      })
    } catch (e) {
      deps.log(`post-tool audit failed (${(e as Error).name})`)
    }
    return NO_DECISION
  }
  return async (input, toolUseId, options) => {
    const out = await inner(input, toolUseId, options)
    const id = String((input as { tool_use_id?: unknown }).tool_use_id ?? "")
    const note = notes.get(id)
    const replaced = replacements.get(id)
    if (!note && !replaced) return out
    notes.delete(id)
    replacements.delete(id)
    // It decides nothing: it only adds to, or (D-061) cleans, what Claude reads with the call's result.
    return {
      hookSpecificOutput: {
        hookEventName: input.hook_event_name as "PostToolUse" | "PostToolUseFailure",
        ...(note ? { additionalContext: note } : {}),
        ...(replaced && input.hook_event_name === "PostToolUse"
          ? { updatedToolOutput: replaced }
          : {}),
      },
    }
  }
}

/** Notification, Stop and subagent events, passed on to the UI. They never decide anything. */
export function createEventHook(deps: SessionHookDeps): HookCallback {
  return async (input) => {
    try {
      switch (input.hook_event_name) {
        case "Notification":
          deps.onEvent("notification", {
            message: input.message,
            title: input.title,
            kind: input.notification_type,
          })
          break
        case "Stop":
          deps.onEvent("stop", {})
          break
        case "SubagentStart":
          deps.onEvent("subagent_start", asRecord(input))
          break
        case "SubagentStop":
          deps.onEvent("subagent_stop", asRecord(input))
          break
        default:
          break
      }
    } catch (e) {
      deps.log(`event hook failed (${(e as Error).name})`)
    }
    return NO_DECISION
  }
}
