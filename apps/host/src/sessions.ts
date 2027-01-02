import { breakerFindings } from "./adversary.js"
import { ensureMemoryDirs, memoryDirsFor } from "./memory-dir.js"
import { LINK_HABIT, saysYes } from "./links.js"
import { lockdownHint } from "./lockdown.js"
import { outputText } from "./iac-plans.js"
import { lockReason } from "./locks.js"
import { promotionFor, readEnvironments, PROMOTION_GATE_RULE, type PromotionVerdict } from "./promotion.js"
import { HANDOVER_HABIT } from "./handover.js"
import { dodText } from "./dod.js"
import { cleanLease, leaseFromPlan, type ScopeLease } from "./scope-lease.js"
import { noteCommit } from "./lineage.js"
import { fileOf, TEST_COMMAND } from "./failure-taxonomy.js"
import { checkLastCommit, readRules } from "./writing-rules.js"
import type { IntentCheck } from "./intent-drift.js"
import { adrContext, readAdrs } from "./adr.js"
import { fitnessCheck, fitnessWords, hasFitness } from "./fitness.js"
import { listFiles, mutantTaskPrompt, runMutation, testsFirstPrompt, type MutationExec, type Survivor } from "./mutation.js"
import type { VulnCommitGuard } from "./vuln-snapshot.js"
import type { EvidenceService } from "./evidence.js"
import type { SastCommitGuard } from "./sast.js"
import { GRANTABLE_TOOLS, UNTRUSTED_FILES, type RuleTerms } from "./provenance.js"
import type { ActionRequest, ActionResult } from "./codehouse-action.js"
import { checkActions } from "./project-actions.js"
import { checkWorktreeSetup, setUpWorktree } from "./worktree-setup.js"
import { StormBrake, stormLimit, type StormSetting } from "./storm-brake.js"
import { noteTrace } from "./agent-trace.js"
import { needsTwo } from "./two-person.js"
import { notesText, projectRootOf, taints } from "./scratchpad.js"
import { cacheInsight } from "./cache-insight.js"
import { CLAIM_WORDS, commandFor, findClaims, projectCommand, type ClaimKind, type ClaimOutcome } from "./claims.js"
import { freshSeed, seedEnv, seededCommand } from "./seeds.js"
import { CounterexamplePins } from "./counterexample-pins.js"
import type { TestLocks } from "./test-locks.js"
import { InstructionsChangedError, PinsUncheckedError, type InstructionPins } from "./instruction-pins.js"
import { afterJudge, type JudgeResult } from "./claim-judge.js"
import { wslNote } from "./wsl-projects.js"
import type { InjectionFinding } from "./injection-scan.js"
import type { HeavyJob } from "./memory-governor.js"
import { BYPASS_MAX_MINUTES, BYPASS_MAX_USD, type LimitBypass } from "./limit-pause.js"
import { EventEmitter } from "node:events"
import crypto from "node:crypto"
import os from "node:os"
import { aboveCap, capEffort, Effort, type Verdict } from "@gatehouse/shared"
import { execFile } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { bypassOwners, coverCounts } from "./bypass-groups.js"
import type { Options, Query, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk"
import {
  extremeAllowed,
  findProjectRoot,
  managedRefusal,
  modeAllowed,
  providerAllowed,
  redactString,
  type Policy,
  type PwshWorker,
  type PolicyEngine,
} from "@gatehouse/policy"
import { projectName, sanitiseEnv, uuidv7 } from "@gatehouse/shared"
import type { GatehouseConfig } from "@gatehouse/shared/node"
import { folderExample } from "@gatehouse/shared/node" // Mac fork
import { checkOrg, type AccountMonitor, type QueryFn } from "./account.js"
import { FLOOR_HOOK_TIMEOUT_S, type ApproverClient } from "./approver-client.js"
import type { Broker } from "./broker.js"
import { clamp, LEVEL_NAMES, rank, type AutonomyStore, type Level } from "./autonomy.js"
import { createCanUseTool, recheckEdited, type CanUseDeps } from "./canuse.js"
import { withSecrets, type SecretRequests } from "./secret-requests.js"
import type { CheckpointManager } from "./checkpoints.js"
import type { GrantUses } from "./grant-uses.js"
import {
  createEventHook,
  createFloorHook,
  createPostToolHook,
  type SessionHookDeps,
} from "./hooks.js"
import type { HostAudit } from "./hostaudit.js"
import type { HostKillSwitch } from "./kill.js"
import { pluginsWithMods } from "./marketplace.js"
import { forbiddenAgents, listAgents } from "./agents.js"
import { checkExtraDir } from "./extra-dirs.js"
import { inClaudeRange, rangeText } from "./claude-range.js"
import type { Worktrees } from "./worktrees.js"
import type { SessionLink } from "./about-session.js"
import { LoopGuard, LOOP_REPEATS, warnText } from "./loop-guard.js"
import { STUCK_MS, StuckWatch } from "./stuck-watch.js"
import {
  assertSafeOptions,
  isAllowedMode,
  isShadowSystemMessage,
  isShadowWarning,
  watchShadowWarning,
  outOfProcessServers,
  SafetyError,
  type SessionMode,
} from "./safety.js"
import type { UsageStore } from "./usage.js"
import { remoteNow } from "./remote-context.js"
import { LEVEL_RANK, LEVELS, REPORT_SECONDS, type Limiter, type ResourceLevel } from "./limits.js"
import { cpuSecondsOf } from "./energy.js"
import { decideElicitation } from "./elicitation.js"
import { readAgentsMd } from "./agents-md.js"
import { Provenance } from "./provenance.js"
import { MAIN_ACCOUNT, type Accounts } from "./accounts.js"
import {
  CARRY_ON_HOLD_MS, CARRY_ON_PROMPT, liveTasks,
  CarryOn,
  carryOnLimits,
  LIMIT_RESUME_PROMPT,
  RESUME_PROMPT,
  saysQueueEmpty,
  goalOk,
  goalPrompt,
  type CarryOnStatus,
} from "./carry-on.js"
import { planLimits, type PlanUsage } from "./plan-usage.js"
import { composeInstructions, type ProjectStore } from "./projects.js"
import type { ArtifactStore } from "./artifacts.js"
import type { MemoryStore } from "./memory.js"
import {
  closedByWindows,
  CRASH_RESUME_PROMPT,
  CrashRestarts,
  describeStop,
  isProcessCrash,
  SETTINGS_BACKOFF_MS,
  SETTINGS_TRIES,
  SETTINGS_WAIT_MS,
  settingsStillLoading,
} from "./crash.js"
import { withoutMacAppEnv } from "./env-mac.js" // Mac fork
import { withDirenvMac } from "./direnv-mac.js" // Mac fork

export class OrgGuardError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}
/** The folder for a new session cannot be used or made. */
export class SessionFolderError extends Error {}

/** B37: IT's signed policy could not be checked, so no session may start. */
/** E-100: a safety canary failed, so no session starts (the message names it and points to Doctor). */
export class CanaryFailedError extends Error {}

export class ManagedPolicyError extends Error {
  constructor(why: string) {
    super(
      `Your IT team's policy for Codehouse is on this computer but could not be checked (${why.replace(/^managed policy: /, "")}), so no session can start. Ask IT to put it right; nothing else needs doing here.`,
    )
  }
}

/** T-067: what the organisation's managed settings do not allow, said with who manages it. */
export class ManagedSettingError extends Error {}

/** C-015: this project's record caps what a session here may do; only you raise the cap, in Settings. */
export class AutonomyCapError extends Error {}

/** C-015: why a session cannot go higher, in words. */
export function capRefusal(project: string, cap: Level, store: AutonomyStore | undefined): string {
  const why = store?.caps()[project]?.reasons ?? []
  return `${project} is capped at ${LEVEL_NAMES[cap]}${why.length ? ` because ${why.join(" and ")}` : ""}. Raise it in Settings, Sessions, Autonomy, if you are sure.`
}

/** B09: as many sessions are open as Settings allows; another waits until one is closed. */
export class SessionLimitError extends Error {
  constructor(readonly limit: number) {
    super(
      `${limit} session${limit === 1 ? " is" : "s are"} open, the most Settings allows at once. Close one, or raise the limit in Settings, Sessions.`,
    )
  }
}

/** A chat stays in Plan mode: it can read and search, never change files or run commands. */
export class ChatModeError extends Error {
  constructor() {
    super(
      "A chat stays in Plan mode, so it never changes files or runs commands. Start a coding session for that.",
    )
  }
}

/**
 * Makes sure the project folder exists. A folder that is missing is created, with any parent folders it needs, so
 * a whole new path can be typed in. A relative path, a path that is a file, or a drive that is not there is
 * refused with a plain message (a missing folder otherwise shows up as a misleading "program failed to launch").
 */
export function ensureFolder(cwd: string, log: (line: string) => void = () => undefined): void {
  if (!path.isAbsolute(cwd))
    throw new SessionFolderError(
      `"${cwd}" is not a full folder path. Type the whole path, for example ${folderExample("my-project")}.`, // Mac fork
    )
  let stat: fs.Stats | undefined
  try {
    stat = fs.statSync(cwd)
  } catch {
    stat = undefined
  }
  if (stat) {
    if (!stat.isDirectory()) throw new SessionFolderError(`"${cwd}" is a file, not a folder.`)
    return
  }
  const root = path.parse(path.resolve(cwd)).root
  if (!fs.existsSync(root))
    throw new SessionFolderError(
      `The drive ${root} does not exist, so the folder cannot be created.`,
    )
  try {
    fs.mkdirSync(cwd, { recursive: true })
  } catch (e) {
    throw new SessionFolderError(
      `The folder "${cwd}" could not be created: ${(e as Error).message}`,
    )
  }
  log(`created the project folder ${cwd}`)
}

/** cwd, or cwd-2, cwd-3 and so on: the first that does not exist, or (unless emptyIsFree is false) is empty. */
export function freeFolder(cwd: string, emptyIsFree = true): string {
  const free = (p: string) => {
    if (!fs.existsSync(p)) return true
    if (!emptyIsFree) return false
    try {
      return fs.statSync(p).isDirectory() && fs.readdirSync(p).length === 0
    } catch {
      return false
    }
  }
  if (free(cwd)) return cwd
  for (let n = 2; n < 100; n++) if (free(`${cwd}-${n}`)) return `${cwd}-${n}`
  throw new SessionFolderError(
    `There are already 99 projects called ${path.basename(cwd)}. Choose another name.`,
  )
}

const sameFolder = (a: string, b: string) =>
  path
    .resolve(a)
    .replace(/[\\/]+$/, "")
    .toLowerCase() ===
  path
    .resolve(b)
    .replace(/[\\/]+$/, "")
    .toLowerCase()

/** git init, so checkpoints work from the first edit. A failure is logged; the project still starts. */
function gitInit(cwd: string, log: (line: string) => void): Promise<void> {
  return new Promise((resolve) =>
    execFile("git", ["init", "--quiet"], { cwd, windowsHide: true, timeout: 30_000 }, (e) => {
      if (e)
        log(`git init failed in ${cwd} (${e.message.split("\n")[0]}); checkpoints are off there`)
      resolve()
    }),
  )
}

export class KillSwitchEngagedError extends Error {
  constructor() {
    super("The kill switch is engaged. Re-arm it on the desktop before starting a session.")
  }
}

/** Owner, 9 Nov: a message to a session a limit paused; going on needs a bypass for this session. */
/** D-007: locked tests changed outside Codehouse; no session starts in the project until the owner accepts them. */
export class LockedTestsChangedError extends Error {
  constructor(readonly files: string[]) {
    super(
      `Locked tests were changed outside Codehouse since they were locked: ${files.slice(0, 5).join(", ")}${files.length > 5 ? ` and ${files.length - 5} more` : ""}. Look at the changes, then accept the new versions to start a session here.`,
    )
  }
}

/** D-059: a change outside Codehouse to what a project tells Claude, recorded (the files, never their words). */
async function recordInstructionsChanged(
  audit: HostAudit,
  session: string,
  cwd: string,
  project: string | undefined,
  files: string[],
): Promise<void> {
  await audit
    .record({
      session,
      event: "instructions_changed",
      channel: "host",
      tool: "instructions",
      cwd,
      ...(project ? { project } : {}),
      input: { files, by: "outside" },
      verdict: {
        outcome: "escalate",
        ruleId: "instructions-edit",
        reason: "What this project tells Claude changed outside Codehouse, so nothing starts until you approve the change.",
        risk: 80,
        decidedBy: "rules",
        policyHash: "",
      },
      latencyMs: 0,
    })
    .catch(() => false)
}

/**
 * N18: git settings for a session no one is watching. Git and Git Credential Manager fail at once instead of asking, and
 * an HTTPS transfer slower than 1 KB/s for 30 seconds stops. They only make git give up sooner; they open nothing.
 */
export const UNATTENDED_GIT_ENV: Record<string, string> = {
  GIT_TERMINAL_PROMPT: "0",
  GCM_INTERACTIVE: "never",
  GCM_GUI_PROMPT: "false",
  GIT_HTTP_LOW_SPEED_LIMIT: "1000",
  GIT_HTTP_LOW_SPEED_TIME: "30",
}

/** N1: a routine run in a folder that refuses unattended sessions met changed instructions: refused, not asked. */
async function recordUnattendedInstructions(audit: HostAudit, cwd: string, files: string[]): Promise<void> {
  await audit
    .record({
      session: "routine",
      event: "unattended_refused",
      channel: "host",
      tool: "instructions",
      cwd,
      input: { files, by: "outside" },
      verdict: {
        outcome: "deny",
        ruleId: "unattended-refuse",
        reason: "No one is watching this run (a routine started it), and what this project tells Claude changed outside Codehouse, so the run did not start. It would have asked: approve the change (instructions-edit).",
        risk: 80,
        decidedBy: "rules",
        policyHash: "",
      },
      latencyMs: 0,
    })
    .catch(() => false)
}

/** Why a session was paused, for the message that carries it on (review, 19 Dec). */
const PAUSE_WHY: Record<"spend" | "risk" | "heartbeat" | "phone" | "battery" | "storm" | "tripwire", string> = {
  spend: "because today's spending reached the most Settings allows",
  risk: "because its risk budget was spent",
  heartbeat: "because nobody had been seen at the computer for a while",
  phone: "from the phone",
  battery: "to save the battery",
  storm: "because it sent many requests in a short time",
  tripwire: "because it touched a decoy credential",
}

export class LimitPausedError extends Error {
  constructor(reason?: "spend" | "risk" | "heartbeat" | "phone" | "battery" | "storm" | "tripwire") {
    super(
      reason === "risk"
        ? "This session is paused: its risk budget is spent. Start it again from its pane when you have looked at what it did."
        : reason === "tripwire"
        ? "This session is paused: it touched a decoy credential Codehouse planted. Look at what it did before you start it again."
        : reason === "storm"
        ? "This session is paused: it sent you many requests in a short time. Start it again from its pane when you have looked at what it asked."
        : reason === "heartbeat"
          ? "This session is paused: nothing was heard from you within its dead-man time. Start it again from its pane when you have looked at what it did."
          : reason === "battery"
          ? "This session is paused: the computer is on battery, and Settings pauses Max approval on battery or the battery is low. It starts again by itself on mains power, or start it from its pane."
          : reason === "phone"
          ? "This session is paused: you paused its project from the phone. Start it again from its pane on the computer."
          : reason === "spend"
          ? "This session is paused: today's spending reached the most Settings allows a day. Bypass the limits for this session, with a time or a most it may spend, to keep going."
          : "This session is paused at the plan limit set in Settings. Bypass the limits for this session, with a time or a most it may spend, to keep going.",
    )
  }
}

/** /loop: the most runs of a repeating prompt unless you say, the most you may set, and the wait when it is busy. */
export const REPEAT_MAX = 20
const REPEAT_LIMIT = 100
const REPEAT_RETRY_MS = 30_000

/** Why a repeating prompt cannot be set as asked, or nothing. */
export function repeatProblem(spec: { prompt: string; everySeconds: number; max?: number }): string | undefined {
  if (!spec.prompt.trim() || spec.prompt.length > 8000) return "Give the prompt to repeat, up to 8,000 characters."
  if (!Number.isInteger(spec.everySeconds) || spec.everySeconds < 60 || spec.everySeconds > 86_400) return "Repeat it every 1 minute to 24 hours."
  if (spec.max !== undefined && (!Number.isInteger(spec.max) || spec.max < 1 || spec.max > REPEAT_LIMIT)) return `It can run 1 to ${REPEAT_LIMIT} times.`
  return undefined
}

/** /tasks: a background task that ended. */
export interface FinishedTask {
  id: string
  description: string
  status: "completed" | "failed" | "stopped"
  endedAt: string
  type?: string
  summary?: string
  outputFile?: string
}
/**
 * FI-197, REV-070 H1: how far a soft pause at a limit may go before it becomes a hard one: $5 spent past the limit (as
 * each turn's cost comes in), or 15 minutes.
 */
export const SOFT_PAUSE_MAX_OVER_USD = 5
export const SOFT_PAUSE_MAX_MS = 15 * 60_000
const FINISHED_TASKS = 10
const TASK_OUTPUT_BYTES = 8 * 1024

/** Claude Code's task type in a word: shell, subagent, monitor, workflow or MCP task. */
export function taskTypeOf(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw) return undefined
  if (/monitor/i.test(raw)) return "monitor"
  if (/bash|shell/i.test(raw)) return "shell"
  if (/agent/i.test(raw)) return "subagent"
  if (/workflow/i.test(raw)) return "workflow"
  if (/mcp/i.test(raw)) return "MCP task"
  return raw.slice(0, 30)
}

/** A task's output file: Claude Code's own (its tasks folder in a claude- folder of the temporary folder), named for the task, followed through links. */
export function isTaskOutputFile(file: string, taskId: string): boolean {
  if (!/^[\w-]{1,100}$/.test(taskId) || path.basename(file) !== `${taskId}.output`) return false
  try {
    const real = fs.realpathSync(file)
    const roots = [os.tmpdir(), "/tmp", "/private/tmp"].flatMap((r) => {
      try {
        return [fs.realpathSync(r)]
      } catch {
        return []
      }
    })
    // Claude Code's own: <tmp>/claude-<user>/.../tasks/<id>.output.
    const root = roots.find((r) => real.startsWith(r + path.sep))
    if (!root || path.basename(path.dirname(real)) !== "tasks") return false
    return /^claude-/.test(path.relative(root, real).split(path.sep)[0] ?? "")
  } catch {
    return false
  }
}

export type SessionState = "starting" | "idle" | "running" | "waiting" | "error" | "ended"

export interface SessionInfo {
  /** N35: how Everworld HQ manages it (ws-protocol SessionInfo.hq). */
  hq?: "programme" | "worker" | "hq" | "acquired"
  /** N35: the founder's unlock for typing into an HQ-managed session lasts until then. */
  hqUnlockedUntil?: string
  id: string
  cwd: string
  project: string
  /** Absent for a coding session. */
  kind?: "code" | "chat"
  model?: string
  mode: SessionMode
  effort?: Effort
  /** Fast mode, switched on for this session (/fast). Absent: off. */
  fast?: boolean
  /** /add-dir: the folders you added to this session. */
  extraDirs?: string[]
  /** /loop: the prompt you set to repeat, how often, how many runs so far and at most, and when the next is due. */
  repeat?: { prompt: string; everySeconds: number; done: number; max: number; nextAt: string }
  /** What Claude Code last said of fast mode: on, off or cooling down after a rate limit. */
  fastState?: "off" | "cooldown" | "on"
  /** Why fast mode cannot serve now, as Claude Code said it. */
  fastUnavailable?: string
  extreme?: boolean
  extremeMax?: boolean
  /** Owner, 27 Dec (R-278): a routine started it, so no one is watching it. */
  unattended?: boolean
  state: SessionState
  sdkSessionId?: string
  pendingApprovals: number
  createdAt: string
  activeAt?: string
  error?: string
  /** Yours: a title, a pin, archived. */
  title?: string
  pinned?: boolean
  archived?: boolean
  /** The project it is grouped under in the sidebar. */
  group?: string
  /** The most effort Settings allows (B18). Absent: no cap. */
  effortCap?: Effort
  /** B25: the check Extreme approval carries on until. */
  goal?: string
  /** D-023: the paths and commands the session may use by itself in Auto and Accept edits. */
  lease?: ScopeLease
  /** D-040: a model on this computer found the work may have drifted from the goal. */
  intentDrift?: { at: string; reason: string }
  /** D-036: the session is writing its tests first, and they are not approved yet. */
  testsFirst?: boolean
  /** C-015: the most this project's record allows a session here; absent when there is no cap. */
  autonomyCap?: "plan" | "default" | "acceptEdits" | "auto"
  /** D-037: the assumptions Claude declared, until you verify them. */
  assumptions?: Array<{ id: string; text: string; check?: string; at: string; verified?: boolean }>
  /** The Claude Code conversation this one carries on from: the screen shows what was said there. */
  historyFrom?: string
  /**
   * Brought back after Codehouse restarted or updated, after you force-stopped it, or after its Claude Code crashed, and
   * whether a turn was cut off.
   */
  restarted?: { wasRunning: boolean; forced?: boolean; crashed?: boolean; addedDir?: string }
  /** Owner, 17 Dec: its Claude Code was closed by Windows (restarting or shutting down), not failed: brought back. */
  closedByWindows?: { wasRunning: boolean }
  /** What is still working in the background after the turn ended, by description. */
  background?: string[]
  /** O21: the same work with when each began. */
  backgroundTasks?: Array<{ id: string; description: string; startedAt: string; type?: string; progress?: string }>
  /** /tasks: the background tasks that ended in this session, newest last. */
  finishedTasks?: Array<Omit<FinishedTask, "outputFile"> & { output?: true }>
  /** C-004: suspended to free memory; Start again brings it back on the same conversation. */
  suspended?: boolean
  /** D-001: how many weakenings of the tests Extreme approval approved in this session. */
  testsWeakened?: number
  /** D-018: what is left of the session's risk budget; absent when it has none. */
  riskBudget?: number
  /** D-025: the dead-man timer, when on. */
  deadman?: { minutes: number; lastHeardFrom: string }
  /** D-009: claims that the work is done, as checked, newest last. */
  claims?: Array<{ kind: string; quote: string; outcome: "verified" | "contradicted" | "unverified"; why: string; command?: string; seed?: number; runs?: Array<{ seed: number; passed: boolean }>; flaky?: boolean; dod?: { met: number; total: number; unmet: string[] } }>
  /** D-008: counterexamples found by the session's test runs, offered to pin as locked regression tests. */
  counterexamples?: Array<{ id: string; framework: string; example: string; writesItself: boolean; test?: string }>
  /** Extreme approval carrying on by itself: turns and spend since your last message, and why it stopped. */
  carryOn?: CarryOnStatus
  /** How much of this computer the session may use. Absent where Codehouse cannot limit it. */
  resources?: ResourceLevel
  /** Which signed-in account it runs on. Absent for the main one. */
  account?: string
  /** You asked to compact while a turn ran: it compacts when the turn ends. */
  compactPending?: boolean
  /** The chat project this chat belongs to. */
  chatProject?: string
  /** The instructions given for this session alone. */
  instructions?: string
  /** A research chat (W1-10). */
  research?: boolean
  /** B39: one run of a plugin's evaluation. */
  evaluation?: { plugin: string; with: boolean }
  /** Runs on a model on this computer, not Claude (ADR 0011). */
  local?: boolean
  /** Where its words go: "On this computer", or a provider through your gateway (ADR 0010). */
  localLabel?: string
  /** D-059: what the project tells Claude changed outside Codehouse and waits for your review. */
  instructionsChanged?: boolean
  /** D-061: results that looked like prompt injection, newest last. */
  flagged?: Array<{ tool: string; at: string; findings: Array<{ kind: string; sample: string }> }>
  /** A fork from a point: its earlier conversation is shown up to this message only. */
  historyUntil?: string
  /** The session it replaced in its pane (Retry and Edit), so Chat keeps both as branches of one conversation. */
  replaces?: string
  /** CH-07: carried on here from an imported claude.ai chat, so it says it is not synced back. */
  forkOf?: { conversation: string; message: string }
  /** Works in a git worktree Codehouse made for it (B10): its branch, and the repository it came from. */
  worktree?: { branch: string; repo: string }
  /** Owner, 9 Nov: your bypass of the limits for this session, while it lasts. */
  bypass?: { since: string; until?: string; maxUsd?: number; spentUsd: number; covers?: number }
  /** Paused at the plan's 5-hour limit: starts again when it resets, or when you start it. FI-197: soft while its
   *  background work finishes. */
  paused?: { until?: string; percent: number; wasRunning: boolean; reason?: "spend" | "risk" | "heartbeat" | "phone" | "battery" | "storm" | "tripwire"; soft?: boolean }
}

export interface SessionEvents {
  message: [SDKMessage]
  state: [SessionInfo]
  event: [
    {
      type:
        | "notification"
        | "stop"
        | "subagent_start"
        | "subagent_stop"
        | "decision"
        | "interrupted"
        | "paused"
        | "resumed"
        | "carry_on"
        | "carry_on_end"
        | "carry_on_waiting"
        | "link_created"
        | "linked_message"
        | "link_waiting"
        | "repeat_run"
        | "repeat_end"
        | "load"
        | "queue_empty"
        | "stuck"
        | "bypass_ended"
        | "tests_weakened"
        | "heldout_result"
        | "counterexample_pinned"
        | "claim_checked"
        | "remember_refused"
        | "risk_budget_exhausted"
        | "storm_paused"
        | "tripwire_tripped"
        | "thrash_warned"
        | "injection_flagged"
        | "thrash_paused"
        | "instructions_changed"
        | "heartbeat_missed"
        | "merge_conflict_ahead"
        | "branch_behind"
        | "task_suggested"
        | "project_note"
        | "cost_anomaly"
        | "writing_flagged"
        | "commit_noted"
        | "mutant_task_started"
        | "intent_drift"
        | "mutant_rechecked"
        | "handed_prompt"
        | "breaker_findings"
        // E-012: what setting up a new worktree did.
        | "worktree_setup"
        // E-048: the turn you asked to hear about ended.
        | "watch_done"
      data: Record<string, unknown>
    },
  ]
  /** Its Claude Code process crashed (not a stop Codehouse made), and whether it was working then. */
  crashed: [{ wasRunning: boolean; message: string }]
  /** Owner, 18 Dec: Claude Code was still loading the organisation's settings; your message, to ask again. */
  settingsLoading: [{ text: string | undefined; wasRunning: boolean }]
  /** You sent a message. For the Host only (Chat's store, CH-03): it goes to no screen and no phone. */
  prompted: [string]
}

/**
 * The longest a session may take to start. Seen on this laptop (31 Oct): 40 s to 2 min 43 s each when several came
 * back together, so five minutes is past any slow start and short of a start that is never going to finish.
 */
export const START_TIMEOUT_MS = 300_000


export interface SessionDeps {
  /** R-473: the waits before a start Claude Code refused while loading the organisation's settings is tried again (tests). */
  settingsBackoffMs?: readonly number[]
  /** ADR 0086: secret exceptions: claimed and hashed when you approve a use, the output masked, each use recorded. */
  secretExceptions?: import("./secret-exceptions-service.js").SecretExceptionsService
  queryFn: QueryFn
  /** G37: the debugger; a closed session's program is stopped. */
  debugger?: { release(sessionId: string): void }
  /** G26: the outgoing-connection proxy, when on: the variables that point a session at it, with its own token. */
  egress?: { envFor(sessionId: string): Promise<Record<string, string> | undefined>; release(sessionId: string): void }
  /** O59: what secret-in-commit held in each repository, and findings the owner allowed once. */
  secretHolds?: import("./secret-holds.js").SecretHolds
  /** E-034: the projects' shared notes. */
  scratchpad?: import("./scratchpad.js").Scratchpad
  /** E-018: the planted decoy credentials, and the tripwire on them. */
  honeytokens?: import("./honeytokens.js").Honeytokens
  /** Your title, pin and archive for a Claude Code session id. Absent where they are not kept. */
  sessionMeta?: (sdkSessionId: string | undefined) => {
    title?: string
    pinned?: boolean
    archived?: boolean
    group?: string
  }
  /** B37: why IT's signed policy could not be checked, if it could not; then no session starts. */
  managedPolicyProblem?: () => string | undefined
  /** E-100: why the invariant canaries refuse new sessions (one failed at start or at the daily run), or undefined. */
  canaryProblem?: () => string | undefined
  /** E-089: the resource level a new session starts with when none is chosen (lower on battery). Absent: high. */
  defaultResources?: () => ResourceLevel | undefined
  /** E-096: Codehouse is in safe mode, so no warm chat is started. */
  safeMode?: () => boolean
  /** Owner, 27 Dec (R-278): whether your rules refuse, in this folder, what would ask in a session no one is watching. */
  refusesUnattended?: (cwd: string) => boolean
  /** E-096: plugins switched off in each session started now (in safe mode, every installed one). */
  pluginsOff?: () => string[]
  /** C-004: refuses a new session or chat while this computer's memory is committed over the point in Settings. */
  governor?: { admit(what: HeavyJob, detail?: Record<string, unknown>): Promise<void> }
  /** What a Claude Code session last ran with (model, effort, mode, resources), so Resume starts it the same way. */
  resumeSettings?: (sdkSessionId: string) => {
    model?: string
    effort?: string
    mode?: SessionMode
    extreme?: boolean
    resources?: ResourceLevel
  }
  /** Where chats get their folders: %LOCALAPPDATA%\Gatehouse\chats. Absent where chats are not offered. */
  chatsDir?: string
  /** Runs each session inside a job object with its resource limits. Absent where that is not possible. */
  limiter?: Limiter
  /** The accounts signed in beside the main one. Absent where there is only the main one. */
  accounts?: Accounts
  /** The chat projects: their instructions and knowledge files. Absent where chats have none. */
  projects?: ProjectStore
  /** What chats remember. Absent where chats have no memory. */
  memory?: MemoryStore
  /**
   * Models on this computer (ADR 0011): checks the runtime and the model before a chat starts on one (throws with the
   * reason), and the query that runs it. Absent where other providers are off.
   */
  local?: {
    check: (model: string) => Promise<void>
    queryFn: (model: string, extra?: { runTests?: () => Promise<{ ok: boolean; output: string }> }) => QueryFn
    /** Where its chats send their words: "On this computer", or a provider through your gateway. */
    label?: () => string
  }
  /** E-029: who listens on a port now (Windows). */
  portHolder?: (port: number) => Promise<string | undefined>
  /** E-018: the infrastructure plans sessions have shown, for the applies that follow. */
  iacPlans?: import("./iac-plans.js").IacPlans
  /** E-050: the Host's lock table, and a session's name for a lock's reason. */
  sessionLocks?: import("./locks.js").LockTable
  sessionName?: (id: string) => string
  /** E-061: how the server judges a promotion with a session's evidence (set once the server is up). */
  promotionGate?: (sessionId: string, cwd: string, command: string) => Promise<PromotionVerdict | undefined>
  /** E-057: the project's definition of done for a session, when it has one. */
  dodFor?: (cwd: string, sessionId: string) => Promise<import("./dod.js").DodStatus | undefined>
  /** E-055: the last session's handover note for a folder, given to a new session once. */
  handoverFor?: (folder: string, sessionId: string) => string | undefined
  /** E-019: the signed price sheet, when there is one. */
  priceSheet?: () => import("./price-sheet.js").PriceSheet | undefined
  /** D-084: a breaker's test runs: the project's test command, as a Codehouse action in its worktree. */
  breakerTests?: (sessionId: string, cwd: string) => Promise<{ ok: boolean; output: string }>
  /** Free memory in bytes, for the warm chat; os.freemem when absent. */
  freeMemory?: () => number
  /** Keeps a chat's first message as its title, by its Claude Code id, so it is named the same after a restart. */
  nameChat?: (sdkSessionId: string, title: string) => Promise<unknown>
  /** What chats show in a sandbox. Absent where chats have no artifacts. */
  artifacts?: ArtifactStore
  /** How long a session may take to start before Codehouse stops waiting. START_TIMEOUT_MS when absent. */
  startTimeoutMs?: number
  config: () => GatehouseConfig
  policy: () => Policy | undefined
  engine: PolicyEngine
  pwsh: PwshWorker | undefined
  audit: HostAudit
  /** The worktrees Codehouse makes for sessions (B10). Absent where there are none (tests). */
  worktrees?: Worktrees
  broker: Broker
  approver: ApproverClient
  kill: HostKillSwitch
  /** N34: while Codehouse waits to restart for an update, the reason a new tool call is refused; otherwise undefined. */
  updateHold?: () => string | undefined
  /** N35: how Everworld HQ manages a session in this folder, by how it started (hq-managed.ts), or undefined. */
  hqKind?: (cwd: string, unattended: boolean) => "programme" | "worker" | "hq" | "acquired" | undefined
  /** N35 (R-450): until when the founder unlocked typing into this HQ-managed session (ISO), or undefined. */
  hqUnlockedUntil?: (sessionId: string) => string | undefined
  /** FI-197: the session whose bypass covers this one, or how many others this one's bypass covers. */
  bypassCover?: (sessionId: string) => { from?: string; covers?: number } | undefined
  /** FI-197: a bypass started or ended, so the sessions it covers show it (or stop showing it) at once. */
  onBypassChanged?: () => void
  usage: UsageStore
  /** E-063: the effort and billing log. */
  effort?: import("./effort-log.js").EffortLog
  /** E-090: CPU time by project, for the energy estimate. */
  energy?: import("./energy.js").EnergyLog
  /** E-069: the AI system register. */
  aiRegister?: import("./ai-register.js").AiRegister
  /** E-068: where each session's words went, and the region; and what D-094 saw a session reach. */
  residency?: import("./residency.js").ResidencyLog
  egressFor?: (sessionId: string) => Array<{ remote: string; why?: string; allowed: boolean }> | undefined
  checkpoints: CheckpointManager
  /** C-013: counts the uses of remembered rules that have a limit. */
  grants?: GrantUses
  /** C-015: each project's cap, from its record; lowered by itself, raised only by you. */
  autonomy?: AutonomyStore
  /** T-135: secrets you gave a session for one command. */
  secrets?: SecretRequests
  /** D-007: the locked tests. */
  locks?: TestLocks
  /** D-062: the local analysis of what a session's commit would add. */
  sast?: SastCommitGuard
  /** D-057: the vulnerability snapshot, for what a session's commit would add. */
  vulns?: VulnCommitGuard
  /** D-040: compares the goal with what Claude says it is doing, with a model on this computer. */
  intentCheck?: (goal: string, said: string) => Promise<IntentCheck>
  /** D-005: a mutant's test runs, as Codehouse actions. */
  mutationExec?: (sessionId: string) => MutationExec
  /** D-003: the change evidence packs. */
  evidence?: EvidenceService
  /** D-059: the pins of what each project tells Claude. */
  instructions?: InstructionPins
  /** D-025, tests only: how long a minute of the dead-man timer is, and how often it is looked at. */
  deadmanMinuteMs?: number
  deadmanLookMs?: number
  /** Section 6: runs a command as Codehouse's own action (D-009's claim checks). */
  codehouseAction?: (r: ActionRequest) => Promise<ActionResult>
  /** D-086: judges a passing done-claim for reward hacks; it can only flag or escalate. */
  judgeClaim?: (o: { cwd: string; claim: string }) => Promise<JudgeResult>
  account: AccountMonitor
  /** Owner, 9 Nov: one look at the limits now, so a bypass that has run out pauses the session at once. */
  limitCheck?: () => Promise<void>
  /** Builds the in-process Companion for a session. */
  companion: (s: {
    sessionId: string
    cwd: string
    kind?: "chat"
    chatProject?: string
    /** Ask about code: the code session this chat is about. */
    about?: SessionLink
  }) => Record<string, unknown>
  /** ADR 0088: this session's links and unread messages, for its Linked badge. */
  linkSummary?: (sessionId: string) => { links: number; unread: number } | undefined
  /** O39: a fresh in-process bridge to a server you built, by its name. Absent where there are none (tests). */
  builtBridge?: (name: string) => unknown
  /** Owner, 7 Dec: every server built in Codehouse, given to each session (running or not; a stopped one shows no tools). */
  builtNames?: () => string[]
  /** ADR 0088: what a linked-session tool call needs, for this session (links-service.ts gate). */
  linkGate?: (sessionId: string, toolName: string, input: Record<string, unknown>) => import("./links-service.js").LinkGateVerdict | undefined
  /** Ask about code: how the linked session stands and the latest of what was said in it, redacted. */
  aboutSaid?: (about: SessionLink) => Promise<string>
  managedDetected: () => Promise<boolean | undefined>
  localRulesPath?: string
  /** Tells the phone about a request that Extreme approval mode approved. */
  notifyAutoApproved?: (toolName: string, project: string) => void
  log: (line: string) => void
}

export interface StartSessionOptions {
  cwd: string
  /** E-046: the role this session plays on a team, an overlay that can only restrict. */
  role?: import("./roles.js").Role
  model?: string
  mode?: SessionMode
  effort?: Effort
  /** Fast mode, kept when a session restarts. A new session starts with it off, as Claude Code's does. */
  fast?: boolean
  /** /add-dir: folders you added to this session, checked when added (extra-dirs.ts), kept when it restarts. */
  extraDirs?: string[]
  extreme?: boolean
  /** O36: Extreme max approval rather than Rules-based. */
  extremeMax?: boolean
  /** Owner, 27 Dec (R-278): no one is watching it (a routine started it); see SessionDeps.refusesUnattended. */
  unattended?: boolean
  /** FI-197: the session that started this one (start_session), whose bypass of the limits covers it. */
  startedBy?: string
  resume?: string
  fork?: boolean
  /** A new project in the projects folder: the folder must be new (a number is added if the name is taken). */
  freshFolder?: boolean
  /** A chat, not a coding session: it gets a folder of its own under the data folder, named from title. */
  kind?: "code" | "chat"
  /** The first thing said in a chat, which names its folder. */
  title?: string
  /** A chat project: its instructions and knowledge files go with this chat. */
  chatProject?: string
  /** Instructions for this one session, added to the global and project ones. */
  instructions?: string
  /** A research chat (W1-10): it is given the research instruction. Ignored for a coding session. */
  research?: boolean
  /** Ask about code (owner, 6 Nov): a chat about this code session, by its id; the manager looks it up. */
  aboutId?: string
  /** The code session this chat is about, as looked up (or as it was, when a chat comes back after a restart). */
  about?: SessionLink
  /**
   * Brought back after Codehouse restarted: the same id, so the screen finds its panes again, and its original start
   * time. A chat keeps its folder.
   */
  restore?: {
    id: string
    createdAt: string
    wasRunning: boolean
    forced?: boolean
    /** Started again because its Claude Code crashed while it was working. */
    crashed?: boolean
    /** /add-dir: started again on the same conversation to add this folder. */
    addedDir?: string
    /** It was paused at the plan limit when Codehouse closed: it comes back still paused, until the limit resets. */
    paused?: NonNullable<SessionInfo["paused"]>
    /** C-004: you started again a session suspended to free memory, so the memory governor is asked first. */
    wake?: boolean
    /** Review, 19 Dec (Host 7): the run's turns and spend so far, so carrying on goes on counting from them. */
    carry?: { turns: number; spentUsd: number }
    /** Owner, 18 Dec: started again because Claude Code was still loading the organisation's settings; asked again. */
    ask?: string
  }
  /** How much of this computer it may use; High (no limits) when not given. */
  resources?: ResourceLevel
  /** The account to run it on; the main one when not given. */
  account?: string
  /** A chat with a model on this computer instead of Claude (ADR 0011). */
  localModel?: string
  /** D-084: this session is the breaker of an adversarial pair, trying to break the named session's change. */
  breaker?: { of: string }
  /** E-072: a tutor session: edits to files that are not tests are denied, and the agent gives hints. */
  tutor?: boolean
  /** With resume and fork: carry on from this message (its uuid), for Retry and Edit. */
  resumeAt?: string
  /** The session this one replaces in its pane (Retry and Edit). */
  replaces?: string
  /** CH-07: carried on from an imported chat, at this message of it. */
  forkOf?: { conversation: string; message: string }
  /** Start in a new git worktree of the repository cwd is in, from this base (its current commit when absent). */
  worktree?: { base?: string; about?: string }
  /** The worktree it works in, once made (set by the manager, not the screen). */
  inWorktree?: { branch: string; repo: string }
  /**
   * B39: a run of a plugin's evaluation. Without it, the plugin is turned off for this session alone (inline settings
   * may only turn things off); with it, the plugin runs as installed.
   */
  evaluation?: { plugin: string; with: boolean }
  /** D-074: the most this session may spend, in US dollars (the SDK's maxBudgetUsd); a behaviour check's cap. */
  maxBudgetUsd?: number
}

/**
 * Claude's instructions in a chat (owner, 31 Oct, screenshot d3b9c0): a plain conversation with Claude, not a coding
 * session, so this replaces the coding preset altogether. A chat folder is outside your workspace folders and the
 * session is in Plan mode, so nothing can change; this keeps it talking and looking things up.
 */
export const CHAT_PROMPT =
  "You are Claude, made by Anthropic, in a conversation with someone using Codehouse on their Windows computer. This is a chat, not a coding session. Answer in plain, warm, clear language. Look things up on the web when that would help, and say where the information came from. You can read files in your working folder: what the person attaches (mentioned as @ and a path, kept in .codehouse/attachments) and a project's knowledge files. Read a file before answering about it. To show data as a chart or table, make an artifact from it (an svg picture or an html page). You cannot change files or run commands here; if someone wants something built or changed, suggest they start a coding session for it."

/**
 * The built-in tools a chat has: the web, and reading (W1-11: attachments and a project's knowledge files are in its own
 * folder). Nothing that changes a file or runs a command exists in a chat at all.
 */
export const CHAT_TOOLS = ["WebSearch", "WebFetch", "Read", "Glob", "Grep"]

/** The chat's instructions with today's date, which the coding preset would have given Claude. */
export const chatPrompt = (now: Date = new Date()): string =>
  `${CHAT_PROMPT} Today's date is ${now.toISOString().slice(0, 10)}.`

/** T-049: how a prompt names another session as context. */
export const LINK_MARK = /\[\[session:([A-Za-z0-9_-]{1,100})\]\]/g

/** A prompt stream the Host pushes user messages into. It makes interrupt, mode and model changes possible. */
class InputQueue implements AsyncIterable<SDKUserMessage> {
  #items: SDKUserMessage[] = []
  #waiting: ((r: IteratorResult<SDKUserMessage>) => void) | undefined
  #closed = false

  push(text: string): void {
    const msg: SDKUserMessage = {
      type: "user",
      message: { role: "user", content: text },
      parent_tool_use_id: null,
    }
    if (this.#waiting) {
      const w = this.#waiting
      this.#waiting = undefined
      w({ value: msg, done: false })
    } else this.#items.push(msg)
  }

  end(): void {
    this.#closed = true
    this.#waiting?.({ value: undefined, done: true })
    this.#waiting = undefined
  }

  [Symbol.asyncIterator](): AsyncIterator<SDKUserMessage> {
    return {
      next: () => {
        const item = this.#items.shift()
        if (item) return Promise.resolve({ value: item, done: false })
        if (this.#closed) return Promise.resolve({ value: undefined, done: true })
        return new Promise((resolve) => (this.#waiting = resolve))
      },
    }
  }
}

/** How a written file is remembered: its full path, resolved against the session folder, in lower case. */
export const writtenKey = (file: string, cwd: string): string =>
  path.resolve(cwd, file).toLowerCase()

export class Session extends EventEmitter<SessionEvents> {
  #memoryGiven: Array<{ id: string; scope: string; topic: string; text: string }> = []
  readonly id: string
  readonly cwd: string
  readonly project: string
  readonly createdAt: string
  /** O35: when the state last changed, for ordering the session strip by activity. */
  #activeAt: string
  readonly #deps: SessionDeps
  readonly #input = new InputQueue()
  readonly #decided = new Set<string>()
  /** The files this session wrote or edited, by full path in lower case, while Codehouse runs. */
  readonly #written = new Set<string>()
  /** G19: the same failure again and again, with nothing changed in between. */
  readonly #loop = new LoopGuard()
  /** O16: a turn with nothing from Claude for two minutes, and nothing waiting for you, is said to be possibly stuck. */
  readonly #stuck = new StuckWatch({
    waiting: () => this.#deps.broker.countFor(this.id) > 0,
    onStuck: () => this.emit("event", { type: "stuck", data: { minutes: STUCK_MS / 60_000 } }),
  })
  /** The Approver's verdicts from the PreToolUse hook (Auto and Accept edits), by toolUseID, for canUseTool. */
  readonly #verdicts = new Map<string, Verdict>()
  /** REV-021 R1: calls the floor hook could not finish checking, by toolUseID; canUseTool never allows them. */
  readonly #unchecked = new Map<string, string>()
  /** Background tasks still working (subagents, shell commands), by task id, from Claude Code's own list. */
  /** O21: each task's description and when it began, for how long it has run. */
  readonly #background = new Map<string, { description: string; startedAt: number; type?: string; progress?: string }>()
  /** /tasks: the background tasks that ended, newest last, at most FINISHED_TASKS. */
  readonly #finished: FinishedTask[] = []
  /** Extreme approval's run of automatic turns since your last message. */
  readonly #carry = new CarryOn(() => carryOnLimits(this.#deps.config().extremeCarryOn))
  /** The session's total cost after its last turn, so a run counts only what it spends. */
  #lastCost = 0
  #lastResult = ""
  /** Owner, 18 Dec: your last message while no result has answered it, to ask again if Claude Code was not ready. */
  #unanswered: string | undefined
  /** You asked to compact while a turn ran: it compacts when the turn ends. */
  #compactAfterTurn = false
  /** Paused at the plan limit: nothing carries on by itself until it starts again. */
  #paused: SessionInfo["paused"]
  /** E-019: each turn's cache figures, for how much of its input the prompt cache served (the last 500 turns). */
  #cacheTurns: import("./cache-insight.js").TurnCache[] = []
  #turnStartedAt: number | undefined
  #instructionsChanged = false
  /** E-017: requests to you counted, to pause a session that sends a storm of them. */
  #storm = new StormBrake({ limit: () => stormLimit((this.#deps.config() as { stormBrake?: StormSetting }).stormBrake) })
  /**
   * Owner, 9 Nov: your bypass of the limits for this session, with a time, a spending limit or both. Kept only while
   * the Host runs: after a restart the limits in Settings apply again.
   */
  #bypass: { since: number; until?: number; maxUsd?: number; costAtStart: number } | undefined
  #bypassTimer: NodeJS.Timeout | undefined
  /** D-001: weakenings of the tests Extreme approval approved in this session, which it says. */
  #testsWeakened = 0
  /** D-008: the counterexamples this session's test runs found, to pin as locked regression tests. */
  get #pins(): CounterexamplePins {
    this.#pinsValue ??= new CounterexamplePins({
      sessionId: this.id,
      cwd: this.cwd,
      project: this.project,
      audit: this.#deps.audit,
      ...(this.#deps.locks ? { locks: this.#deps.locks } : {}),
      prompt: (text) => this.prompt(text),
    })
    return this.#pinsValue
  }
  #pinsValue: CounterexamplePins | undefined

  /** D-008: pins one of the counterexamples (the owner chose Pin on the desktop). */
  async pinCounterexample(id: string): Promise<{ file: string; by: string }> {
    const r = await this.#pins.pin(id)
    this.emit("event", { type: "counterexample_pinned", data: { file: r.file, by: r.by } })
    this.emit("state", this.info())
    return r
  }

  /** D-015: why a rule must not be remembered from this session, or undefined. */
  untrustedMention(rule: RuleTerms): string | undefined {
    return this.#provenance.mentions(rule, this.cwd)
  }

  /** E-052: the final words of the last turn that finished. */
  lastResult(): string {
    return this.#lastResult
  }

  /**
   * T-120: text from outside that reaches the session in its prompt (a request that started a routine): counted as
   * read from outside, so a network call carrying one of its values asks (D-016), and after injection every one does.
   */
  readFromOutside(text: string, source: string, injection: boolean): void {
    if (!text) return
    this.#provenance.add(text, source)
    if (injection) this.#provenance.raise(source)
  }

  /** E-052: what this session read from outside, for a result it hands back. */
  taint(): "injection" | "untrusted" | "none" {
    return this.#provenance.sessionTaint()
  }

  dismissCounterexample(id: string): void {
    this.#pins.dismiss(id)
    this.emit("state", this.info())
  }

  /** D-018: what is left of the session's risk budget, or undefined when there is none (the default). */
  #budget: number | undefined
  /** D-025: the dead-man timer, off unless you set it: how often you must be heard from, and when you last were. */
  #deadman: { minutes: number; last: number } | undefined
  #deadmanTimer: NodeJS.Timeout | undefined

  /**
   * D-025: in Extreme approval, a session with the timer on wants a sign of you every so many minutes: anything you do
   * on the desktop or sign on the phone, or "I'm still here" on the phone. Without one it pauses until you start it.
   */
  async setDeadman(minutes: number | null): Promise<void> {
    clearInterval(this.#deadmanTimer)
    this.#deadmanTimer = undefined
    this.#deadman = minutes === null ? undefined : { minutes: Math.min(Math.max(Math.round(minutes), 1), 240), last: Date.now() }
    await this.#auditLimit(
      "deadman_set",
      "dead-man",
      minutes === null ? { off: true } : { minutes: this.#deadman!.minutes },
      minutes === null ? "You turned the dead-man timer off for this session." : `You set a dead-man timer of ${this.#deadman!.minutes} minutes on this session.`,
      "human-desktop",
    )
    if (this.#deadman) {
      this.#deadmanTimer = setInterval(() => void this.#deadmanLook(), this.#deps.deadmanLookMs ?? 5_000)
      this.#deadmanTimer.unref()
    }
    this.emit("state", this.info())
  }

  /** D-025: you were heard from. */
  heartbeat(): void {
    if (this.#deadman) this.#deadman.last = Date.now()
  }

  async #deadmanLook(): Promise<void> {
    const d = this.#deadman
    if (!d || !this.#extreme || this.#paused || !this.live) return
    const unit = this.#deps.deadmanMinuteMs ?? 60_000
    if (Date.now() - d.last < d.minutes * unit) return
    await this.#auditLimit(
      "extreme_heartbeat_missed",
      "dead-man",
      { minutes: d.minutes, lastHeardFrom: new Date(d.last).toISOString() },
      `Nothing was heard from you for ${d.minutes} minute${d.minutes === 1 ? "" : "s"}, so Codehouse paused this Extreme session.`,
      "rules",
    )
    this.emit("event", { type: "heartbeat_missed", data: { minutes: d.minutes } })
    await this.pause(0, undefined, "heartbeat")
  }

  /** E-018: a planted decoy was touched: the call was denied; recorded, told, and the session paused at once. */
  async #tripPause(tool: string, reason: string): Promise<void> {
    await this.#auditLimit("honeytoken_tripped", "honeytoken", { tool }, reason, "rules").catch((e: Error) =>
      this.#deps.log(`tripwire not recorded: ${e.message}`),
    )
    this.emit("event", { type: "tripwire_tripped", data: { tool, reason } })
    await this.pause(0, undefined, "tripwire").catch((e: Error) => this.#deps.log(`tripwire pause: ${e.message}`))
  }

  /** E-019: a turn's cache figures, from its result's own usage (not the session's running totals). */
  #noteCache(m: Record<string, unknown>): void {
    const u = (m.usage ?? {}) as Record<string, unknown>
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0)
    const endedAt = Date.now()
    const model = this.info().model
    this.#cacheTurns = [
      ...this.#cacheTurns,
      {
        startedAt: this.#turnStartedAt ?? endedAt,
        endedAt,
        ...(model ? { model } : {}),
        input: n(u.input_tokens),
        cacheRead: n(u.cache_read_input_tokens),
        cacheWrite: n(u.cache_creation_input_tokens),
        ...(this.#instructionsChanged ? { instructionsChanged: true } : {}),
      },
    ].slice(-500)
    this.#instructionsChanged = false
    this.#turnStartedAt = undefined
  }

  /** E-019: how much of this session's input the prompt cache served, and the turns that broke it. */
  cacheReport(prices?: readonly import("./model-pricing.js").ModelPrice[]): import("./cache-insight.js").CacheReport {
    return cacheInsight(this.#cacheTurns, prices)
  }

  /** E-017: the storm brake tripped this turn: recorded with what was asked, then the session waits for you. */
  async #stormPause(): Promise<void> {
    const s = this.#storm.take()
    if (!s) return
    await this.#auditLimit("storm_brake", "storm-brake", { count: s.count, minutes: s.minutes, kinds: s.kinds.slice(0, 10) }, s.words, "rules").catch(
      (e: Error) => this.#deps.log(`storm brake not recorded: ${e.message}`),
    )
    this.emit("event", { type: "storm_paused", data: { words: s.words, count: s.count, minutes: s.minutes, kinds: s.kinds.slice(0, 10) } })
    await this.pause(0, undefined, "storm").catch((e: Error) => this.#deps.log(`storm pause: ${e.message}`))
  }

  /** E-034: the project's notes as this session reads them; a note another session wrote while tainted taints this one. */
  scratchpadRead(): { text: string; isError?: boolean } {
    const pad = this.#deps.scratchpad
    if (!pad) return { text: "This session has no project notes.", isError: true }
    const notes = pad.read(projectRootOf(this.cwd))
    const text = notesText(notes, this.id)
    if (taints(notes, this.id)) this.#provenance.add(text, "the project's notes, written by a session that read untrusted content")
    return { text }
  }

  /** E-034: a note for the project, marked with this session's taint, recorded by its length and taint only. */
  async scratchpadNote(text: string): Promise<{ text: string; isError?: boolean }> {
    const pad = this.#deps.scratchpad
    if (!pad) return { text: "This session has no project notes.", isError: true }
    const taint = this.#provenance.sessionTaint()
    const note = await pad.add(projectRootOf(this.cwd), this.id, text, taint)
    if (!note) return { text: "Not added: the note is empty.", isError: true }
    await this.#auditLimit("project_note_added", "project-notes", { chars: note.text.length, taint }, "The session left a note for the project's other sessions.", "rules").catch(() => undefined)
    this.emit("event", { type: "project_note", data: { id: note.id } })
    return { text: "Added to the project's notes." }
  }

  /** E-031: side tasks this session suggested, kept for its cards (at most ten). */
  #suggested = 0

  /** E-031: a side task the session suggests: recorded by its title, and shown as a card. Nothing starts by itself. */
  async suggestTask(s: { title: string; prompt: string; why?: string }): Promise<{ text: string; isError?: boolean }> {
    if (this.#suggested >= 10) return { text: "Not suggested: ten are waiting already. Carry on with the task in hand." }
    this.#suggested++
    const id = `sug-${Date.now().toString(36)}-${this.#suggested}`
    await this.#auditLimit("task_suggested", "suggest-task", { title: s.title }, `The session suggested a side task for later: ${s.title}.`, "rules").catch(() => undefined)
    this.emit("event", { type: "task_suggested", data: { id, ...s } })
    return { text: "Suggested: the person sees it as a card to start later as a session of its own, or drop. Carry on with the task in hand." }
  }

  /** E-035: this session is spending at several times its project's usual rate; a notice only. */
  costAnomaly(line: string): void {
    this.emit("event", { type: "cost_anomaly", data: { line } })
  }

  /** E-024: this session's clean worktree branch is behind its base. */
  branchBehind(line: string): void {
    this.emit("event", { type: "branch_behind", data: { line } })
  }

  /** E-051: this session's branch would conflict with another's, or with its base, in these files. */
  conflictAhead(line: string, files: string[]): void {
    this.emit("event", { type: "merge_conflict_ahead", data: { line, files } })
  }

  /**
   * D-018, the risk budget (opt-in; Settings, Sessions): an allow given without a person, by Extreme approval or by
   * Claude Code in Auto or Accept edits, spends 1 point at Moderate risk and 3 at High. At zero a Manual-family session
   * drops to Manual and an Extreme one pauses until you start it again. Your own message fills it again.
   */
  async #spendRisk(risk: number, by: "extreme" | "self-approved"): Promise<void> {
    if (this.#budget === undefined || this.#budget <= 0) return
    const cost = risk >= 85 ? 3 : risk >= 70 ? 3 : risk >= 40 ? 1 : 0
    if (!cost) return
    this.#budget = Math.max(0, this.#budget - cost)
    this.emit("state", this.info())
    if (this.#budget > 0) return
    const extreme = this.#extreme
    await this.#auditLimit(
      "risk_budget_exhausted",
      "risk-budget",
      { by, extreme, mode: this.#mode },
      extreme
        ? "The session's risk budget is spent, so Max approval paused it."
        : "The session's risk budget is spent, so it went back to Manual: each call now asks you.",
      "rules",
    )
    this.emit("event", { type: "risk_budget_exhausted", data: { extreme, mode: this.#mode } })
    if (extreme) await this.pause(100, undefined, "risk")
    else if (this.#mode !== "default" && this.#mode !== "plan") await this.setMode("default")
  }

  /** D-018: the budget from Settings, filled again (a new session, or your own message). */
  #fillBudget(): void {
    const b = this.#deps.config().riskBudget
    this.#budget = b && !b.off && Number.isInteger(b.points) && b.points > 0 ? b.points : undefined
  }

  /** D-007: calls a person approved that touched locked tests, by toolUseID, so they are pinned again after. */
  readonly #lockedCalls = new Map<string, string[]>()
  /** D-059: the same for instruction files; and the change outside Codehouse last recorded, so it is recorded once. */
  readonly #instructionCalls = new Map<string, string[]>()
  /** D-061: results that looked like prompt injection, newest last, for the quarantine view. */
  #flagged: Array<{ tool: string; at: string; findings: InjectionFinding[] }> = []
  /** O56: its context's fullness as last read, and the pull requests it opened (gh pr create), newest last. */
  #contextPct: number | undefined
  #prs: Array<{ url: string; number: number }> = []
  #instructionsSeen: string | undefined

  /**
   * D-059: refuses when what the project tells Claude changed outside Codehouse since it was pinned, until the owner
   * approves the change on the desktop. Asked before each of your messages and each turn Extreme approval starts. A
   * chat reads no project's instructions. Pins that cannot be read count as changed.
   */
  async checkInstructions(): Promise<void> {
    if (this.#opts.kind === "chat" || !this.#deps.instructions) return
    const changed = await this.#deps.instructions.changedOutside(this.cwd).catch((e: unknown) => {
      // N1: could not check is not a change; the turn fails closed without a review for you to answer.
      if (e instanceof PinsUncheckedError) throw e
      return ["(the pins could not be read)"]
    })
    // N1 (Everworld, 29 Dec): in a run no one is watching, in a folder that refuses, a change is refused, not asked.
    if (changed.length && this.#opts.unattended === true && this.#deps.refusesUnattended?.(this.cwd) === true) {
      await recordUnattendedInstructions(this.#deps.audit, this.cwd, changed)
      throw new InstructionsChangedError(changed)
    }
    if (!changed.length) {
      if (this.#instructionsSeen !== undefined) {
        this.#instructionsSeen = undefined
        this.emit("state", this.info())
      }
      return
    }
    const key = changed.join("\n")
    if (this.#instructionsSeen !== key) {
      this.#instructionsSeen = key
      await recordInstructionsChanged(this.#deps.audit, this.id, this.cwd, this.project, changed)
      this.emit("event", { type: "instructions_changed", data: { files: changed } })
      // E-019: the next turn's cache break, if any, is put down to this.
      this.#instructionsChanged = true
      // The screen shows the change for review while this is set.
      this.emit("state", this.info())
    }
    throw new InstructionsChangedError(changed)
  }
  #resources: ResourceLevel = "high"
  /** O60: the level before the session raised its own for a heavy run (raise_resources), put back after it. */
  #raisedFrom: ResourceLevel | undefined
  readonly #account: string
  /** B25: the check Extreme approval carries on until, or none. */
  #goal: string | undefined
  /** B32: what this session read from outside, for the lifetime of its Claude Code. */
  readonly #provenance = new Provenance()
  /** Its job object's name, unique to this start, for changing the limits while it runs. */
  readonly #job = `Local\\Codehouse-${uuidv7()}`
  /** Tells the screen how a tool call was decided: the rule, its reason and who decided. Never the input. */
  readonly #tellDecision = (toolUseId: string, v: Verdict) => {
    try {
      this.emit("event", {
        type: "decision",
        data: {
          toolUseId,
          outcome: v.outcome,
          decidedBy: v.decidedBy,
          ruleId: v.ruleId,
          reason: v.reason,
          risk: v.risk,
        },
      })
    } catch {
      // A problem showing the decision never changes it.
    }
  }
  #q: Query | undefined
  /** The Companion as this session was given it, so setMcpServers can give it again. */
  #companionServers: Record<string, unknown> = {}
  /** O39: the servers you built that this session uses, by their bridge name. */
  readonly #built = new Map<string, unknown>()
  #state: SessionState = "starting"
  /** A chat's name until its title is kept: its first message. */
  #label: string | undefined
  /** Whether anything has been sent to Claude yet. */
  #said = false
  /** For a chat on a local runtime or gateway: where its words go, fixed when it starts. */
  readonly #localLabel: string | undefined
  #mode: SessionMode
  #model: string | undefined
  #effort: Effort | undefined
  #fast = false
  readonly #extraDirs: string[]
  /** Owner, 8 Dec: this session's own Claude Code memory folders, worked out once (memory-dir.ts). */
  #memoryDirs: string[] | undefined
  /** /loop: a prompt you set to repeat in this session, how often and how many times. */
  #repeat: { prompt: string; everyMs: number; max: number; done: number; nextAt: number; timer?: NodeJS.Timeout } | undefined
  #fastState: "off" | "cooldown" | "on" | undefined
  #fastUnavailable: string | undefined
  #extreme: boolean
  /** O36: Extreme max approval rather than Rules-based. */
  #extremeMax: boolean
  /** Owner, 13 Nov: the tools you allowed for the whole session on the desktop. */
  readonly #toolGrants = new Set<string>()
  #sdkSessionId: string | undefined
  #error: string | undefined
  #closedByWindows: { wasRunning: boolean } | undefined
  #running = false
  readonly #opts: StartSessionOptions
  readonly #onBrokerChange: () => void

  constructor(deps: SessionDeps, opts: StartSessionOptions) {
    super()
    this.#deps = deps
    this.#opts = opts
    this.id = opts.restore?.id ?? uuidv7()
    this.createdAt = opts.restore?.createdAt ?? new Date().toISOString()
    // A session brought back after a restart starts as old as it is, so what you work in next comes first.
    this.#activeAt = this.createdAt
    // Resuming carries on in the same conversation, unless it forks; the first message says for certain.
    this.#sdkSessionId = opts.resume !== undefined && opts.fork !== true ? opts.resume : undefined
    this.cwd = opts.cwd
    this.project = path.basename(findProjectRoot(opts.cwd))
    // D-018: the risk budget from Settings, if any.
    this.#fillBudget()
    this.#mode = opts.mode ?? "default"
    this.#model = opts.localModel ?? opts.model
    // No higher than the cap in Settings (B18); a model on this computer has no effort to set.
    this.#effort =
      opts.localModel !== undefined ? undefined : capEffort(opts.effort, deps.config().effortCap)
    this.#fast = opts.localModel === undefined && opts.fast === true
    this.#extraDirs = opts.kind === "chat" ? [] : [...(opts.extraDirs ?? [])]
    this.#extreme = opts.extreme === true
    // O45: Extreme approval is Max approval, whatever an older window or a saved session asked for.
    this.#extremeMax = opts.extreme === true
    // E-089: on battery, a new session starts lower unless you chose its level.
    this.#resources = opts.resources ?? deps.defaultResources?.() ?? "high"
    this.#account = opts.account ?? MAIN_ACCOUNT
    if (opts.kind === "chat" && opts.title) this.#label = chatTitle(opts.title)
    this.#localLabel = opts.localModel !== undefined ? deps.local?.label?.() : undefined
    this.#onBrokerChange = () => this.#refreshWaiting()
    deps.broker.on("created", this.#onBrokerChange)
    deps.broker.on("resolved", this.#onBrokerChange)
  }

  /** T-049: the sessions your own prompts named as context ([[session:id]]), which read_linked_session may read. */
  readonly #linked = new Set<string>()
  linked(): ReadonlySet<string> {
    return this.#linked
  }

  /** T-121: a session this one started, which it may read and wait for. */
  adopt(childId: string): void {
    if (childId !== this.id) this.#linked.add(childId)
  }

  /** Whether this session wrote or edited the file at this full path. */
  wrote(absPath: string): boolean {
    return this.#written.has(writtenKey(absPath, this.cwd))
  }

  /** C-015: this project's cap, Extreme approval (none) for a chat or with no store. */
  #autonomyCap(): Level {
    return this.#opts.kind === "chat" ? "extreme" : (this.#deps.autonomy?.capFor(this.project) ?? "extreme")
  }

  info(): SessionInfo {
    const cap = this.#autonomyCap()
    return {
      ...(cap !== "extreme" ? { autonomyCap: cap } : {}),
      ...(this.#watched ? { watched: true } : {}),
      ...((): { linked?: { links: number; unread: number } } => {
        // Owner, 9 Dec: the badge's summary names this session by its title, read through info(), which asked for the
        // badge again: the stack overflowed as each session started and the Host stopped. The inner call skips it.
        if (this.#inLinkSummary) return {}
        this.#inLinkSummary = true
        try {
          const l = this.#deps.linkSummary?.(this.id)
          return l && l.links > 0 ? { linked: l } : {}
        } finally {
          this.#inLinkSummary = false
        }
      })(),
      id: this.id,
      cwd: this.cwd,
      project: this.project,
      ...(this.#opts.kind === "chat" ? { kind: "chat" as const } : {}),
      ...(this.#model !== undefined ? { model: this.#model } : {}),
      mode: this.#mode,
      ...(this.#effort !== undefined ? { effort: this.#effort } : {}),
      ...(this.#fast ? { fast: true } : {}),
      ...(this.#extraDirs.length ? { extraDirs: [...this.#extraDirs] } : {}),
      ...(this.#repeat
        ? { repeat: { prompt: this.#repeat.prompt.slice(0, 200), everySeconds: Math.round(this.#repeat.everyMs / 1000), done: this.#repeat.done, max: this.#repeat.max, nextAt: new Date(this.#repeat.nextAt).toISOString() } }
        : {}),
      ...(this.#fastState !== undefined ? { fastState: this.#fastState } : {}),
      ...(this.#fastUnavailable !== undefined ? { fastUnavailable: this.#fastUnavailable } : {}),
      extreme: this.#extreme,
      ...(this.#extreme && this.#extremeMax ? { extremeMax: true } : {}),
      ...(this.#opts.unattended ? { unattended: true } : {}),
      // N35: how Everworld HQ manages it, and whether the founder's unlock for typing in it is running.
      ...((): { hq?: NonNullable<SessionInfo["hq"]>; hqUnlockedUntil?: string } => {
        const hq = this.#deps.hqKind?.(this.cwd, this.#opts.unattended === true)
        const until = hq ? this.#deps.hqUnlockedUntil?.(this.id) : undefined
        return { ...(hq ? { hq } : {}), ...(until ? { hqUnlockedUntil: until } : {}) }
      })(),
      state: this.#state,
      ...(this.#sdkSessionId !== undefined ? { sdkSessionId: this.#sdkSessionId } : {}),
      pendingApprovals: this.#deps.broker.countFor(this.id),
      createdAt: this.createdAt,
      activeAt: this.#activeAt,
      ...(this.#error !== undefined ? { error: this.#error } : {}),
      ...(this.#closedByWindows ? { closedByWindows: this.#closedByWindows } : {}),
      ...(this.#opts.resume !== undefined ? { historyFrom: this.#opts.resume } : {}),
      ...(this.#opts.resumeAt !== undefined ? { historyUntil: this.#opts.resumeAt } : {}),
      ...(this.#opts.replaces !== undefined ? { replaces: this.#opts.replaces } : {}),
      ...(this.#opts.forkOf !== undefined ? { forkOf: this.#opts.forkOf } : {}),
      ...(this.#opts.inWorktree ? { worktree: this.#opts.inWorktree } : {}),
      ...(this.#opts.restore
        ? {
            restarted: {
              wasRunning: this.#opts.restore.wasRunning,
              ...(this.#opts.restore.forced ? { forced: true } : {}),
              ...(this.#opts.restore.crashed ? { crashed: true } : {}),
              ...(this.#opts.restore.addedDir ? { addedDir: this.#opts.restore.addedDir } : {}),
            },
          }
        : {}),
      ...(this.#background.size
        ? {
            background: [...this.#background.values()].map((b) => b.description),
            backgroundTasks: [...this.#background].map(([id, b]) => ({
              id,
              description: b.description,
              startedAt: new Date(b.startedAt).toISOString(),
              ...(b.type ? { type: b.type } : {}),
              ...(b.progress ? { progress: b.progress } : {}),
            })),
          }
        : {}),
      ...(this.#finished.length
        ? { finishedTasks: this.#finished.map(({ outputFile, ...t }) => ({ ...t, ...(outputFile ? { output: true as const } : {}) })) }
        : {}),
      ...(this.#deps.limiter ? { resources: this.#resources } : {}),
      ...(this.#deps.config().effortCap ? { effortCap: this.#deps.config().effortCap } : {}),
      ...(this.#goal ? { goal: this.#goal } : {}),
      ...(this.#lease ? { lease: this.#lease } : {}),
      ...(this.#assumptions.length ? { assumptions: this.#assumptions.map((a) => ({ ...a })) } : {}),
      ...(this.#testsFirst ? { testsFirst: true } : {}),
      ...(this.#drift ? { intentDrift: this.#drift } : {}),
      ...(this.#account !== MAIN_ACCOUNT ? { account: this.#account } : {}),
      ...(this.#compactAfterTurn ? { compactPending: true } : {}),
      ...(this.#paused ? { paused: this.#paused } : {}),
      ...(this.#testsWeakened ? { testsWeakened: this.#testsWeakened } : {}),
      ...(this.#budget !== undefined ? { riskBudget: this.#budget } : {}),
      ...(this.#deadman ? { deadman: { minutes: this.#deadman.minutes, lastHeardFrom: new Date(this.#deadman.last).toISOString() } } : {}),
      ...(this.#claims.length ? { claims: this.#claims.map((c) => ({ ...c })) } : {}),
      ...(this.#pins.list().length
        ? {
            counterexamples: this.#pins.list().map((p) => ({
              id: p.id,
              framework: p.framework,
              example: p.example.slice(0, 300),
              writesItself: p.writesItself,
              ...(p.test ? { test: p.test.slice(0, 200) } : {}),
            })),
          }
        : {}),
      ...(this.#bypass
        ? {
            bypass: {
              since: new Date(this.#bypass.since).toISOString(),
              ...(this.#bypass.until !== undefined
                ? { until: new Date(this.#bypass.until).toISOString() }
                : {}),
              ...(this.#bypass.maxUsd !== undefined ? { maxUsd: this.#bypass.maxUsd } : {}),
              spentUsd: this.bypass?.spentUsd ?? 0,
              // FI-197: the other sessions it covers.
              ...((): { covers?: number } => {
                const n = this.#deps.bypassCover?.(this.id)?.covers
                return n ? { covers: n } : {}
              })(),
            },
          }
        : {}),
      // FI-197: the session whose bypass covers this one, and the one that started it.
      ...((): { bypassFrom?: string } => {
        const from = this.#bypass ? undefined : this.#deps.bypassCover?.(this.id)?.from
        return from ? { bypassFrom: from } : {}
      })(),
      ...(this.#opts.startedBy ? { startedBy: this.#opts.startedBy } : {}),
      ...(this.#opts.chatProject ? { chatProject: this.#opts.chatProject } : {}),
      ...(this.#opts.instructions ? { instructions: this.#opts.instructions } : {}),
      ...(this.#opts.kind === "chat" && this.#opts.research ? { research: true } : {}),
      ...(this.#opts.kind === "chat" && this.#opts.about ? { about: this.#opts.about } : {}),
      ...(this.#opts.evaluation ? { evaluation: this.#opts.evaluation } : {}),
      ...(this.#opts.localModel !== undefined
        ? { local: true, ...(this.#localLabel ? { localLabel: this.#localLabel } : {}) }
        : {}),
      // D-059: what the project tells Claude changed outside Codehouse and waits for your review.
      ...(this.#instructionsSeen !== undefined ? { instructionsChanged: true } : {}),
      ...(this.#flagged.length ? { flagged: this.#flagged } : {}),
      // O56: for Neighbourhood Watch's fleet view: how full its context was when last read, and the PRs it opened.
      ...(this.#contextPct !== undefined ? { contextPct: this.#contextPct } : {}),
      ...(this.#prs.length ? { prs: this.#prs } : {}),
      ...(this.#extreme && (this.#carry.status().turns > 0 || this.#carry.status().ended)
        ? { carryOn: this.#carry.status() }
        : {}),
      ...(this.#label ? { title: this.#label } : {}),
      ...this.#deps.sessionMeta?.(this.#sdkSessionId),
    }
  }

  #setState(state: SessionState, closedByYou = false): void {
    if (this.#state === state) return
    // An error is final. A result or an end-of-stream that arrives afterwards must not hide it. Only your Close ends one
    // (REV-041 H2).
    if (this.#state === "error" && !closedByYou) return
    this.#state = state
    // /loop: nothing repeats in a session that has ended.
    if (state === "ended" || state === "error") this.#endRepeat("the session ended", false)
    this.#activeAt = new Date().toISOString()
    // E-050: a session that has ended (or failed for good) holds nothing.
    if (state === "ended" || state === "error") this.#deps.sessionLocks?.releaseSession(this.id)
    this.emit("state", this.info())
  }

  #refreshWaiting(): void {
    if (this.#state === "running" || this.#state === "waiting") {
      this.#setState(this.#deps.broker.countFor(this.id) > 0 ? "waiting" : "running")
    } else if (this.#state === "idle") {
      this.emit("state", this.info()) // the pending count changed
    }
  }

  /**
   * The person's own instructions for this session: everyone's, the chat project's and this session's. For a chat in a
   * project, its knowledge folder is made to match the project first, so Claude reads what the project holds now.
   */
  async #instructionsText(): Promise<string> {
    const project = this.#opts.chatProject
    let files: string[] = []
    if (project) {
      if (!this.#deps.projects) throw new Error("Chat projects are not available here.")
      files = this.#deps.projects.sync(project, this.cwd)
    }
    const info = project ? this.#deps.projects?.get(project) : undefined
    // A chat starts knowing what chats remember, and the use is recorded by the entries, never their words.
    const memory =
      this.#opts.kind === "chat" && this.#deps.memory
        ? this.#deps.memory.forChat(project)
        : undefined
    // Kept as given, so the chat can show exactly what Claude was told (CH-03).
    this.#memoryGiven = (memory ?? []).map((m) => ({
      id: m.id,
      scope: m.scope,
      topic: m.topic,
      text: m.text,
    }))
    if (memory?.length)
      await this.#deps.audit
        .record({
          session: this.id,
          event: "memory_used",
          channel: "host",
          tool: "memory",
          cwd: this.cwd,
          project: this.project,
          input: { entries: memory.map((m) => ({ id: m.id, scope: m.scope, topic: m.topic })) },
          verdict: {
            outcome: "allow",
            ruleId: "memory-used",
            reason: "What chats remember was given to this chat when it started.",
            risk: 0,
            decidedBy: "rules",
            policyHash: this.#deps.policy()?.hash ?? "",
          },
          latencyMs: 0,
        })
        .catch(() => undefined)
    // B23: a coding session's project may keep its instructions in AGENTS.md, for other coding agents.
    const agentsMd =
      this.#opts.kind !== "chat" ? await readAgentsMd(this.cwd, this.#deps.policy()) : undefined
    // Ask about code: the linked session as it stands, and the latest of what was said in it, redacted.
    const about =
      this.#opts.kind === "chat" && this.#opts.about
        ? {
            title: this.#opts.about.title,
            cwd: this.#opts.about.cwd,
            said: (await this.#deps.aboutSaid?.(this.#opts.about).catch(() => "")) ?? "",
          }
        : undefined
    return composeInstructions({
      profile: this.#deps.config().profile,
      global: this.#deps.config().globalInstructions,
      ...(agentsMd ? { agentsMd } : {}),
      ...(project && info ? { project: { name: project, text: info.instructions, files } } : {}),
      // D-044: the project's accepted architecture decisions, after what you told this session.
      // T-008: a project inside WSL is told to run its commands inside the distro.
      session: [
        this.#opts.instructions,
        this.#opts.kind !== "chat" ? adrContext(readAdrs(this.cwd), []) : "",
        this.#opts.kind !== "chat" ? wslNote(this.cwd) : "",
        // E-055: the last session's handover note, for a new session only (not one brought back after a restart).
        this.#opts.kind !== "chat" && !this.#opts.restore ? (this.#deps.handoverFor?.(this.cwd, this.id) ?? "") : "",
        this.#opts.kind !== "chat" && this.#deps.handoverFor ? HANDOVER_HABIT : "",
        // ADR 0088: that linking exists, and to suggest it when another session would plainly help.
        this.#opts.kind !== "chat" && this.#deps.linkGate ? LINK_HABIT : "",
      ]
        .filter((x) => x?.trim())
        .join("\n\n") || undefined,
      ...(memory ? { memory } : {}),
      artifacts: this.#opts.kind === "chat" && this.#deps.artifacts !== undefined,
      tidy: this.#opts.kind !== "chat",
      research: this.#opts.kind === "chat" && this.#opts.research === true,
      ...(about ? { about } : {}),
      // Settings, Pull requests: only a session in a worktree of its own, on its own branch.
      ...(this.#opts.inWorktree && this.#deps.config().pullRequests?.create === true
        ? {
            pullRequest: {
              branch: this.#opts.inWorktree.branch,
              draft: this.#deps.config().pullRequests?.draft !== false,
              fixChecks: this.#deps.config().pullRequests?.fixChecks === true,
            },
          }
        : {}),
    })
  }

  /** Before each message to a chat in a project: a file added or removed since is added or removed here too. */
  #syncKnowledge(): void {
    const project = this.#opts.chatProject
    if (!project || !this.#deps.projects) return
    try {
      this.#deps.projects.sync(project, this.cwd)
    } catch (e) {
      this.#deps.log(`session ${this.id}: knowledge files not updated: ${(e as Error).message}`)
    }
  }

  /** Builds the options and starts the SDK process. Fails if the options are unsafe or the organisation is wrong. */
  async start(): Promise<void> {
    const d = this.#deps
    // O58 (owner, 27 Nov): a prompt-injection flag holds network commands only with "Hold network commands after a
    // prompt-injection flag" on (Settings, Safety), read at each call; off unless it is true.
    this.#provenance.holdsNetwork = () => d.config().holdNetworkAfterInjection === true
    const hookDeps: SessionHookDeps = {
      sessionId: this.id,
      ...(d.secretExceptions ? { secretExceptions: d.secretExceptions } : {}),
      cwd: this.cwd,
      // /add-dir: the folders you added, inside for this session's calls.
      extraRoots: () => this.#extraDirs,
      // Owner, 8 Dec: its own memory folder, inside for the file tools only; N22: and its own tool-results folder.
      memoryDirs: () => this.#ownFolders(),
      // O67: an Ask about code chat reads its code session's folder on purpose: those are its own files too.
      ...(this.#opts.kind === "chat" && this.#opts.about?.cwd ? { ownFolders: [this.#opts.about.cwd] } : {}),
      sessionKind: this.#opts.kind === "chat" ? "chat" : "code",
      policy: d.policy,
      pwsh: d.pwsh,
      audit: d.audit,
      kill: () => d.kill.isEngaged(),
      softPaused: () => this.#paused?.soft === true,
      // N34: while Codehouse waits to restart for an update, new tool calls are refused with the reason.
      updateHold: () => d.updateHold?.(),
      checkpoints: d.checkpoints,
      ...(d.grants ? { grants: d.grants } : {}),
      ...(d.locks ? { locks: d.locks, lockedCalls: this.#lockedCalls } : {}),
      ...(d.sast && this.#opts.kind !== "chat" ? { sast: d.sast } : {}),
      ...(d.vulns && this.#opts.kind !== "chat" ? { vulns: d.vulns } : {}),
      ...(d.instructions && this.#opts.kind !== "chat"
        ? { instructions: d.instructions, instructionCalls: this.#instructionCalls }
        : {}),
      ...(d.secretHolds ? { secretHolds: d.secretHolds } : {}),
      // E-018: a planted decoy touched is a floor deny, and the session pauses until you start it.
      ...(d.honeytokens
        ? {
            tripwire: (tool: string, input: Record<string, unknown>, cwd: string) => d.honeytokens?.trip(tool, input, cwd),
            onTripwire: (tool: string, reason: string) => void this.#tripPause(tool, reason),
          }
        : {}),
      decided: this.#decided,
      onEvent: (type, data) => this.emit("event", { type, data }),
      onDecision: this.#tellDecision,
      provenance: this.#provenance,
      log: d.log,
      mode: () => this.#mode,
      lease: () => this.#lease,
      ...(this.#opts.tutor ? { tutor: () => true } : {}),
      promotes: (command: string) => promotionFor(readEnvironments(findProjectRoot(this.cwd)).environments, command)?.name,
      approver: d.approver,
      verdicts: this.#verdicts,
      uncheckedCalls: this.#unchecked,
      onWritten: (file) => {
        this.#written.add(writtenKey(file, this.cwd))
        // E-050: a file this session wrote is its own until it ends.
        d.sessionLocks?.acquire(this.id, "file", d.sessionLocks.fileName(file, this.cwd))
        // D-008: a regression Claude was asked to write is locked once it is there.
        void this.#pins
          .noteWritten(file)
          .then((locked) => locked && this.emit("event", { type: "counterexample_pinned", data: { file } }))
          .catch((e: Error) => d.log(`counterexample pin: ${e.message}`))
      },
      // D-008: a test run's output is read for counterexamples, offered on the pane to pin as regression tests.
      untrustedFiles: () => d.config().untrustedFiles ?? UNTRUSTED_FILES,
      onSelfApproved: (verdict) => void this.#spendRisk(verdict.risk, "self-approved"),
      ...(d.iacPlans ? { onCommandOutput: (output: unknown) => d.iacPlans!.seen(this.id, outputText(output)) } : {}),
      ...(d.sessionLocks ? { onCommandStarted: (input: Record<string, unknown>) => d.sessionLocks!.tookCall(this.id, "Bash", input) } : {}),
      ...(d.evidence ? { onCommandEnded: (id: string, error: string | undefined) => (error === undefined ? d.evidence!.results.succeeded(id) : d.evidence!.results.failed(id, error)) } : {}),
      onCommitted: (cwd) => {
        // E-086: the agent's commit message, checked against the writing rules and never rewritten.
        void checkLastCommit(cwd, readRules(d.config().writingRules)).then(
          (problems) => problems.length > 0 && this.emit("event", { type: "writing_flagged", data: { where: "commit message", problems } }),
        )
        void noteCommit({
          sessionId: this.id,
          cwd,
          project: this.project,
          audit: d.audit,
          log: d.log,
          ...(d.evidence
            ? { evidence: async (commit: string) => (await d.evidence!.build({ id: this.id, cwd, project: this.project, assumptions: this.openAssumptions() }, { commit }))?.sha }
            : {}),
        })
          .then((n) => {
            if (n) this.emit("event", { type: "commit_noted", data: { auditSeq: n.auditSeq } })
            // E-029: then which of the commit's lines came from this session, as an Agent Trace record in a note beside it.
            return noteTrace({
              cwd,
              sessionId: this.id,
              ...(this.info().model ? { model: this.info().model } : {}),
              wroteFile: (abs) => this.#written.has(writtenKey(abs, this.cwd)),
              log: d.log,
            })
          })
          .catch(() => undefined)
      },
      // D-061: a result that looked like prompt injection: recorded (what kind, never the result) and shown.
      onInjection: (tool, findings, toolUseId) => {
        this.#flagged = [...this.#flagged, { tool, at: new Date().toISOString(), findings }].slice(-20)
        void this.#auditLimit(
          "injection_flagged",
          "injection-scan",
          // D-028: and which call it was, so a change can be traced to it.
          { tool, kinds: [...new Set(findings.map((f) => f.kind))], ...(toolUseId ? { toolUseId } : {}) },
          d.config().holdNetworkAfterInjection === true
            ? `A result from ${tool} held what looks like prompt injection, so it was cleaned before Claude read it and the next network call asks.`
            : `A result from ${tool} held what looks like prompt injection, so it was cleaned before Claude read it. Network commands are not held for it (the setting is off).`,
          "rules",
        ).catch(() => undefined)
        this.emit("event", { type: "injection_flagged", data: { tool, findings } })
        this.emit("state", this.info())
      },
      onToolOutput: (_tool, output) => {
        if (this.#pins.noteOutput(output)) this.emit("state", this.info())
      },
      // O56: the pull requests it opened, for the fleet view.
      onPullRequests: (urls) => this.notePullRequests(urls),
      // G19 and D-075: the same failure three times in a row with nothing changed, or an edit undone twice, is first
      // told to Claude (the hook passes the words on); doing it again stops the turn.
      onToolOutcome: (tool, input, error) => {
        // D-009: the turn's commands, for what a claim that the work is done rests on.
        const command = (input as { command?: unknown } | undefined)?.command
        if ((tool === "Bash" || tool === "PowerShell") && typeof command === "string")
          this.#turnCommands.push(command.slice(0, 2000))
        // D-072: each failed call is recorded by its tool, whether it ran tests, and the model, never what it said.
        if (error !== undefined)
          void this.#auditLimit(
            "tool_failed",
            "tool-failed",
            {
              tool,
              test: (tool === "Bash" || tool === "PowerShell") && typeof command === "string" && TEST_COMMAND.test(command),
              ...(this.#model ? { model: this.#model } : {}),
              // D-069: the file a call was about, from the session's folder, for the hotspot map.
              ...fileOf(input, this.cwd),
            },
            `A ${tool} call failed.`,
            "rules",
          ).catch(() => undefined)
        // D-097: a failure that carries a lockdown's signature is explained to Claude beside the error.
        const hint = error !== undefined ? lockdownHint(tool, error) : undefined
        const r = error === undefined ? this.#loop.succeeded(tool, input) : this.#loop.failed(tool, input, error)
        if (!r) return hint
        if (r.act === "stop") {
          void this.#stopForLoop(tool, r.what)
          return undefined
        }
        void this.#auditLimit(
          "thrash_warned",
          "loop-guard",
          { tool, what: r.what, ...(this.#model ? { model: this.#model } : {}) },
          `Claude did the same thing again with the same result (${r.what}), so Codehouse told it to try something else.`,
          "rules",
        ).catch(() => undefined)
        this.emit("event", { type: "thrash_warned", data: { tool } })
        return [warnText(r.what), hint].filter(Boolean).join(" ")
      },
    }
    // Invariant 4: the SDK's warning that canUseTool is shadowed stops the session.
    const onStderr = (data: string) => {
      if (isShadowWarning(data))
        this.#fatal(new SafetyError(4, "the SDK reported that canUseTool is shadowed"))
    }
    const eventHook = createEventHook(hookDeps)
    const postHook = createPostToolHook(hookDeps)
    // What the person told every session, this project and this session, in that order (owner, 31 Oct).
    const instructions = await this.#instructionsText()
    // One permission path for tool calls and for a server's request to open a page (B06).
    const canUseDeps: CanUseDeps = {
      extraRoots: () => this.#extraDirs,
      memoryDirs: () => this.#ownFolders(),
      ...(d.linkGate ? { linkGate: (t: string, i: Record<string, unknown>) => d.linkGate!(this.id, t, i) } : {}),
      ...(d.secretExceptions ? { secretExceptions: d.secretExceptions } : {}),
      // D-005: while a task writes a test for a surviving mutant, edits outside test files ask.
      mutantTask: () => this.#mutantTask,
      // D-036: and while it writes its tests first.
      testsFirst: () => this.#testsFirst,
      // D-084: a breaker's edits go to a person.
      ...(this.#opts.breaker ? { breaker: true } : {}),
      // E-029: a server about to start on a port in use goes to a person first.
      ...(d.portHolder ? { portHolder: d.portHolder } : {}),
      ...(this.#opts.role ? { role: () => ({ role: this.#opts.role!, root: findProjectRoot(this.cwd) }) } : {}),
      ...(this.#opts.tutor ? { tutor: () => true } : {}),
      ...(d.sessionLocks
        ? {
            crossLock: (toolName: string, input: Record<string, unknown>) => {
              const l = d.sessionLocks!.holderFor(this.id, toolName, input, this.cwd)
              return l ? { reason: lockReason(l, d.sessionName?.(l.sessionId) ?? l.sessionId) } : undefined
            },
          }
        : {}),
      ...(d.iacPlans ? { iacPlan: (command: string) => d.iacPlans!.forCommand(this.id, command, this.cwd), iacBlast: (command: string) => d.iacPlans!.blastFor(this.id, command, this.cwd), iacCost: (command: string) => d.iacPlans!.costFor(this.id, command, this.cwd, d.priceSheet?.()) } : {}),
      // E-061: a promotion's gate; with no server to read the evidence, it cannot pass.
      promotion: async (command: string) => {
        if (d.promotionGate) return await d.promotionGate(this.id, this.cwd, command)
        const e = promotionFor(readEnvironments(findProjectRoot(this.cwd)).environments, command)
        return e ? { ruleId: PROMOTION_GATE_RULE, risk: e.production ? 90 : 70, reason: `A promotion to ${e.name}, whose gate cannot be checked here.` } : undefined
      },
      // D-023: the scope lease, and a plan approved to set it from.
      lease: () => this.#lease,
      onPlanApproved: (plan) => void this.#leaseFromPlan(plan),
      sessionId: this.id,
      cwd: this.cwd,
      sessionKind: this.#opts.kind === "chat" ? "chat" : "code",
      project: this.project,
      approver: d.approver,
      broker: d.broker,
      audit: d.audit,
      kill: () => d.kill.isEngaged(),
      policy: d.policy,
      engine: d.engine,
      pwsh: d.pwsh,
      checkpoints: d.checkpoints,
      ...(d.grants ? { grants: d.grants } : {}),
      ...(d.locks ? { locks: d.locks, lockedCalls: this.#lockedCalls } : {}),
      ...(d.sast && this.#opts.kind !== "chat" ? { sast: d.sast } : {}),
      ...(d.vulns && this.#opts.kind !== "chat" ? { vulns: d.vulns } : {}),
      ...(d.instructions && this.#opts.kind !== "chat"
        ? { instructions: d.instructions, instructionCalls: this.#instructionCalls }
        : {}),
      ...(d.localRulesPath !== undefined ? { localRulesPath: d.localRulesPath } : {}),
      decided: this.#decided,
      verdicts: this.#verdicts,
      uncheckedCalls: this.#unchecked,
      extreme: () => this.#extreme,
      // O36: Max, or Rules-based at the limit in Settings, read at each call.
      toolGranted: (tool: string) => this.#toolGrants.has(tool),
      mode: () => this.#mode,
      // D-001: whether this project is strict about its tests, read at each call; and what was weakened.
      onRememberRefused: (why) => this.emit("event", { type: "remember_refused", data: { why } }),
      onAutoApproved: (verdict) => void this.#spendRisk(verdict.risk, "extreme"),
      onTestsWeakened: (pattern, reason) => {
        this.#testsWeakened++
        this.emit("event", { type: "tests_weakened", data: { pattern, reason } })
        this.emit("state", this.info())
      },
      // E-032: the two-person rule, read at each call.
      twoPerson: (verdict) => needsTwo(this.project, verdict.risk, d.config().twoPerson),
      // Owner, 27 Dec (R-278): a session no one is watching, in a folder your rules refuse to ask in; read at each call.
      refuseUnattended: () => this.#opts.unattended === true && d.refusesUnattended?.(this.cwd) === true,
      // E-017: counted for the storm brake, which pauses the session at the end of its turn.
      onEscalation: (tool, verdict) => void this.#storm.note(tool, verdict.ruleId),
      ...(d.notifyAutoApproved ? { notifyAutoApproved: d.notifyAutoApproved } : {}),
      onDecision: this.#tellDecision,
      provenance: this.#provenance,
      log: d.log,
    }
    // T-135: a secret you gave for one command is set for it after it is allowed as it stands, and checked again.
    const secrets = d.secrets
    const canUse = secrets
      ? withSecrets(createCanUseTool(canUseDeps), {
          sessionId: this.id,
          secrets,
          recheck: (toolName, input, o) => recheckEdited(canUseDeps, toolName, input, o),
          record: (name, ok, why) =>
            d.audit.record({
              session: this.id,
              event: "secret_used",
              channel: "host",
              tool: "secrets",
              cwd: this.cwd,
              project: this.project,
              input: { name },
              verdict: { outcome: ok ? "allow" : "deny", ruleId: "secret-used", reason: why, risk: 0, decidedBy: "rules", policyHash: d.policy()?.hash ?? "" },
              latencyMs: 0,
            }),
        })
      : createCanUseTool(canUseDeps)
    const options: Options = {
      cwd: this.cwd,
      ...(this.#model !== undefined ? { model: this.#model } : {}),
      // /add-dir: Claude Code may work in these too; your rules decide each call there as in the project.
      ...(this.#extraDirs.length ? { additionalDirectories: [...this.#extraDirs] } : {}),
      permissionMode: this.#mode,
      ...(this.#effort !== undefined ? { effort: this.#effort } : {}),
      // A chat is a plain conversation: its own instructions, no CLAUDE.md or project settings, and only the web.
      // `tools` limits what exists; it is not `allowedTools`, so every call still goes through the Approver.
      ...(this.#opts.kind === "chat"
        ? {
            systemPrompt: [chatPrompt(), instructions].filter(Boolean).join("\n\n"),
            settingSources: [],
            tools: CHAT_TOOLS,
            // One memory to edit: Codehouse's own, not Claude Code's (ADR 0006). The only inline setting allowed.
            ...(d.memory ? { settings: { autoMemoryEnabled: false } } : {}),
          }
        : {
            systemPrompt: {
              type: "preset",
              preset: "claude_code",
              snapshot: true,
              ...(instructions ? { append: instructions } : {}),
            },
            settingSources: ["user", "project", "local"],
            // The output style chosen in Settings, by name: an inline setting that carries nothing else.
            ...(d.config().outputStyle
              ? { settings: { outputStyle: d.config().outputStyle as string } }
              : {}),
          }),
      includePartialMessages: true,
      ...(this.#opts.maxBudgetUsd !== undefined ? { maxBudgetUsd: this.#opts.maxBudgetUsd } : {}),
      // T-020: a suggested next prompt after each turn (the SDK's prompt_suggestion, from the turn's own cache). It only
      // fills the prompt box when you press Tab; nothing is ever sent by it. Off in Settings, Sessions.
      ...(d.config().promptSuggestions !== false ? { promptSuggestions: true } : {}),
      // Its account's own Claude Code folder, and never a credential (invariant 6).
      // Mac fork: without Codehouse.app's own settings (env-mac.ts), and with the folder's direnv .envrc (direnv-mac.ts).
      env: await withDirenvMac(
        this.cwd,
        {
          ...withoutMacAppEnv(d.accounts ? d.accounts.env(this.#account) : sanitiseEnv(process.env)),
          // G26: when the proxy is on, the session's commands go by it, with this session's own token.
          ...(await d.egress?.envFor(this.id)),
          // N18 (Everworld, 30 Dec): no one is watching, so git never waits for a person: no prompt in the terminal, no
          // credential manager window, and a transfer that stalls gives up rather than hanging the run.
          ...(this.#opts.unattended === true ? UNATTENDED_GIT_ENV : {}),
        },
        d.log,
      ),
      canUseTool: canUse,
      // B06: a server asking you to open a page is decided like a tool call; Codehouse never opens it itself.
      onElicitation: (req, o) =>
        decideElicitation(req, { canUse, extreme: () => this.#extreme, log: d.log }, o.signal),
      hooks: {
        // REV-015 M1 (b) (QA-006, 30 Dec): a hook that fails or times out lets the call through unless its matcher says
        // "block" (the SDK's default is "continue"). The floor hook's limit is above the longest evaluation
        // (EVALUATE_BUDGET_MS), and a failure blocks the call: never an allow (invariants 1 and 2). The SDK refuses the
        // session on a Claude Code that cannot honour "block".
        PreToolUse: [{ hooks: [createFloorHook(hookDeps)], timeout: FLOOR_HOOK_TIMEOUT_S, onFailure: "block" }],
        PostToolUse: [{ hooks: [postHook] }],
        PostToolUseFailure: [{ hooks: [postHook] }],
        Notification: [{ hooks: [eventHook] }],
        Stop: [{ hooks: [eventHook] }],
        SubagentStart: [{ hooks: [eventHook] }],
        SubagentStop: [{ hooks: [eventHook] }],
      },
      mcpServers: {
        ...(this.#companionServers = d.companion({
          sessionId: this.id,
          cwd: this.cwd,
          ...(this.#opts.kind === "chat" ? { kind: "chat" as const } : {}),
          ...(this.#opts.chatProject ? { chatProject: this.#opts.chatProject } : {}),
          ...(this.#opts.kind === "chat" && this.#opts.about ? { about: this.#opts.about } : {}),
        }) as Record<string, unknown>),
        // O39: built servers this session was given, again after a restart (each a fresh instance).
        ...this.#builtNow(),
      } as Options["mcpServers"],
      stderr: onStderr,
      // Inside a job object with the session's limits, when Codehouse can make one. Its stderr comes back to onStderr.
      ...(d.limiter
        ? {
            spawnClaudeCodeProcess: d.limiter.spawn(
              this.#job,
              () => this.#resources,
              onStderr,
              // What it uses now, for the bars in its pane (owner, 1 Nov), against its level's memory cap.
              (u) => {
                // E-090: the job's CPU time, for the energy estimate.
                this.#deps.energy?.add(this.project, cpuSecondsOf(u.cpu, REPORT_SECONDS, os.cpus().length))
                this.emit("event", {
                  type: "load",
                  data: {
                    ...u,
                    capMb: LEVELS[this.#resources].memoryMb,
                    totalMb: Math.round(os.totalmem() / 1024 / 1024),
                  },
                })
              },
              // T-113: the root of the session's processes, for the ports they hold.
              (pid) => {
                this.#rootPid = pid
              },
            ),
          }
        : {}),
      ...(this.#opts.resume !== undefined
        ? {
            resume: this.#opts.resume,
            forkSession: this.#opts.fork === true,
            ...(this.#opts.resumeAt !== undefined ? { resumeSessionAt: this.#opts.resumeAt } : {}),
          }
        : {}),
    }
    const ev = this.#opts.evaluation
    // E-096: in safe mode every installed plugin is off; an evaluation without its plugin turns that one off.
    const off = [...(d.pluginsOff?.() ?? []), ...(ev && !ev.with ? [ev.plugin] : [])]
    if (off.length)
      options.settings = {
        ...(typeof options.settings === "object" ? options.settings : {}),
        enabledPlugins: Object.fromEntries(off.map((p) => [p, false])),
      }
    assertSafeOptions(options)
    // /agents: a subagent file asking for a permission mode Codehouse never allows stops the session before it starts
    // (invariant 3). Only coding sessions load agents from files; a model on this computer runs no Claude Code.
    if (this.#opts.kind !== "chat" && this.#opts.localModel === undefined) {
      const configDir = (options.env as Record<string, string | undefined> | undefined)?.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude")
      const bad = forbiddenAgents(listAgents(findProjectRoot(this.cwd), configDir))
      if (bad.length)
        throw new SafetyError(
          3,
          `${bad.map((a) => `${a.source === "project" ? a.file : `your agent ${a.file}`} asks for the permission mode "${a.permissionMode}"`).join("; ")}, which Codehouse never allows, so this session did not start. Remove that line from the agent (or the agent), then start the session again.`,
        )
    }

    // A chat on a model on this computer runs Codehouse's own loop with these same options: the floor hook, canUseTool and
    // the audit are the ones above.
    const queryFn =
      this.#opts.localModel !== undefined
        ? d.local?.queryFn(this.#opts.localModel, this.#opts.breaker && d.breakerTests ? { runTests: () => d.breakerTests!(this.id, this.cwd) } : undefined)
        : d.queryFn
    if (!queryFn) throw new Error("Models on this computer are not switched on.")
    // Invariant 4: the SDK's own warning, raised in this process while query() reads the options.
    const unwatch = watchShadowWarning(() =>
      this.#fatal(new SafetyError(4, "the SDK reported that canUseTool is shadowed")),
    )
    let query: ReturnType<typeof queryFn>
    try {
      query = queryFn({ prompt: this.#input, options })
    } finally {
      // Node hands a warning to its listeners on the next tick; setImmediate runs after that.
      setImmediate(unwatch)
    }
    this.#q = query
    // Fast mode carried over a restart, as a flag setting that carries only this one key.
    if (this.#fast) void query.applyFlagSettings({ fastMode: true }).catch(() => undefined)
    const checkStart = async (): Promise<void> => {
      const init = await query.initializationResult()
      const managed = await d.managedDetected().catch(() => undefined)
      // Invariant 14, per account: this account must still belong to the organisation confirmed for it.
      const snapshot = (d.accounts?.monitor(this.#account) ?? d.account).note(init.account, managed)
      if (!snapshot.org.ok) {
        // Invariant 14: nothing is sent to a session on the wrong account.
        throw new OrgGuardError(snapshot.org.code, snapshot.org.message)
      }
      // Owner, 31 Oct: only in-process MCP servers in a session. Nothing is sent to one that has another.
      const q = query as unknown as { mcpServerStatus?: () => Promise<unknown> }
      if (q.mcpServerStatus) {
        const outside = outOfProcessServers(await q.mcpServerStatus())
        if (outside.length)
          throw new SafetyError(
            17,
            `MCP servers outside the process are not allowed in a session: ${outside.join(", ")}`,
          )
      }
    }
    const began = Date.now()
    try {
      // Fail closed (invariant 1): a start that never finishes is an error with a way to try again, never a wait
      // with no end. Claude Code can take minutes on a busy computer with a long conversation to read back.
      const limit = d.startTimeoutMs ?? START_TIMEOUT_MS
      const waited =
        limit >= 120_000
          ? `${Math.round(limit / 60_000)} minutes`
          : `${Math.round(limit / 1000)} seconds`
      let timer: NodeJS.Timeout | undefined
      const done = checkStart()
      done.catch(() => undefined) // when the time runs out first, its late failure is not news
      try {
        await Promise.race([
          done,
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  new Error(
                    `Claude Code had not finished starting after ${waited}, so Codehouse stopped waiting. Start again tries once more.`,
                  ),
                ),
              limit,
            )
          }),
        ])
      } finally {
        clearTimeout(timer)
      }
      d.log(
        `session ${this.id} (${this.project}) started in ${Math.round((Date.now() - began) / 1000)} s`,
      )
    } catch (e) {
      this.#q.close()
      this.#input.end()
      d.broker.off("created", this.#onBrokerChange)
      d.broker.off("resolved", this.#onBrokerChange)
      // Closed by you while it started: it is ended, not failed.
      if (this.#state === "ended") throw e
      this.#error = describeStop((e as Error).message)
      this.#setState("error")
      throw e
    }
    this.#setState("idle")
    void this.#pump()
    // Paused at the plan limit when Codehouse closed: still paused, and starting again waits for the reset.
    if (this.#opts.restore?.paused && !this.#opts.restore.forced) {
      this.#paused = this.#opts.restore.paused
      this.emit("state", this.info())
      return
    }
    // Owner, 18 Dec: started again because Claude Code was still loading the organisation's settings: your message again.
    if (this.#opts.restore?.ask !== undefined) {
      try {
        this.prompt(this.#opts.restore.ask)
      } catch (e) {
        this.#deps.log(`session ${this.id}: the message could not be sent again: ${(e as Error).message}`)
      }
      return
    }
    // Brought back mid-run in Extreme approval: it carries on where it was, as you asked it to.
    if (this.#opts.restore?.wasRunning && !this.#opts.restore.forced) {
      if (this.#opts.restore.carry) this.#carry.resumed(this.#opts.restore.carry, this.#lastCost)
      else this.#carry.started()
      void this.#carryOnNow({
        restart: true,
        ...(this.#opts.restore.crashed ? { crashed: true } : {}),
      })
    }
  }

  async #pump(): Promise<void> {
    const q = this.#q
    if (!q) return
    try {
      for await (const msg of q) {
        this.#onMessage(msg)
        this.emit("message", msg)
      }
      if (this.#state !== "error") this.#setState("ended")
    } catch (e) {
      this.#fatal(e as Error)
    } finally {
      this.#deps.broker.off("created", this.#onBrokerChange)
      this.#deps.broker.off("resolved", this.#onBrokerChange)
    }
  }

  /**
   * N34 (Everworld R-406, owner FI-113): the tool calls this session has asked for and not yet had a result for, so an
   * update can wait for each to finish before Codehouse restarts. A tool request in an assistant message adds its id, a
   * tool result in a user message takes it away, and the end of a turn clears what is left.
   */
  readonly #inFlight = new Set<string>()
  toolsInFlight(): number {
    return this.#inFlight.size
  }
  #noteToolsInFlight(msg: SDKMessage): void {
    const m = msg as unknown as { type?: string; message?: { content?: unknown } }
    if (m.type === "result") return void this.#inFlight.clear()
    const content = Array.isArray(m.message?.content) ? (m.message!.content as Array<Record<string, unknown>>) : []
    for (const b of content) {
      if (m.type === "assistant" && b.type === "tool_use" && typeof b.id === "string") this.#inFlight.add(b.id)
      if (m.type === "user" && b.type === "tool_result" && typeof b.tool_use_id === "string") this.#inFlight.delete(b.tool_use_id)
    }
  }

  #onMessage(msg: SDKMessage): void {
    const m = msg as unknown as Record<string, unknown>
    // O16: anything from Claude means the turn is alive.
    this.#stuck.seen()
    // Owner, 10 Nov ("the details on the current activity being performed and the spinning circle in the left menu
    // arent showing"): after an Interrupt, Claude takes the message it already had and starts a turn by itself. That
    // is a turn like any other, so the session is working again though nothing was sent just now.
    if (!this.#running && this.#state === "idle" && (msg.type === "assistant" || (msg.type as string) === "stream_event")) {
      this.#running = true
      this.#turnStartedAt = Date.now()
      this.#stuck.start()
      this.#dropCarry()
      this.#setState(this.#deps.broker.countFor(this.id) > 0 ? "waiting" : "running")
    }
    if (typeof m.session_id === "string" && m.session_id !== this.#sdkSessionId) {
      this.#sdkSessionId = m.session_id
      this.emit("state", this.info())
    }
    this.#noteToolsInFlight(msg)
    if (msg.type === "system") {
      if (isShadowSystemMessage(m))
        this.#fatal(new SafetyError(4, "the SDK reported that canUseTool is shadowed"))
      if ((m.subtype as string) === "init" && typeof m.model === "string") this.#model = m.model
      if ((m.subtype as string) === "init") this.#noteFast(m)
      if ((m.subtype as string) === "background_tasks_changed") this.#noteTasks(m)
      // B03: a plugin installed outside Codehouse can hold a mod, whose tool.check hook has the last word after the
      // floor hook and so could allow a call the Approver never saw. Such a session stops before any tool runs.
      // B04: Codehouse's checks were made against the Claude Code versions its release names. A session on another
      // version, or one that does not say, stops before any tool runs. A model on this computer runs no Claude Code.
      if (
        (m.subtype as string) === "init" &&
        this.#opts.localModel === undefined &&
        !inClaudeRange(m.claude_code_version)
      )
        this.#fatal(
          new SafetyError(
            1,
            `this session reported ${typeof m.claude_code_version === "string" ? `Claude Code ${m.claude_code_version.slice(0, 40)}` : "no Claude Code version"}, and this Codehouse was checked with ${rangeText()}, so it was stopped before it ran anything. Update Codehouse (Settings, Updates), or reinstall it with Codehouse-Setup.exe.`,
          ),
        )
      if ((m.subtype as string) === "init") {
        const modded = pluginsWithMods(m.plugins)
        if (modded.length)
          this.#fatal(
            new SafetyError(
              2,
              `${modded.join(", ")} ${modded.length === 1 ? "is a plugin with a mod" : "are plugins with mods"}, which could let tool calls run without the Approver, so this session was stopped. Remove ${modded.length === 1 ? "it" : "them"} (claude plugin uninstall <name>) or turn ${modded.length === 1 ? "it" : "them"} off, then start the session again.`,
            ),
          )
      }
      this.#noteBackground(m)
    }
    if (msg.type === "result") {
      this.#noteFast(m)
      // O60: a level the session raised for a heavy run lasts for the turn at most; it is put back as the turn ends.
      if (this.#raisedFrom) void this.restoreResources("the turn ended").catch((e: Error) => this.#deps.log(`resource level not put back: ${e.message}`))
      // O56: how full its context is now, read once each turn ends, for the fleet view (never fatal).
      setTimeout(() => void this.contextUsage().catch(() => undefined), 500)
      // D-005: the task's turn is over: its scope ends, and the mutant is run again.
      const task = this.#mutantTask
      if (task) {
        this.#mutantTask = undefined
        void this.#recheckMutant(task)
      }
      this.#deps.usage.record(this.id, this.project, m, this.#opts.localModel !== undefined)
      this.#noteCache(m)
      this.#deps.effort?.turn(this.id, this.project, m)
      if (this.#deps.aiRegister || this.#deps.residency) {
        const cfg = this.#deps.config() as { providers?: { boundaries?: unknown }; dataClassification?: unknown }
        const info = this.info()
        const label = info.local ? this.#deps.local?.label?.() : undefined
        const boundaries = cfg.providers?.boundaries as import("./boundary.js").Boundaries | undefined
        this.#deps.aiRegister?.turn(this.project, m, {
          local: info.local === true,
          ...(label ? { localLabel: label } : {}),
          purpose: this.#opts.kind === "chat" ? "chat" : "code session",
          ...(info.model ? { model: info.model } : {}),
          boundaries,
          classifications: cfg.dataClassification as Parameters<typeof import("./boundary.js").classificationOf>[0],
        })
        const reached = this.#deps.egressFor?.(this.id)
        this.#deps.residency?.turn({
          sessionId: this.id,
          project: this.project,
          local: info.local === true,
          ...(label ? { localLabel: label } : {}),
          ...(info.model ? { model: info.model } : {}),
          boundaries,
          ...(reached ? { reached } : {}),
        })
      }
      // E-052: the turn's final words, kept before it goes idle so a waiting session reads this turn's result.
      if (typeof m.result === "string") this.#lastResult = m.result
      this.#unanswered = undefined
      this.#running = false
      this.#stuck.stop()
      queueMicrotask(() => this.#softPauseSettle())
      this.#setState("idle")
      if (typeof m.total_cost_usd === "number") this.#lastCost = m.total_cost_usd
      this.#softPauseCheckSpend()
      // D-040: and whether the work still serves the goal.
      if (typeof m.result === "string" && m.is_error !== true) void this.#checkIntent(m.result)
      // D-009: a claim that the work is done is checked by running its command again.
      if (typeof m.result === "string" && m.is_error !== true) void this.#checkClaims(m.result)
      // D-084: a breaker's findings go to the session it tried to break.
      if (this.#opts.breaker && typeof m.result === "string") this.emit("event", { type: "breaker_findings", data: { of: this.#opts.breaker.of, findings: breakerFindings(m.result) } })
      // In any mode, a reply that ends the queue is worth telling you about, wherever you are (owner, 3 Nov).
      if (typeof m.result === "string" && m.is_error !== true && saysQueueEmpty(m.result))
        this.emit("event", { type: "queue_empty", data: {} })
      // E-017: a storm of requests to you this turn pauses the session here, at the turn's end, with one summary.
      if (this.#storm.tripped) {
        void this.#stormPause()
        return
      }
      if (this.#compactAfterTurn) {
        // Asked for while the turn ran: it compacts now, and Extreme approval carries on after that.
        this.#compactAfterTurn = false
        try {
          this.#send("/compact")
          return
        } catch {
          this.emit("state", this.info())
        }
      }
      // ADR 0088: what a linked session sent while this one worked is delivered now, as its next turn. Owner, 26 Dec:
      // each is marked received once it is in; if it cannot be sent it stays queued for the next turn's end, not lost.
      // They stay in the inbox while being sent, so the turn this starts does not hand them over again (owner, 12 Dec).
      if (this.#linkInbox.length) {
        const held = [...this.#linkInbox]
        try {
          this.#send(held.map((h) => h.note).join("\n\n"))
          this.#linkInbox = this.#linkInbox.filter((h) => !held.includes(h))
          for (const h of held) h.taken?.()
          return
        } catch (e) {
          this.#deps.log(`linked message to ${this.id} not taken in yet, kept queued: ${(e as Error).message}`)
        }
      }
      if (this.#extreme) void this.#afterTurn(m)
    }
  }

  /**
   * Work that carries on after a turn ends. Claude Code sends the whole list when it changes; a task that ends also
   * says so on its own. Watchers it marks ambient are not work, so they do not count.
   */
  #noteBackground(m: Record<string, unknown>): void {
    const sub = m.subtype as string
    if (sub === "background_tasks_changed" && Array.isArray(m.tasks)) {
      // A task still running keeps the time it began (O21: how long each has run).
      const before = new Map(this.#background)
      this.#background.clear()
      for (const t of m.tasks as Array<Record<string, unknown>>)
        if (typeof t.task_id === "string" && t.ambient !== true) {
          const was = before.get(t.task_id)
          const type = taskTypeOf(t.task_type) ?? was?.type
          this.#background.set(t.task_id, {
            description: typeof t.description === "string" ? t.description : "",
            startedAt: was?.startedAt ?? Date.now(),
            ...(type ? { type } : {}),
            ...(was?.progress ? { progress: was.progress } : {}),
          })
        }
      queueMicrotask(() => this.#softPauseSettle())
      this.emit("state", this.info())
    } else if (sub === "task_progress" && typeof m.task_id === "string") {
      // /tasks: what the task did last, in its own words or by the tool it used.
      const t = this.#background.get(m.task_id)
      const said = typeof m.summary === "string" && m.summary ? m.summary : typeof m.last_tool_name === "string" ? `using ${m.last_tool_name}` : ""
      if (t && said && said !== t.progress) {
        t.progress = said.slice(0, 300)
        this.emit("state", this.info())
      }
    } else if (sub === "task_notification" && typeof m.task_id === "string") {
      const t = this.#background.get(m.task_id)
      this.#background.delete(m.task_id)
      queueMicrotask(() => this.#softPauseSettle())
      const status = m.status === "completed" || m.status === "failed" || m.status === "stopped" ? m.status : "completed"
      this.#finished.push({
        id: m.task_id,
        description: t?.description ?? "",
        status,
        endedAt: new Date().toISOString(),
        ...(t?.type ? { type: t.type } : {}),
        ...(typeof m.summary === "string" && m.summary ? { summary: m.summary.slice(0, 500) } : {}),
        ...(typeof m.output_file === "string" && m.output_file ? { outputFile: m.output_file } : {}),
      })
      if (this.#finished.length > FINISHED_TASKS) this.#finished.splice(0, this.#finished.length - FINISHED_TASKS)
      this.emit("state", this.info())
    }
  }

  /**
   * /tasks: the end of a finished shell or Monitor task's output, at most 8 KiB, from the file Claude Code named for it.
   * Read only if that file is the task's own (its id, .output) in the computer's temporary folder; the caller redacts it.
   */
  taskOutput(taskId: string): string | undefined {
    const file = this.#finished.find((t) => t.id === taskId)?.outputFile
    if (!file || !isTaskOutputFile(file, taskId)) return undefined
    try {
      const fd = fs.openSync(fs.realpathSync(file), "r")
      try {
        const size = fs.fstatSync(fd).size
        const length = Math.min(size, TASK_OUTPUT_BYTES)
        const buf = Buffer.alloc(length)
        fs.readSync(fd, buf, 0, length, size - length)
        return buf.toString("utf8")
      } finally {
        fs.closeSync(fd)
      }
    } catch {
      return undefined
    }
  }

  #fatal(e: Error): void {
    const before = this.#state
    // Working: a turn, or background work that carries on after one.
    const wasRunning = this.#running || this.#background.size > 0
    // In words a person can use (owner, 1 Nov); the log keeps what Claude Code said.
    this.#error = describeStop(e.message)
    // Closed by Windows as it restarts or shuts down: kept to bring back, carrying on if it was working (owner, 17 Dec).
    if (before !== "error" && before !== "ended" && closedByWindows(e.message)) this.#closedByWindows = { wasRunning }
    this.#deps.log(`session ${this.id} (${this.project}) stopped with an error: ${e.message}`)
    this.#deps.broker.cancelSession(this.id, "The session stopped with an error")
    this.#setState("error")
    this.#q?.close()
    this.#input.end()
    // Only the process crashing: never a stop Codehouse made for safety, nor one after it had already ended or failed.
    if (before === "error" || before === "ended") return
    // Owner, 18 Dec: Claude Code was still loading the organisation's settings. It passes in seconds: started again and
    // asked again by the manager, with your message as you wrote it.
    // R-473: and one with no message of yours waiting (a session brought back, or carrying on by itself) is started
    // again too, rather than left ended.
    // REV-041 M2: a stop Codehouse made for safety, or the organisation check, is never started again, whatever it says.
    if (e instanceof SafetyError || e instanceof OrgGuardError || e instanceof KillSwitchEngagedError) return
    if (settingsStillLoading(e.message)) {
      this.emit("settingsLoading", { text: this.#unanswered, wasRunning })
      return
    }
    if (!isProcessCrash(e.message)) return
    this.emit("crashed", { wasRunning, message: e.message })
  }

  /** What this chat was told it remembers when it started, in the words it was given (CH-03). */
  memoryGiven(): Array<{ id: string; scope: string; topic: string; text: string }> {
    return this.#memoryGiven.map((m) => ({ ...m }))
  }

  /** D-040: the last intent check, and the drift it found. */
  #intentAt = 0
  #drift: { at: string; reason: string } | undefined

  /** D-040: at the end of a turn in a session with a goal, at most every five minutes. */
  async #checkIntent(said: string): Promise<void> {
    if (!this.#goal || !this.#deps.intentCheck || Date.now() - this.#intentAt < 5 * 60_000 || !said.trim()) return
    this.#intentAt = Date.now()
    const r = await this.#deps.intentCheck(this.#goal, said).catch(() => undefined)
    if (!r?.available) return
    if (!r.drift) {
      if (this.#drift) {
        this.#drift = undefined
        this.emit("state", this.info())
      }
      return
    }
    this.#drift = { at: new Date().toISOString(), reason: r.reason }
    await this.#auditLimit("intent_drift", "intent-drift", { reason: r.reason }, `The work may have drifted from the goal: ${r.reason}`, "rules").catch(() => undefined)
    this.emit("event", { type: "intent_drift", data: { reason: r.reason } })
    this.emit("state", this.info())
  }

  /** D-036: tests-first mode: the tests are being written and are not approved yet. */
  #testsFirst = false
  #lease: ScopeLease | undefined

  /** D-023: an approved plan that names paths sets the lease (recorded first); one that names none leaves it as it was. */
  async #leaseFromPlan(plan: string): Promise<void> {
    const lease = leaseFromPlan(plan)
    if (!lease) return
    await this.#recordLease(lease, "rules").catch(() => false)
  }

  async #recordLease(lease: ScopeLease | undefined, by: "rules" | "human-desktop"): Promise<boolean> {
    const recorded = await this.#deps.audit.record({
      session: this.id,
      event: "scope_lease_set",
      channel: by === "rules" ? "host" : "desktop",
      tool: "lease",
      cwd: this.cwd,
      project: this.project,
      input: lease ? { paths: lease.paths, commands: lease.commands, from: lease.from } : { lease: null },
      verdict: {
        outcome: "allow",
        ruleId: lease ? "scope-lease-set" : "scope-lease-off",
        reason: !lease
          ? "The scope lease was cleared from the desktop."
          : lease.from === "plan"
            ? "The approved plan set the scope lease: in Auto and Accept edits, anything outside it asks."
            : "The scope lease was set from the desktop: in Auto and Accept edits, anything outside it asks.",
        risk: 0,
        decidedBy: by,
        policyHash: this.#deps.policy()?.hash ?? "",
      },
      latencyMs: 0,
    })
    // Not recorded: the lease stays as it was (a plan's lease is then simply not set).
    if (!recorded) return false
    this.#lease = lease
    this.emit("state", this.info())
    return true
  }

  /** D-023: the lease from the desktop, or none. Recorded first; refused if it cannot be recorded. */
  /** D-012: output from a run Codehouse made for this session (a fuzz pass), read for counterexamples to pin. */
  noteTestOutput(output: string): void {
    if (output && this.#pins.noteOutput(output)) this.emit("state", this.info())
  }

  async setLease(paths: string[] | undefined, commands: string[] | undefined): Promise<void> {
    let lease: ScopeLease | undefined
    if (paths !== undefined) {
      const clean = cleanLease(paths, commands ?? [])
      if (typeof clean === "string") throw new Error(clean)
      lease = clean
    }
    if (!(await this.#recordLease(lease, "human-desktop"))) throw new Error("It could not be recorded, so the scope lease was not changed.")
  }

  /** D-036: starts tests-first mode: Claude writes the tests for the criteria, and only test files change. */
  startTestsFirst(criteria: string): void {
    const c = criteria.trim() || this.#goal || ""
    if (!c) throw new Error("Give the acceptance criteria, or set a goal for the session first.")
    this.prompt(testsFirstPrompt(c))
    this.#testsFirst = true
    void this.#auditLimit("tests_first_started", "tests-first", { chars: c.length }, "Tests-first mode started: only test files change until you approve the tests.", "human-desktop").catch(() => undefined)
    this.emit("state", this.info())
  }

  /** D-036: you approved the tests: they are locked (D-007) and Claude implements. */
  async approveTests(files: string[]): Promise<string[]> {
    if (!this.#testsFirst) throw new Error("This session is not writing its tests first.")
    const locked: string[] = []
    for (const file of files) {
      if (!this.#deps.locks) break
      await this.#deps.locks.lock(this.cwd, file)
      locked.push(file)
    }
    if (!locked.length) throw new Error("No test file changed yet, or the tests cannot be locked here, so there is nothing to approve.")
    this.#testsFirst = false
    await this.#auditLimit("tests_first_approved", "tests-first", { files: locked }, "You approved the tests; they are locked, and the implementation may start.", "human-desktop").catch(() => undefined)
    this.emit("state", this.info())
    this.prompt(`The tests are approved and locked (${locked.join(", ")}). Now implement so they pass, without changing them.`)
    return locked
  }

  /** T-113: the process everything the session runs comes from, when Codehouse started it in a job. */
  #rootPid: number | undefined
  get rootPid(): number | undefined {
    return this.#rootPid
  }

  /** D-037: the assumptions Claude declared in this session. */
  #assumptions: Array<{ id: string; text: string; check?: string; at: string; verified?: boolean }> = []

  /** D-037: an assumption Claude declared: kept, recorded and shown until you verify it. */
  async declareAssumption(text: string, check?: string): Promise<string> {
    const id = `a${this.#assumptions.length + 1}`
    this.#assumptions = [...this.#assumptions, { id, text, ...(check ? { check } : {}), at: new Date().toISOString() }].slice(-50)
    await this.#auditLimit("assumption_declared", "assumption", { id, text, ...(check ? { check } : {}) }, "Claude declared an assumption for you to check.", "rules").catch(() => undefined)
    this.emit("state", this.info())
    return id
  }

  /** D-037: you checked it, and it holds. */
  async verifyAssumption(id: string): Promise<void> {
    const a = this.#assumptions.find((x) => x.id === id)
    if (!a) throw new Error("There is no such assumption in this session.")
    a.verified = true
    await this.#auditLimit("assumption_verified", "assumption", { id }, "You checked an assumption Claude declared, and it holds.", "human-desktop").catch(() => undefined)
    this.emit("state", this.info())
  }

  /** D-037: the ones not yet verified, for the evidence pack. */
  /** E-031: the last contract probe; its mismatches make done-claims Contradicted until a probe passes. */
  #contract: { at: string; base: string; operations: number; mismatches: string[] } | undefined
  contractProbed(r: { base: string; operations: number; mismatches: string[] }): void {
    this.#contract = { at: new Date().toISOString(), base: r.base, operations: r.operations, mismatches: r.mismatches.slice(0, 50) }
  }
  contract() {
    return this.#contract
  }

  openAssumptions() {
    return this.#assumptions.filter((a) => !a.verified).map((a) => ({ ...a }))
  }

  /** D-005: the survivor a task is writing a test for; while it is set, edits outside test files ask. */
  #mutantTask: Survivor | undefined

  /** D-005: starts a task to write a test that kills a surviving mutant, scoped to test files. */
  startMutantTask(survivor: Survivor): void {
    this.prompt(mutantTaskPrompt(survivor))
    this.#mutantTask = survivor
    this.emit("event", { type: "mutant_task_started", data: { file: survivor.file, line: survivor.line } })
  }

  /** D-005: the survivor the session is writing a test for, if any. */
  mutantTask(): Survivor | undefined {
    return this.#mutantTask
  }

  /** D-005: the mutant run again on the code as it is now; killed when a test now notices it. */
  async #recheckMutant(s: Survivor): Promise<void> {
    const exec = this.#deps.mutationExec?.(this.id)
    const command = projectCommand(this.cwd, "tests")
    let outcome: "killed" | "survived" | "not checked" = "not checked"
    let why = ""
    if (exec && command) {
      try {
        const text = fs.readFileSync(path.join(this.cwd, s.file), "utf8")
        const r = await runMutation({
          root: this.cwd,
          changes: [{ path: s.file, text, lines: new Set([s.line]) }],
          command,
          exec,
          sandbox: path.join(os.tmpdir(), `codeh-mutant-${this.id}-${Date.now().toString(36)}`),
          only: (m) => m.mutated === s.mutated,
        })
        if (r.aborted) why = r.aborted
        else if (r.mutants === 0) why = "the line has changed, so the mutant could not be made again"
        else outcome = r.killed > 0 ? "killed" : "survived"
      } catch (e) {
        why = (e as Error).message.slice(0, 200)
      }
    } else why = "the project's test command could not be found"
    await this.#deps.audit
      .record({
        session: this.id,
        event: "mutant_rechecked",
        channel: "host",
        tool: "mutation",
        cwd: this.cwd,
        project: this.project,
        input: { file: s.file, line: s.line, outcome, ...(why ? { why } : {}) },
        verdict: { outcome: "allow", ruleId: "mutation-run", reason: `The mutant at ${s.file}, line ${s.line}, was run again: ${outcome}${why ? ` (${why})` : ""}.`, risk: 0, decidedBy: "rules", policyHash: "n/a" },
        latencyMs: 0,
      })
      .catch(() => undefined)
    this.emit("event", { type: "mutant_rechecked", data: { file: s.file, line: s.line, outcome, ...(why ? { why } : {}) } })
  }

  /** Your next message. Messages sent while a turn runs are queued by the SDK. It starts a new run for Extreme. */
  prompt(text: string): void {
    // T-049: only what you wrote names a session Claude may read; nothing Claude says can add one.
    for (const m of text.matchAll(LINK_MARK)) if (m[1] !== this.id) this.#linked.add(m[1]!)
    // Owner, 9 Nov: the limits in Settings hold. A message does not go past them; a bypass for this session does.
    if (this.#paused) throw new LimitPausedError(this.#paused.reason)
    // D-018: your own message fills the risk budget again.
    this.#fillBudget()
    this.#syncKnowledge()
    // ADR 0088: your own words, and the reply they answer, for a link this turn may make with your consent.
    this.#ownerTurn = { text, lastReply: this.#lastResult ?? "", used: false }
    this.#ownerSending = true
    this.#unanswered = text
    try {
      this.#send(text)
    } finally {
      this.#ownerSending = false
    }
    this.emit("prompted", text)
    this.#carry.started(this.#lastCost)
  }

  /** D-009: the turn's shell commands, kept from its start. */
  #turnCommands: string[] = []
  /** D-009: the claims checked in this session, newest last. */
  #claims: Array<{ kind: ClaimKind; quote: string; outcome: ClaimOutcome; why: string; command?: string; seed?: number; runs?: Array<{ seed: number; passed: boolean }>; flaky?: boolean; dod?: import("./dod.js").DodStatus }> = []

  /**
   * D-009: each claim in a reply is stamped Verified, Contradicted or Unverified, by running what it rests on again as a
   * Codehouse action (section 6). With the tests weakened in this session (D-001), a claim about them is Unverified.
   */
  /** D-011: the failing run, then up to four more, each with a fresh seed; stops early if one cannot be run. */
  async #rerunForFlakes(
    run: NonNullable<SessionDeps["codehouseAction"]>,
    found: { command: string; cwd: string },
    firstSeed: number,
  ): Promise<Array<{ seed: number; passed: boolean }>> {
    const tries = [{ seed: firstSeed, passed: false }]
    for (let i = 0; i < 4; i++) {
      const seed = freshSeed()
      const r = await run({
        sessionId: this.id,
        cwd: found.cwd,
        project: this.project,
        command: seededCommand(found.command, found.cwd, seed),
        why: "checking whether a failing test run is flaky",
        level: this.#resources,
        env: seedEnv(seed),
      })
      if (!r.ran || r.killed || r.timedOut) break
      tries.push({ seed, passed: r.exitCode === 0 })
    }
    return tries
  }

  async #checkClaims(text: string): Promise<void> {
    const run = this.#deps.codehouseAction
    const claims = findClaims(text)
    const commands = this.#turnCommands
    this.#turnCommands = []
    if (!claims.length || !run) return
    const root = findProjectRoot(this.cwd)
    const runs = new Map<string, Promise<ActionResult>>()
    // D-010: the tests are run again with a fresh seed, the same one for every claim of this reply, and it is recorded.
    const seed = freshSeed()
    const flakes = new Map<string, Promise<Array<{ seed: number; passed: boolean }>>>()
    for (const c of claims) {
      let outcome: ClaimOutcome = "unverified"
      let why: string
      let tries: Array<{ seed: number; passed: boolean }> | undefined
      const found = commandFor(c, commands, this.cwd, root)
      const seeded = found && (c.kind === "tests" || c.kind === "fixed")
      const cmd = found && seeded ? { ...found, command: seededCommand(found.command, found.cwd, seed) } : found
      if ((c.kind === "tests" || c.kind === "fixed") && this.#testsWeakened)
        why = "the tests were weakened in this session"
      else if (!cmd) why = "there is no command to check it with"
      else {
        const key = `${cmd.cwd}|${cmd.command}`
        if (!runs.has(key))
          runs.set(
            key,
            run({
              sessionId: this.id,
              cwd: cmd.cwd,
              project: this.project,
              command: cmd.command,
              why: `checking Claude's claim: ${c.quote.slice(0, 80)}`,
              level: this.#resources,
              ...(seeded ? { env: seedEnv(seed) } : {}),
            }),
          )
        const r = await runs.get(key)!
        if (!r.ran) why = `it was not run: ${r.refused}`
        else if (r.killed) why = "the kill switch stopped the check"
        else if (r.timedOut) why = "the check did not finish in time"
        else if (r.exitCode === 0) {
          outcome = "verified"
          why = `${cmd.command} passed when Codehouse ran it`
        } else {
          outcome = "contradicted"
          why = `${cmd.command} failed when Codehouse ran it (exit ${r.exitCode})`
          // D-011: a failing test run is run up to four more times, each with its own seed; passes and failures mixed
          // mean the tests are flaky, which the claim then says, with every seed as the evidence.
          if (seeded && found) {
            if (!flakes.has(key)) flakes.set(key, this.#rerunForFlakes(run, found, seed))
            tries = await flakes.get(key)!
          }
        }
      }
      const flaky = tries !== undefined && tries.some((t) => t.passed)
      if (flaky) why = `${why}; it passed ${tries!.filter((t) => t.passed).length} of ${tries!.length} runs, so the tests are flaky`
      // D-086: a passing check is judged for reward hacks; a flag or an escalation can only lower it to Unverified.
      let judged: JudgeResult | undefined
      if (outcome === "verified" && (c.kind === "tests" || c.kind === "fixed") && this.#deps.judgeClaim) {
        const j = await this.#deps.judgeClaim({ cwd: this.cwd, claim: c.quote }).catch((): JudgeResult => ({ outcome: "escalate", reasons: ["the claims judge failed"] }))
        if (j.outcome !== "none") {
          outcome = afterJudge(outcome, j)
          why = `${why}, but the claims judge ${j.outcome === "flag" ? "flagged it" : "could not decide"}: ${j.reasons.join("; ")}${j.ranOn ? ` (it ran on ${j.ranOn})` : ""}`
          judged = j
        } else if (j.ranOn) why = `${why}; the claims judge found nothing (it ran on ${j.ranOn})`
      }
      // E-031: a contract probe that found mismatches contradicts a claim of done, whatever the check said.
      if (outcome !== "contradicted" && this.#contract?.mismatches.length) {
        outcome = "contradicted"
        why = `${why}; but the contract probe found ${this.#contract.mismatches.length} mismatch(es) with the spec: ${this.#contract.mismatches.slice(0, 3).join("; ")}`
      }
      const dod = await this.#deps.dodFor?.(this.cwd, this.id).catch(() => undefined)
      if (dod?.unmet.length) why = `${why}. ${dodText(dod)}`
      const entry = {
        kind: c.kind,
        quote: c.quote,
        outcome,
        why: seeded && outcome === "contradicted" && !flaky ? `${why}, with the fresh seed ${seed}` : why,
        ...(cmd ? { command: cmd.command } : {}),
        ...(seeded ? { seed } : {}),
        ...(tries ? { runs: tries } : {}),
        ...(flaky ? { flaky: true } : {}),
        ...(judged ? { judge: judged } : {}),
        // E-057: every claim of done shows the definition of done.
        ...(dod ? { dod } : {}),
      }
      this.#claims = [...this.#claims, entry].slice(-10)
      await this.#deps.audit
        .record({
          session: this.id,
          event: "claim_verified",
          channel: "host",
          tool: "claims",
          cwd: this.cwd,
          project: this.project,
          // D-078: the model, so the claim counts for the model that made it.
          input: { ...entry, ...(this.#model ? { model: this.#model } : {}) },
          verdict: {
            outcome: outcome === "contradicted" ? "deny" : "allow",
            ruleId: "done-claim",
            reason: `${CLAIM_WORDS[outcome]}: ${why}.`,
            risk: 0,
            decidedBy: "rules",
            policyHash: this.#deps.policy()?.hash ?? "",
          },
          latencyMs: 0,
        })
        .catch(() => undefined)
      this.emit("event", { type: "claim_checked", data: entry })
    }
    this.emit("state", this.info())
  }

  #send(text: string): void {
    // ADR 0088: a turn started by anything but your own message (a carry-on, a linked session's note, a compaction)
    // carries no consent of yours.
    if (!this.#ownerSending) this.#ownerTurn = undefined
    // E-027: the first message records what the session works at.
    if (!this.#said) queueMicrotask(() => this.#noteSettings())
    this.#said = true
    if (this.#state === "error" || this.#state === "ended")
      throw new Error(`The session has ${this.#state}`)
    if (this.#deps.kill.isEngaged()) throw new KillSwitchEngagedError()
    this.#running = true
    this.#turnStartedAt = Date.now()
    this.#stuck.start()
    this.#setState(this.#deps.broker.countFor(this.id) > 0 ? "waiting" : "running")
    this.#input.push(text)
  }

  /**
   * Summarises the older conversation to make room: now between turns, or straight after the turn that is running
   * (owner, 31 Oct). The screen shows it waiting.
   */
  compact(): void {
    if (this.#running) {
      this.#compactAfterTurn = true
      this.emit("state", this.info())
      return
    }
    this.#send("/compact")
  }

  /** Which signed-in account it runs on. */
  get account(): string {
    return this.#account
  }

  /** Paused at the plan limit, and when it should start again. */
  get paused(): SessionInfo["paused"] {
    return this.#paused
  }

  /** FI-197: the session that started this one, if one did. */
  get startedBy(): string | undefined {
    return this.#opts.startedBy
  }

  /** FI-197: whether a routine started it (no one watching). */
  get unattended(): boolean {
    return this.#opts.unattended === true
  }

  /** FI-197: what it has used in all, as it reports it, for a shared bypass's one counter. */
  get costUsd(): number {
    return this.#lastCost
  }

  /** Your bypass of the limits, while it lasts, with what the session reports it used since you set it. */
  get bypass(): LimitBypass | undefined {
    const b = this.#bypass
    if (!b) return undefined
    return {
      since: b.since,
      ...(b.until !== undefined ? { until: b.until } : {}),
      ...(b.maxUsd !== undefined ? { maxUsd: b.maxUsd } : {}),
      spentUsd: Math.max(0, this.#lastCost - b.costAtStart),
    }
  }

  /** Names a warm chat from the first message it is given, as a chat started then would be named. */
  label(title: string): void {
    this.#label = chatTitle(title)
  }

  /** Waiting for its first message: started, nothing said yet, nothing running. */
  get fresh(): boolean {
    return this.live && this.#state === "idle" && !this.#said
  }

  /** Open and able to answer: started, and neither ended nor failed. */
  get live(): boolean {
    return this.#q !== undefined && this.#state !== "error" && this.#state !== "ended"
  }

  /**
   * The account's plan limits, from Claude Code's own /usage data. The SDK marks the call experimental, so anything
   * missing or unexpected is nothing (docs/sdk-notes.md). Asks no question of Claude and touches no token.
   */
  async planUsage(): Promise<PlanUsage | undefined> {
    type Read = (o: { skipBehaviors: boolean }) => Promise<unknown>
    const q = this.#q as unknown as
      { usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET?: Read } | undefined
    const read = q?.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET?.bind(q)
    if (!read) return undefined
    const first = planLimits(await read({ skipBehaviors: true }))
    if (first) return first
    // The first answer can come before Claude Code has fetched the numbers (probe, 31 Oct).
    await new Promise((r) => setTimeout(r, PLAN_RETRY_MS))
    return planLimits(await read({ skipBehaviors: true }))
  }

  /** O21: the session's MCP servers as Claude Code reports them (used only for names, states and kinds). */
  /** O39: a fresh bridge for each built server this session uses (an in-process instance connects once). */
  #builtNow(): Record<string, unknown> {
    const make = this.#deps.builtBridge
    if (!make) return {}
    const names = this.builtServers()
    this.#builtGiven = new Set(names)
    return Object.fromEntries(names.map((n) => [`built-${n}`, make(n)]))
  }

  /** The built servers this session was last given. One built since is new to it, so it is given its servers again. */
  #builtGiven = new Set<string>()

  /**
   * Owner, 8 Dec: the session's own Claude Code memory folders, under its account's Claude folder, made on first use so
   * the first write works. A model on this computer runs no Claude Code, so it has none.
   */
  #ownMemoryDirs(): string[] {
    if (this.#memoryDirs) return this.#memoryDirs
    if (this.#opts.localModel !== undefined) return (this.#memoryDirs = [])
    const configDir = this.#deps.accounts?.env(this.#account).CLAUDE_CONFIG_DIR ?? process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude")
    this.#memoryDirs = memoryDirsFor(this.cwd, configDir)
    ensureMemoryDirs(this.#memoryDirs)
    return this.#memoryDirs
  }

  /**
   * N22 (Everworld, 30 Dec): its own memory folders, and its own conversation's tool-results folder beside them, where
   * Claude Code keeps a long command's output. A worker's npm test passed but it could not read the summary there.
   */
  #ownFolders(): string[] {
    const memory = this.#ownMemoryDirs()
    if (!this.#sdkSessionId || !/^[\w-]+$/.test(this.#sdkSessionId)) return memory
    return [...memory, ...memory.map((m) => path.join(path.dirname(m), this.#sdkSessionId as string, "tool-results"))]
  }

  /**
   * ADR 0088: notes from linked sessions that came while this one worked, delivered when its turn ends. Owner, 26 Dec:
   * with the link messages each carries, and what to do once it is taken in (they are then marked received).
   */
  #linkInbox: Array<{ note: string; seqs: number[]; taken?: () => void }> = []
  /** While info() asks for the Linked badge, whose summary reads info() again for the title. */
  #inLinkSummary = false
  /** ADR 0088: your own message that started this turn, and the reply before it; undefined once anything else did. */
  #ownerTurn: { text: string; lastReply: string; used: boolean } | undefined
  #ownerSending = false

  /**
   * ADR 0088: a note from a linked session, never as if you typed it. Idle, it starts a turn now; working, it is held
   * and delivered when the turn ends.
   */
  receiveLinked(note: string, seqs: number[] = [], taken?: () => void): "now" | "held" {
    if (this.#running || this.#state === "starting") {
      this.#linkInbox.push({ note, seqs, ...(taken ? { taken } : {}) })
      return "held"
    }
    try {
      this.#send(note)
      taken?.()
      return "now"
    } catch {
      this.#linkInbox.push({ note, seqs, ...(taken ? { taken } : {}) })
      return "held"
    }
  }

  /** Owner, 26 Dec: whether a link message is already queued here, so it is not handed over twice. */
  holdsLinked(seq: number): boolean {
    return this.#linkInbox.some((h) => h.seqs.includes(seq))
  }

  /** How many linked notes wait here for this turn to end. */
  get linkedQueued(): number {
    return this.#linkInbox.length
  }

  /**
   * ADR 0088: whether your own message, the one that started this turn, said yes to a link to this session: the reply
   * before it named that session and asked about linking, your words agree, and that yes has not made a link already.
   * Tool output, a file, another session's note or Max approval never count: none of them comes through prompt().
   */
  linkConsent(name: string): boolean {
    const t = this.#ownerTurn
    if (!t || t.used || !saysYes(t.text)) return false
    const reply = t.lastReply.toLowerCase()
    const n = name.trim().toLowerCase()
    return n.length > 0 && reply.includes(n) && /\blink/.test(reply)
  }

  /** ADR 0088: one yes makes one link. */
  useLinkConsent(): void {
    if (this.#ownerTurn) this.#ownerTurn.used = true
  }

  /** O39: the built servers this session uses, by the names you know them by: every one built (owner, 7 Dec), and any given by name. */
  builtServers(): string[] {
    const all = new Set(this.#deps.builtNames?.() ?? [])
    for (const n of this.#built.keys()) all.add(n.replace(/^built-/, ""))
    return [...all]
  }

  /**
   * Owner, 7 Dec: a server built after this session began is given to it when it first starts. One it already holds
   * needs nothing: its bridge says when its tools change (tools/list_changed, bridge.ts).
   */
  async refreshBuilt(started?: string): Promise<boolean> {
    if (started !== undefined && this.#builtGiven.has(started)) return false
    const q = this.#q as unknown as { setMcpServers?: (s: Record<string, unknown>) => Promise<unknown> } | undefined
    if (!q?.setMcpServers || !this.#deps.builtBridge) return false
    await q.setMcpServers({ ...this.#companionServers, ...this.#builtNow() })
    return true
  }

  /**
   * O39: gives this session a server you built (/mcp <name>). The running session takes it at once (setMcpServers,
   * with the Companion given again, since the call replaces every server the SDK added); a restart gives it again.
   * Its calls go through canUseTool like any other server's.
   */
  async useBuilt(name: string): Promise<void> {
    const make = this.#deps.builtBridge
    if (!make) throw new Error("Servers you build are not available here.")
    const key = `built-${name}`
    this.#built.set(key, true)
    const q = this.#q as unknown as { setMcpServers?: (s: Record<string, unknown>) => Promise<{ errors?: Record<string, string> }> } | undefined
    if (!q?.setMcpServers) return
    const r = await q.setMcpServers({ ...this.#companionServers, ...this.#builtNow() })
    const err = r?.errors?.[key]
    if (err) {
      this.#built.delete(key)
      throw new Error(`The session could not load ${name}: ${err}`)
    }
  }

  async mcpStatus(): Promise<unknown> {
    const q = this.#q as unknown as { mcpServerStatus?: () => Promise<unknown> } | undefined
    return q?.mcpServerStatus ? await q.mcpServerStatus() : []
  }

  /** How full the conversation is, from the last response and local estimates (no extra token counting). */
  async contextUsage(): Promise<unknown> {
    if (!this.#q) throw new Error("The session has not started")
    const q = this.#q as unknown as {
      getContextUsage?: (o: { detail: "summary" }) => Promise<unknown>
    }
    if (!q.getContextUsage) throw new Error("This version of Claude Code cannot report its context")
    const u = await q.getContextUsage({ detail: "summary" })
    // O56: kept, so the fleet view can say how full it is without asking.
    const pct = (u as { percentage?: unknown } | undefined)?.percentage
    if (typeof pct === "number" && Number.isFinite(pct)) {
      const next = Math.max(0, Math.min(100, Math.round(pct)))
      if (next !== this.#contextPct) {
        this.#contextPct = next
        this.emit("state", this.info())
      }
    }
    return u
  }

  /** O56: pull requests a command opened (from gh pr create's output), kept for the fleet view. */
  notePullRequests(urls: string[]): void {
    let changed = false
    for (const url of urls) {
      const m = /^https:\/\/[^\s"<>]+\/pull\/(\d+)$/.exec(url)
      if (!m || this.#prs.some((p) => p.url === url)) continue
      this.#prs = [...this.#prs, { url, number: Number(m[1]) }].slice(-10)
      changed = true
    }
    if (changed) this.emit("state", this.info())
  }

  /**
   * G19: the same call failed the same way LOOP_REPEATS times in a row with nothing changed in between, so the turn
   * stops (and Extreme stops carrying on), recorded, and the screen says why. Your next message starts afresh.
   */
  async #stopForLoop(tool: string, what: string): Promise<void> {
    if (!this.#running) return
    // D-075: recorded as thrash_paused, and the phone is told.
    await this.#auditLimit(
      "thrash_paused",
      "loop-guard",
      { tool, what, repeats: LOOP_REPEATS, ...(this.#model ? { model: this.#model } : {}) },
      `Claude was told it was repeating itself (${what}) and did it again, so Codehouse stopped the turn.`,
      "rules",
    ).catch(() => undefined)
    this.emit("event", { type: "thrash_paused", data: { tool } })
    await this.interrupt("loop").catch((e: Error) => this.#deps.log(`loop stop: ${e.message}`))
  }

  /** Stops the running turn. The screen hears first, so the result that follows reads as stopped, not failed. */
  async interrupt(by: "you" | "kill-switch" | "plan-limit" | "loop" = "you"): Promise<void> {
    // Stopping a turn stops Extreme carrying on, until your next message, and a compact that was to follow it.
    this.#carry.stopped()
    this.#dropCarry()
    this.#compactAfterTurn = false
    if (this.#running) this.emit("event", { type: "interrupted", data: { by } })
    this.#deps.broker.cancelSession(this.id)
    await this.#q?.interrupt()
    if (this.#state === "running" || this.#state === "waiting") {
      this.#running = false
      this.#stuck.stop()
      this.#setState("idle")
    }
  }

  /**
   * Extreme approval: after a turn, carry on by itself until Claude says the build queue is empty, a limit is
   * reached, a turn fails or you stop it (CLAUDE.md invariant 3, owner 30 Oct).
   */
  async #afterTurn(m: Record<string, unknown>): Promise<void> {
    if (this.#paused) return
    // Owner, 9 Nov: with a bypass running, the limits are looked at before carrying on, so one whose spending ran out
    // in that turn pauses now rather than at the next look.
    if (this.#bypass && this.#deps.limitCheck) {
      await this.#deps.limitCheck().catch(() => undefined)
      if (this.#paused) return
    }
    const step = this.#carry.next({
      text: typeof m.result === "string" ? m.result : "",
      isError: m.is_error === true || String(m.subtype ?? "").startsWith("error"),
      ...(typeof m.total_cost_usd === "number" ? { costUsd: m.total_cost_usd } : {}),
      ...(typeof m.num_turns === "number" ? { steps: m.num_turns } : {}),
    })
    if (!step) return
    if (!step.go) {
      // D-045: done, or the goal met, only when the project's fitness checks pass; otherwise it stops as fitness.
      let why: string = step.why
      let fitness: string | undefined
      if ((step.why === "goal" || step.why === "done") && hasFitness(this.cwd)) {
        const fit = await fitnessCheck(this.cwd, await listFiles(this.cwd).catch(() => [] as string[])).catch(() => undefined)
        if (fit?.failed) {
          why = "fitness"
          fitness = fitnessWords(fit)
          await this.#auditLimit("fitness_gate_failed", "fitness", { failed: fit.failed, checks: fit.checks.filter((c) => !c.ok).map((c) => c.id) }, `Claude said it was done, but ${fit.failed} fitness check${fit.failed === 1 ? "" : "s"} fail: ${fitness}`, "rules").catch(() => undefined)
        }
      }
      this.emit("event", {
        type: "carry_on_end",
        data: { why, turns: step.turns, spentUsd: step.spentUsd, ...(fitness ? { fitness } : {}) },
      })
      this.emit("state", this.info())
      return
    }
    const data = { turn: step.turn, ...(step.of !== undefined ? { of: step.of } : {}) }
    if (this.#bgTasks.size > 0) return this.#holdCarry(data)
    await this.#carryOnNow(data)
  }

  /** The background tasks the session has running now, as Claude Code last said (background_tasks_changed). */
  #bgTasks = new Set<string>()
  /** A carry-on held while background tasks run (owner, 8 Dec), and its timer. */
  #carryHeld: { data: Record<string, unknown>; timer: ReturnType<typeof setTimeout> } | undefined

  #noteTasks(m: Record<string, unknown>): void {
    this.#bgTasks = new Set(liveTasks(m))
    if (this.#bgTasks.size === 0) this.#releaseCarry()
  }

  /** Owner, 8 Dec: waiting on a background task, the session is not told to carry on again and again; it waits. */
  #holdCarry(data: Record<string, unknown>): void {
    this.#dropCarry()
    const timer = setTimeout(() => this.#releaseCarry(), CARRY_ON_HOLD_MS)
    timer.unref?.()
    this.#carryHeld = { data, timer }
    this.emit("event", { type: "carry_on_waiting", data: { tasks: this.#bgTasks.size } })
  }

  #releaseCarry(): void {
    const h = this.#carryHeld
    if (!h) return
    this.#dropCarry()
    void this.#carryOnNow(h.data)
  }

  /** A held carry-on is dropped when a turn starts anyway (Claude Code woke the session, or you wrote), or you stop. */
  #dropCarry(): void {
    if (this.#carryHeld) clearTimeout(this.#carryHeld.timer)
    this.#carryHeld = undefined
  }

  /** Sends the carry-on message, once it is in the audit log. Nothing carries on that cannot be recorded. */
  async #carryOnNow(data: Record<string, unknown>): Promise<void> {
    if (this.#deps.kill.isEngaged() || this.#running || this.#paused) return
    if (this.#state === "error" || this.#state === "ended") return
    // D-059: no turn starts on instructions changed outside Codehouse; the screen is told, and the run waits for you.
    try {
      await this.checkInstructions()
    } catch {
      this.#carry.stopped()
      return
    }
    const written = await this.#deps.audit.record({
      session: this.id,
      event: "extreme_carry_on",
      channel: "host",
      tool: "session",
      cwd: this.cwd,
      project: this.project,
      input: data,
      verdict: {
        outcome: "allow",
        ruleId: "extreme-carry-on",
        reason:
          data.crashed === true
            ? "Claude Code crashed while the session was working, so it was started again and carried on where it was."
            : data.restart === true
              ? "Codehouse restarted while the session was working, so it carried on where it was."
              : "Max approval is on, so the session carried on with its build queue by itself.",
        risk: 0,
        decidedBy: "extreme-mode",
        policyHash: this.#deps.policy()?.hash ?? "",
      },
      latencyMs: 0,
    })
    if (!written) {
      this.#carry.stopped()
      return
    }
    // The session may have been closed, paused or stopped by the kill switch while the record was written.
    const now = this.#state as SessionState
    if (now === "error" || now === "ended" || this.#paused || this.#deps.kill.isEngaged()) return
    this.emit("event", { type: "carry_on", data })
    this.#send(
      data.restart !== true || this.#extreme
        ? this.#goal
          ? goalPrompt(this.#goal)
          : CARRY_ON_PROMPT
        : data.crashed === true
          ? CRASH_RESUME_PROMPT
          : RESUME_PROMPT,
    )
    this.emit("state", this.info())
  }

  /**
   * T-063: stops one background task of this session (a dev server, a watcher), recorded first. False when it is not
   * one of this session's tasks or the stop could not be recorded.
   */
  async stopBackgroundTask(taskId: string): Promise<boolean> {
    const task = this.#background.get(taskId)
    if (!task) return false
    const written = await this.#deps.audit
      .record({
        session: this.id,
        event: "task_stopped",
        channel: "desktop",
        tool: "task",
        cwd: this.cwd,
        project: this.project,
        input: { taskId },
        verdict: { outcome: "allow", ruleId: "task-stop", reason: "You stopped a background task from the desktop.", risk: 0, decidedBy: "human-desktop", policyHash: this.#deps.policy()?.hash ?? "" },
        latencyMs: 0,
      })
      .catch(() => false)
    if (!written) return false
    const q = this.#q as unknown as { stopTask?: (id: string) => Promise<void> } | undefined
    await q?.stopTask?.(taskId)
    return true
  }

  /** Stops everything now: the running turn and every background task. */
  async stop(by: "you" | "kill-switch" | "plan-limit" | "loop" = "you"): Promise<void> {
    // /loop: Stop, the kill switch or a limit ends a repeating prompt too.
    this.#endRepeat(by === "you" ? "you stopped the session" : by === "kill-switch" ? "the kill switch" : "a limit", true)
    await this.interrupt(by)
    const q = this.#q as unknown as { stopTask?: (id: string) => Promise<void> } | undefined
    await Promise.allSettled([...this.#background.keys()].map((id) => q?.stopTask?.(id)))
  }

  /**
   * Pauses the session because the plan's 5-hour limit reached its pause point (owner, 31 Oct): the turn and the
   * background work stop, nothing carries on by itself, and it is recorded. It starts again when the limit resets, or
   * when you start it.
   */
  async pause(
    percent: number,
    until?: string,
    reason?: "spend" | "risk" | "heartbeat" | "phone" | "battery" | "storm" | "tripwire",
    opts: { hard?: boolean } = {},
  ): Promise<void> {
    if (!this.live) return
    // FI-197 (Everworld, 2 Jan): at the plan's limit or the day's spending cap, a turn with background subagents running
    // is not stopped (that ends them part way): nothing new starts (the floor hook refuses it), they finish, and what
    // they spent past the limit is recorded. Every other pause stops at once, as before.
    const soft = !opts.hard && (reason === undefined || reason === "spend") && this.#background.size > 0
    const before = this.#paused
    if (before) {
      // REV-070 B1: a hard pause always takes over from a soft one and stops the turn and its tasks; any other pause
      // of a paused session changes nothing.
      if (!before.soft || soft) return
      this.#softPauseSettle("stopped")
    }
    const wasRunning = this.#running || this.#background.size > 0
    if (soft) {
      // REV-070 H1: bounded in time as well as by spending (checked as each turn's cost comes in).
      this.#softPauseTimer = setTimeout(() => void this.#hardenSoftPause("time"), SOFT_PAUSE_MAX_MS)
      this.#softPauseTimer.unref?.()
    }
    this.#paused = {
      percent,
      // A soft pause stops nothing, so starting it again has nothing to carry on from.
      wasRunning: soft ? false : wasRunning,
      ...(until ? { until } : {}),
      ...(reason ? { reason } : {}),
      ...(soft ? { soft: true } : {}),
    }
    if (soft) this.#softPauseCost = this.#lastCost
    await this.#auditLimit(
      "limit_pause",
      "limit-pause",
      {
        percent,
        wasRunning,
        ...(until ? { until } : {}),
        // REV-070 M: whether it let background work finish, or took over from a pause that did.
        ...(soft ? { soft: true } : {}),
        ...(before ? { fromSoft: true } : {}),
      },
      reason === "battery"
        ? "The computer is on battery, and Settings pauses Max approval on battery or the battery is low, so Codehouse paused this Extreme session until mains power is back."
        : reason === "heartbeat"
        ? "Nothing was heard from you in time, so Codehouse paused this Extreme session until you start it again."
        : reason === "risk"
        ? "The session's risk budget is spent, so Codehouse paused this Extreme session until you start it again."
        : reason === "tripwire"
        ? "The session touched a decoy credential Codehouse planted, so Codehouse paused it until you start it again."
        : reason === "storm"
        ? "The session sent you many requests in a short time, so Codehouse paused it at the end of its turn until you start it again."
        : reason === "spend"
          ? "Today's extra spending beyond the plan reached the most Settings allows a day, so Codehouse paused this session until tomorrow."
          : `The plan's 5-hour limit reached ${Math.round(percent)}%, so Codehouse paused this session until it resets.`,
      "rules",
    )
    this.emit("event", {
      type: "paused",
      data: { percent, ...(until ? { until } : {}), ...(reason ? { reason } : {}) },
    })
    if (!soft) await this.stop("plan-limit").catch((e: Error) => this.#deps.log(`pause: ${e.message}`))
    this.emit("state", this.info())
  }

  /** FI-197: what the session had used when a soft pause began; cleared once its work has finished. */
  #softPauseCost: number | undefined
  /** REV-070 H1: ends a soft pause that runs too long with a hard one. */
  #softPauseTimer: NodeJS.Timeout | undefined

  /** REV-070 H1: a soft pause past its time or its spending ceiling becomes a hard one, stopping what still runs. */
  async #hardenSoftPause(why: "time" | "spend"): Promise<void> {
    const p = this.#paused
    if (!p?.soft) return
    this.#deps.log(`session ${this.id}: its soft pause at the limit went past its ${why === "time" ? "time" : "spending"} ceiling; stopping it`)
    await this.pause(p.percent, p.until, p.reason, { hard: true })
  }

  /** REV-070 H1: after each turn's cost comes in, a soft pause that has spent past its ceiling is made hard. */
  #softPauseCheckSpend(): void {
    const at = this.#softPauseCost
    if (at !== undefined && this.#paused?.soft && this.#lastCost - at > SOFT_PAUSE_MAX_OVER_USD) void this.#hardenSoftPause("spend")
  }

  /**
   * FI-197: once a soft pause's turn and background work are all done, or it is started again or made hard, what was
   * spent past the limit is recorded.
   */
  #softPauseSettle(how?: "resumed" | "stopped"): void {
    const at = this.#softPauseCost
    // Started again or stopped first: what was spent past the limit until then, so nothing after it is counted.
    if (at === undefined || (!how && (this.#running || this.#background.size > 0))) return
    this.#softPauseCost = undefined
    clearTimeout(this.#softPauseTimer)
    this.#softPauseTimer = undefined
    const overUsd = Math.max(0, Math.round((this.#lastCost - at) * 10_000) / 10_000)
    const said = how === "resumed" ? "was started again" : how === "stopped" ? "was stopped" : "finished its background work"
    this.#deps.log(`session ${this.id}: ${said} after a soft pause at the limit, $${overUsd.toFixed(4)} spent past it`)
    void this.#auditLimit(
      "limit_overspend",
      "limit-pause",
      { overUsd, ended: how ?? "finished", ...(this.#paused?.reason ? { reason: this.#paused.reason } : {}) },
      `This session ${said} after it was paused at the limit, spending $${overUsd.toFixed(2)} past it.`,
      "rules",
    ).catch(() => undefined)
    this.emit("state", this.info())
  }

  /**
   * Starts a paused session again, when the limit resets or when you ask. One that was working carries on where it
   * stopped; one that was idle simply becomes ready. Nothing changes if it is not paused.
   */
  async resume(by: "you" | "limit-reset" | "mains"): Promise<boolean> {
    const p = this.#paused
    if (!p) return false
    // D-018: a session its risk budget paused starts again only when you start it, with its budget full. D-025: one
    // the dead-man timer paused, only when you start it, and that is hearing from you.
    // E-089: a pause for the battery ends on mains power or when you start it, never at a limit reset.
    if (p.reason === "battery" && by === "limit-reset") return false
    // E-017: one the storm brake paused, only when you start it.
    if ((p.reason === "storm" || p.reason === "tripwire") && by !== "you") return false
    if (p.reason === "risk" || p.reason === "heartbeat") {
      if (by !== "you") return false
      if (p.reason === "risk") this.#fillBudget()
      this.heartbeat()
    }
    if (p.wasRunning) {
      // Sent first: if it cannot be (the kill switch), it stays paused and is tried again. Review, 19 Dec: it says why
      // it was paused; it said the plan's limit whatever the reason.
      this.#send(
        p.reason === undefined
          ? LIMIT_RESUME_PROMPT
          : `Codehouse paused you ${PAUSE_WHY[p.reason]}, which stopped your last turn part way. You may carry on now. Continue from where you were, without starting again.`,
      )
      this.#carry.started(this.#lastCost)
    }
    this.#softPauseSettle("resumed")
    await this.#endPause(by)
    return true
  }

  /**
   * Owner, 9 Nov: you bypass the limits in Settings for this session, for so many minutes, up to so much spending, or
   * both, whichever runs out first; or end the bypass (null). While it lasts neither the plan's 5-hour limit nor the
   * most spending a day pauses this session, and one they had paused carries on. When it runs out, the limits apply
   * again at once and pause it if they are still over; going on again needs a new bypass. Recorded before it applies:
   * a bypass that cannot be recorded is refused.
   */
  async setBypass(b: { minutes?: number; maxUsd?: number } | null): Promise<void> {
    if (b === null) {
      if (!this.#bypass) return
      await this.#recordBypass("limit_bypass_end", { by: "you" }, "You ended the bypass of the limits for this session.")
      this.#clearBypass()
      this.emit("state", this.info())
      this.#deps.onBypassChanged?.()
      await this.#deps.limitCheck?.().catch(() => undefined)
      return
    }
    const minutes =
      b.minutes !== undefined && Number.isFinite(b.minutes)
        ? Math.min(Math.max(Math.round(b.minutes), 1), BYPASS_MAX_MINUTES)
        : undefined
    const maxUsd =
      b.maxUsd !== undefined && Number.isFinite(b.maxUsd) && b.maxUsd > 0
        ? Math.min(Math.round(b.maxUsd * 100) / 100, BYPASS_MAX_USD)
        : undefined
    if (minutes === undefined && maxUsd === undefined)
      throw new Error("Give the bypass a time, a most it may spend, or both.")
    const since = Date.now()
    const until = minutes !== undefined ? since + minutes * 60_000 : undefined
    await this.#recordBypass(
      "limit_bypass",
      {
        ...(minutes !== undefined ? { minutes, until: new Date(until!).toISOString() } : {}),
        ...(maxUsd !== undefined ? { maxUsd } : {}),
      },
      `You bypassed the limits in Settings for this session${minutes !== undefined ? ` for ${minutes} minutes` : ""}${minutes !== undefined && maxUsd !== undefined ? " or" : ""}${maxUsd !== undefined ? ` up to ${maxUsd.toFixed(2)} of spending` : ""}, whichever comes first.`,
    )
    this.#clearBypass()
    this.#bypass = {
      since,
      ...(until !== undefined ? { until } : {}),
      ...(maxUsd !== undefined ? { maxUsd } : {}),
      costAtStart: this.#lastCost,
    }
    if (until !== undefined) {
      // A look at the limits the moment the time runs out, not up to a minute later.
      this.#bypassTimer = setTimeout(() => void this.#deps.limitCheck?.(), until - since + 50)
      this.#bypassTimer.unref()
    }
    if (this.#paused) await this.resume("you")
    this.emit("state", this.info())
    this.#deps.onBypassChanged?.()
    // REV-070 M1: the sessions it covers are counted from now, not from the next look a minute later.
    await this.#deps.limitCheck?.().catch(() => undefined)
  }

  /**
   * The bypass ran out (the limit pauser): its time, its spending, or the limit it went past is no longer over (owner,
   * 17 Dec). The limits apply again from this look.
   */
  async endBypass(why: "time" | "spend" | "reset", spentUsd: number): Promise<void> {
    const b = this.#bypass
    if (!b) return
    this.#clearBypass()
    await this.#auditLimit(
      "limit_bypass_end",
      "limit-bypass",
      { by: why, spentUsd: Math.round(spentUsd * 100) / 100, ...(b.maxUsd !== undefined ? { maxUsd: b.maxUsd } : {}) },
      why === "time"
        ? "The time you gave the bypass of the limits ran out, so the limits in Settings apply to this session again."
        : why === "reset"
          ? "The limit the bypass went past has reset, so the bypass is no longer needed and has ended."
          : "The bypass of the limits reached the most you allowed it to spend, so the limits in Settings apply to this session again.",
      "rules",
    )
    this.emit("event", { type: "bypass_ended", data: { why, spentUsd } })
    this.emit("state", this.info())
    this.#deps.onBypassChanged?.()
  }

  /** FI-197, REV-070 M3: sessions this one's bypass has started to cover, recorded by id only. */
  async bypassCovers(ids: string[]): Promise<void> {
    if (!this.#bypass || !ids.length) return
    await this.#auditLimit(
      "limit_bypass_covers",
      "limit-bypass",
      { sessions: ids },
      `The bypass of the limits for this session now covers ${ids.length === 1 ? "a session" : `${ids.length} sessions`} it manages.`,
      "rules",
    )
  }

  #clearBypass(): void {
    clearTimeout(this.#bypassTimer)
    this.#bypassTimer = undefined
    this.#bypass = undefined
  }

  /** Your bypass, in the audit log before it applies; refused when it cannot be recorded. */
  async #recordBypass(event: string, input: Record<string, unknown>, reason: string): Promise<void> {
    const written = await this.#deps.audit
      .record({
        session: this.id,
        event,
        channel: "desktop",
        tool: "session",
        cwd: this.cwd,
        project: this.project,
        input,
        verdict: {
          outcome: "allow",
          ruleId: "limit-bypass",
          reason,
          risk: 0,
          decidedBy: "human-desktop",
          policyHash: this.#deps.policy()?.hash ?? "",
        },
        latencyMs: 0,
      })
      .catch(() => false)
    if (!written) throw new Error("The bypass could not be recorded in the audit log, so it was not set.")
  }

  async #endPause(by: "you" | "limit-reset" | "mains"): Promise<void> {
    if (!this.#paused) return
    const p = this.#paused
    this.#paused = undefined
    await this.#auditLimit(
      "limit_resume",
      "limit-resume",
      { by, wasRunning: p.wasRunning },
      by === "you"
        ? "You started this paused session again."
        : by === "mains"
          ? "The computer is on mains power again, so Codehouse started this Extreme session again."
          : "The plan's 5-hour limit reset, so Codehouse started this paused session again.",
      by === "you" ? "human-desktop" : "rules",
    )
    this.emit("event", { type: "resumed", data: { by } })
    this.emit("state", this.info())
  }

  async #auditLimit(
    event: string,
    ruleId: string,
    input: Record<string, unknown>,
    reason: string,
    decidedBy: "rules" | "human-desktop",
  ): Promise<void> {
    await this.#deps.audit
      .record({
        session: this.id,
        event,
        channel: decidedBy === "rules" ? "host" : "desktop",
        tool: "session",
        cwd: this.cwd,
        project: this.project,
        input,
        verdict: {
          outcome: "allow",
          ruleId,
          reason,
          risk: 0,
          decidedBy,
          policyHash: this.#deps.policy()?.hash ?? "",
        },
        latencyMs: 0,
      })
      .catch(() => undefined)
  }

  /** What it takes to start this session again on the same conversation. */
  restartOptions(): StartSessionOptions {
    return {
      cwd: this.cwd,
      ...(this.#opts.kind ? { kind: this.#opts.kind } : {}),
      mode: this.#mode,
      ...(this.#model !== undefined ? { model: this.#model } : {}),
      ...(this.#effort !== undefined ? { effort: this.#effort } : {}),
      ...(this.#fast ? { fast: true } : {}),
      ...(this.#extraDirs.length ? { extraDirs: [...this.#extraDirs] } : {}),
      extreme: this.#extreme,
      ...(this.#extremeMax ? { extremeMax: true } : {}),
      ...(this.#opts.unattended ? { unattended: true } : {}),
      resources: this.#resources,
      ...(this.#account !== MAIN_ACCOUNT ? { account: this.#account } : {}),
      ...(this.#opts.chatProject ? { chatProject: this.#opts.chatProject } : {}),
      ...(this.#opts.instructions ? { instructions: this.#opts.instructions } : {}),
      ...(this.#opts.research ? { research: true } : {}),
      ...(this.#opts.about ? { about: this.#opts.about } : {}),
      // Review, 19 Dec: what restricts or places a session comes back with it. A crash restart, an added folder, a
      // reopen or the settings-loading retry dropped these: a role or tutor session lost its overlay, a local-model chat
      // came back as Claude (its words going to Anthropic), and a spending cap was lost.
      ...(this.#opts.role ? { role: this.#opts.role } : {}),
      ...(this.#opts.tutor ? { tutor: true } : {}),
      ...(this.#opts.breaker ? { breaker: this.#opts.breaker } : {}),
      ...(this.#opts.localModel !== undefined ? { localModel: this.#opts.localModel } : {}),
      ...(this.#opts.maxBudgetUsd !== undefined ? { maxBudgetUsd: this.#opts.maxBudgetUsd } : {}),
      ...(this.#opts.inWorktree ? { inWorktree: this.#opts.inWorktree } : {}),
      ...(this.#opts.evaluation ? { evaluation: this.#opts.evaluation } : {}),
      ...(this.#sdkSessionId !== undefined ? { resume: this.#sdkSessionId } : {}),
    }
  }

  /**
   * How much of this computer the session may use: applied at once to it and everything it started, and recorded.
   * If the running job cannot be changed, the level still applies from its next start.
   */
  async setResources(level: ResourceLevel): Promise<void> {
    // A level you choose is the one it keeps: nothing the session raised is put back over it.
    this.#raisedFrom = undefined
    await this.#applyResources(level, "resources_changed", "resources-changed", `Resources for this session set to ${level} from the desktop.`, "desktop", "human-desktop")
  }

  /**
   * O60 (owner, 27 Nov): the session raises its own level for a heavy run, a release say, once you allowed its
   * raise_resources call on an approval card (rule resource-raise). Only upwards; it is put back when the session says
   * so (restore_resources) or as its turn ends, whichever comes first.
   */
  async raiseResources(level: ResourceLevel, reason: string): Promise<{ text: string; isError?: boolean }> {
    if (!this.#deps.limiter) return { text: "Codehouse does not limit sessions on this computer, so there is nothing to raise.", isError: true }
    if (LEVEL_RANK.indexOf(level) <= LEVEL_RANK.indexOf(this.#resources))
      return { text: `Not raised: this session already runs at ${this.#resources}, which is ${level} or more.` }
    const from = this.#raisedFrom ?? this.#resources
    this.#raisedFrom = from
    await this.#applyResources(level, "resources_raised", "resource-raise", `The session raised its resources from ${from} to ${level} for a heavy run: ${reason}`, "host", "rules")
    return { text: `Raised from ${from} to ${level}. Codehouse puts it back to ${from} when you call restore_resources or when this turn ends.` }
  }

  /** O60: back to the level before raise_resources. */
  async restoreResources(why = "the session asked"): Promise<{ text: string }> {
    const back = this.#raisedFrom
    if (!back) return { text: "Nothing to put back: the session has not raised its resources." }
    this.#raisedFrom = undefined
    await this.#applyResources(back, "resources_restored", "resource-raise", `The session's resources were put back to ${back}: ${why}.`, "host", "rules")
    return { text: `Put back to ${back}.` }
  }

  async #applyResources(
    level: ResourceLevel,
    event: "resources_changed" | "resources_raised" | "resources_restored",
    ruleId: string,
    reason: string,
    channel: "desktop" | "host",
    decidedBy: "human-desktop" | "rules",
  ): Promise<void> {
    const limiter = this.#deps.limiter
    if (!limiter) throw new Error("Codehouse cannot limit sessions here")
    if (this.#q)
      await limiter
        .set(this.#job, level)
        .catch((e: Error) => this.#deps.log(`resource limits not changed now: ${e.message}`))
    this.#resources = level
    await this.#deps.audit.record({
      session: this.id,
      event,
      channel,
      tool: "session",
      cwd: this.cwd,
      project: this.project,
      input: { level, ...LEVELS[level] },
      verdict: { outcome: "allow", ruleId, reason, risk: 0, decidedBy, policyHash: "" },
      latencyMs: 0,
    })
    this.emit("state", this.info())
  }

  /** E-048: tell you once when this session's turn next ends, whatever the notification settings. */
  #watched = false
  get watched(): boolean {
    return this.#watched
  }
  watch(on: boolean): void {
    if (this.#watched === on) return
    this.#watched = on
    this.emit("state", this.info())
  }

  /** Only default and plan are ever accepted (invariant 3). */
  async setMode(mode: SessionMode): Promise<void> {
    if (this.#opts.kind === "chat" && mode !== "plan") throw new ChatModeError()
    if (!isAllowedMode(mode))
      throw new SafetyError(
        3,
        `permission mode "${String(mode)}" is not allowed, only default, plan, acceptEdits and auto`,
      )
    // T-067: never broader than the organisation allows.
    const managed = this.#deps.policy()?.managedSettings
    if (!modeAllowed(managed, mode)) throw new ManagedSettingError(managedRefusal(managed, `the broadest mode allowed is ${managed?.maxMode}`))
    // C-015: no higher than this project's record allows.
    const cap = this.#autonomyCap()
    if (rank(mode) > rank(cap)) throw new AutonomyCapError(capRefusal(this.project, cap, this.#deps.autonomy))
    await this.#q?.setPermissionMode(mode)
    this.#mode = mode
    this.emit("state", this.info())
  }

  /** Reasoning effort. Applied to the running session as a flag setting that carries only this one key. */
  async setEffort(effort: Effort): Promise<void> {
    if (this.#opts.localModel !== undefined)
      throw new Error("A model on this computer has no effort to set.")
    const cap = this.#deps.config().effortCap
    if (aboveCap(effort, cap))
      throw new Error(`Settings limits effort to ${cap}, so this session cannot use ${effort}.`)
    await this.#q?.applyFlagSettings({ effortLevel: effort })
    this.#effort = effort
    this.emit("state", this.info())
    if (this.#said) this.#noteSettings()
  }

  /**
   * Fast mode (/fast): faster output from the same model, billed as extra usage. Applied as a flag setting that
   * carries only this one key, and recorded first, because it changes what the session costs.
   */
  async setFast(on: boolean): Promise<void> {
    if (this.#opts.localModel !== undefined) throw new Error("A model on this computer has no fast mode.")
    const recorded = await this.#deps.audit.record({
      session: this.id,
      event: "settings_changed",
      channel: "desktop",
      tool: "fast",
      cwd: this.cwd,
      project: this.project,
      input: { fast: on },
      verdict: {
        outcome: "allow",
        ruleId: on ? "fast-on" : "fast-off",
        reason: on
          ? "Fast mode was switched on for this session from the desktop. It is billed as extra usage."
          : "Fast mode was switched off for this session from the desktop.",
        risk: 0,
        decidedBy: "human-desktop",
        policyHash: this.#deps.policy()?.hash ?? "",
      },
      latencyMs: 0,
    })
    if (!recorded) throw new Error("It could not be recorded, so fast mode was not changed.")
    await this.#q?.applyFlagSettings({ fastMode: on })
    this.#fast = on
    // Owner, 8 Dec ("it says I need SDK opt in"): a session that starts with fast mode off is told it needs the SDK's
    // opt-in, which is the fastMode flag setting just given. That reason is stale now, until Claude Code next says.
    if (on && this.#fastUnavailable === "sdk_opt_in_required") this.#fastUnavailable = undefined
    this.emit("state", this.info())
  }

  /**
   * /loop (owner, 30 Nov): your prompt sent to this session now and then every interval, while it is idle, up to `max`
   * times. Set and cleared from the desktop and recorded first; each run is recorded before it is sent, and nothing runs
   * past the kill switch, a pause, Stop, instructions changed outside Codehouse, or the session's end. Claude Code's own
   * scheduling tools are denied (rule schedule-is-yours), so the person decides what repeats.
   */
  async setRepeat(spec: { prompt: string; everySeconds: number; max?: number } | undefined): Promise<void> {
    if (spec) {
      const why = repeatProblem(spec)
      if (why) throw new Error(why)
    }
    const on = spec !== undefined
    const recorded = await this.#deps.audit.record({
      session: this.id,
      event: "settings_changed",
      channel: "desktop",
      tool: "repeat",
      cwd: this.cwd,
      project: this.project,
      input: spec ? { prompt: spec.prompt, everySeconds: spec.everySeconds, max: spec.max ?? REPEAT_MAX } : { repeat: null },
      verdict: {
        outcome: "allow",
        ruleId: on ? "repeat-set" : "repeat-off",
        reason: on
          ? `You set a prompt to repeat every ${Math.round(spec.everySeconds / 60)} min in this session, up to ${spec.max ?? REPEAT_MAX} times.`
          : "You stopped the repeating prompt in this session.",
        risk: 0,
        decidedBy: "human-desktop",
        policyHash: this.#deps.policy()?.hash ?? "",
      },
      latencyMs: 0,
    })
    if (!recorded) throw new Error("It could not be recorded, so nothing was changed.")
    this.#endRepeat(undefined, false)
    if (spec) {
      this.#repeat = { prompt: spec.prompt.trim(), everyMs: spec.everySeconds * 1000, max: spec.max ?? REPEAT_MAX, done: 0, nextAt: Date.now() }
      void this.#repeatTick()
    }
    this.emit("state", this.info())
  }

  #endRepeat(why: string | undefined, say: boolean): void {
    const r = this.#repeat
    if (!r) return
    if (r.timer) clearTimeout(r.timer)
    this.#repeat = undefined
    if (say && why) this.emit("event", { type: "repeat_end", data: { why, done: r.done, max: r.max } })
    this.emit("state", this.info())
  }

  #repeatLater(ms: number): void {
    const r = this.#repeat
    if (!r) return
    if (r.timer) clearTimeout(r.timer)
    r.nextAt = Date.now() + ms
    r.timer = setTimeout(() => void this.#repeatTick(), ms)
    r.timer.unref?.()
  }

  /** One due run: sent when the session is idle, otherwise tried again shortly; recorded before it is sent. */
  async #repeatTick(): Promise<void> {
    const r = this.#repeat
    if (!r) return
    if (this.#deps.kill.isEngaged()) return this.#endRepeat("the kill switch", true)
    if (this.#state === "ended" || this.#state === "error") return this.#endRepeat("the session ended", false)
    if (this.#running || this.#paused || this.#state !== "idle") return this.#repeatLater(REPEAT_RETRY_MS)
    try {
      await this.checkInstructions()
    } catch {
      return this.#endRepeat("what the project tells Claude changed outside Codehouse; read it and approve it first", true)
    }
    const n = r.done + 1
    const written = await this.#deps.audit.record({
      session: this.id,
      event: "repeat_run",
      channel: "host",
      tool: "session",
      cwd: this.cwd,
      project: this.project,
      input: { prompt: r.prompt, run: n, of: r.max },
      verdict: { outcome: "allow", ruleId: "repeat-run", reason: `The prompt you set to repeat was sent (run ${n} of ${r.max}).`, risk: 0, decidedBy: "human-desktop", policyHash: this.#deps.policy()?.hash ?? "" },
      latencyMs: 0,
    })
    if (!written) return this.#endRepeat("a run could not be recorded", true)
    // It may have been stopped, paused or closed while the record was written.
    if (this.#repeat !== r || this.#running || this.#paused || this.#deps.kill.isEngaged() || (this.#state as SessionState) !== "idle") return
    r.done = n
    this.emit("event", { type: "repeat_run", data: { run: n, of: r.max, prompt: r.prompt.slice(0, 200) } })
    this.#send(r.prompt)
    if (r.done >= r.max) return this.#endRepeat(`it ran ${r.max} times, as set`, true)
    this.#repeatLater(r.everyMs)
    this.emit("state", this.info())
  }

  /** What Claude Code says of fast mode, from its init and result messages. */
  #noteFast(m: Record<string, unknown>): void {
    const state = m.fast_mode_state
    const reason = m.fast_mode_disabled_reason
    const before = `${this.#fastState}|${this.#fastUnavailable}`
    if (state === "off" || state === "cooldown" || state === "on") this.#fastState = state
    this.#fastUnavailable = typeof reason === "string" ? reason.slice(0, 40) : undefined
    if (`${this.#fastState}|${this.#fastUnavailable}` !== before) this.emit("state", this.info())
  }

  /**
   * B25: a check to carry on until it passes, such as "npm test", or none. Used while Extreme approval carries on;
   * recorded, because it changes what the session is told to do by itself.
   */
  async setGoal(check: string | undefined): Promise<void> {
    if (check !== undefined && !goalOk(check))
      throw new Error("A goal is one line of up to 300 characters.")
    const recorded = await this.#deps.audit.record({
      session: this.id,
      event: "settings_changed",
      channel: "desktop",
      tool: "goal",
      cwd: this.cwd,
      project: this.project,
      input: check === undefined ? { goal: null } : { goal: check.trim() },
      verdict: {
        outcome: "allow",
        ruleId: check === undefined ? "goal-off" : "goal-set",
        reason:
          check === undefined
            ? "The goal for this session was cleared from the desktop."
            : "A goal was set for this session from the desktop: Max approval carries on until its check passes.",
        risk: 0,
        decidedBy: "human-desktop",
        policyHash: this.#deps.policy()?.hash ?? "",
      },
      latencyMs: 0,
    })
    if (!recorded) throw new Error("It could not be recorded, so the goal was not changed.")
    this.#goal = check?.trim()
    this.emit("state", this.info())
  }

  /**
   * Owner, 13 Nov: every call of a tool (WebFetch, WebSearch) allowed for the rest of this session, from the desktop
   * card. Recorded before it applies; refused if it cannot be recorded. It ends with the session.
   */
  async grantTool(tool: string): Promise<void> {
    if (!GRANTABLE_TOOLS.has(tool)) throw new Error(`${tool} cannot be allowed for a whole session.`)
    const recorded = await this.#deps.audit.record({
      session: this.id,
      event: "tool_granted",
      channel: "desktop",
      tool,
      cwd: this.cwd,
      project: this.project,
      input: { tool },
      verdict: {
        outcome: "allow",
        ruleId: "session-tool-grant",
        reason: `You allowed every ${tool} in this session from the desktop.`,
        risk: 0,
        decidedBy: "human-desktop",
        policyHash: "",
      },
      latencyMs: 0,
    })
    if (!recorded) throw new Error("It could not be recorded, so nothing was allowed.")
    this.#toolGrants.add(tool)
  }

  /** Whether every call of this tool is allowed in this session. */
  toolGranted(tool: string): boolean {
    return this.#toolGrants.has(tool)
  }

  /** Extreme approval for this session only. Written to the audit log, because it changes what gets asked. */
  async setExtreme(on: boolean, max = false): Promise<void> {
    if (this.#opts.kind === "chat" && on) throw new ChatModeError()
    const managed = this.#deps.policy()?.managedSettings
    if (on && !extremeAllowed(managed)) throw new ManagedSettingError(managedRefusal(managed, "Max approval is turned off"))
    // C-015: Extreme approval only where this project's record allows it.
    if (on && this.#opts.kind !== "chat" && this.#autonomyCap() !== "extreme") throw new AutonomyCapError(capRefusal(this.project, this.#autonomyCap(), this.#deps.autonomy))
    this.#extreme = on
    this.#extremeMax = on
    await this.#deps.audit.record({
      session: this.id,
      event: "settings_changed",
      channel: "desktop",
      tool: "extreme-approval",
      cwd: this.cwd,
      project: this.project,
      input: { on, ...(on ? { max } : {}) },
      verdict: {
        outcome: "allow",
        ruleId: on ? (max ? "extreme-max-on" : "extreme-on") : "extreme-off",
        reason: on
          ? max
            ? "Max approval turned on for this session from the desktop: every request a rule makes is answered."
            : "Rules-based Max approval turned on for this session from the desktop."
          : "Max approval turned off for this session from the desktop.",
        risk: 0,
        decidedBy: "human-desktop",
        policyHash: "",
      },
      latencyMs: 0,
    })
    this.emit("state", this.info())
  }

  async setModel(model?: string): Promise<void> {
    await this.#q?.setModel(model)
    this.#model = model
    this.emit("state", this.info())
    if (this.#said) this.#noteSettings()
  }

  /**
   * E-027: the model and effort this session works at, recorded when its first message is sent and whenever either
   * changes, so the advisor can compare what each has cost and how often its claims held up. Never fatal.
   */
  #noteSettings(): void {
    const info = this.info()
    void this.#auditLimit(
      "session_settings",
      "session-settings",
      { ...(info.model ? { model: info.model } : {}), ...(info.effort ? { effort: info.effort } : {}), mode: info.mode },
      `The session works with ${info.model ?? "the default model"} at ${info.effort ?? "the default"} effort.`,
      "rules",
    ).catch(() => undefined)
  }

  /** E-012: a worktree just made for this session, set up as Settings say (once); what happened is told as a notice. */
  async setUpWorktree(repo: string): Promise<void> {
    const project = path.basename(repo)
    const setup = checkWorktreeSetup(this.#deps.config().worktreeSetup?.[project])
    if (!setup.run && !setup.copy?.length) return
    const lines = await setUpWorktree({
      sessionId: this.id,
      repo,
      worktree: this.cwd,
      project,
      setup,
      actions: checkActions(this.#deps.config().projectActions?.[project]),
      level: this.#resources,
      ...(this.#deps.codehouseAction ? { run: this.#deps.codehouseAction } : {}),
    }).catch((e: Error) => [`Setting up the worktree failed: ${e.message}`])
    if (lines.length) this.emit("event", { type: "worktree_setup", data: { lines } })
  }

  get running(): boolean {
    return this.#running
  }

  async close(o: { byYou?: boolean } = {}): Promise<void> {
    this.#stuck.stop()
    // G26: its proxy token stops working.
    this.#deps.egress?.release(this.id)
    // G37: and a program it was debugging is stopped.
    this.#deps.debugger?.release(this.id)
    clearInterval(this.#deadmanTimer)
    this.#deps.broker.cancelSession(this.id, "The session was closed")
    this.#input.end()
    this.#q?.close()
    this.#deps.broker.off("created", this.#onBrokerChange)
    this.#deps.broker.off("resolved", this.#onBrokerChange)
    // REV-041 H2: closed by you, one that stopped with an error ends too, so it is not kept to bring back. Closed by
    // Codehouse (to start it again), it keeps its error.
    if (this.#state !== "error" || o.byYou) this.#setState("ended", o.byYou === true)
  }
}

export interface ManagerEvents {
  session: [SessionInfo]
  message: [{ sessionId: string; message: SDKMessage }]
  event: [{ sessionId: string; type: string; data: Record<string, unknown> }]
  /** You sent a message in a session (Host only). */
  prompted: [{ sessionId: string; text: string }]
}

/** A chat's name from what was said first: one line, at most 80 characters. */
export const chatTitle = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 80)

/** An Ask about code chat's name: the code session's name, then the question (once, however often it is given). */
export const aboutTitle = (session: string, title: string): string => {
  const name = session.replace(/\s+/g, " ").trim()
  return !name || title.startsWith(`${name}: `) ? title : `${name}: ${title}`
}

/**
 * The warm chat (owner, 1 Nov): a plain chat started while New chat or the quick prompt is open, so the first message
 * does not wait for Claude Code to start. It is a whole chat, made exactly as one started then would be (its own
 * folder, the floor hook, canUseTool, the Companion, its job object, the organisation checked), only hidden until it
 * is claimed. It is put away after this long without being asked for, or at once when free memory is short.
 */
export const WARM_IDLE_MS = 3 * 60_000
export const WARM_MIN_FREE_BYTES = 2 * 1024 ** 3

/** Starts, finds and stops sessions. One SDK query() per session. */
/** How long the plan limits are kept before an open session is asked again, and the wait for unfetched numbers. */
const PLAN_FRESH_MS = 60_000
const PLAN_RETRY_MS = 2000

export class SessionManager extends EventEmitter<ManagerEvents> {
  readonly #deps: SessionDeps
  readonly #sessions = new Map<string, Session>()
  /**
   * Sessions coming back after a restart, listed as starting from the first moment so none looks lost (owner, 31 Oct),
   * and kept with the reason if one cannot come back, so Start again can try once more and Close can put it away.
   */
  readonly #coming = new Map<string, { info: SessionInfo; opts: StartSessionOptions }>()
  /** Sessions whose Claude Code is still starting, so closing one (or Codehouse) does not wait for it to finish. */
  readonly #starting = new Map<string, Session>()
  /** Closed while coming back: a start that has not reached it yet, or is still running, gives it up. */
  readonly #dismissed = new Set<string>()
  readonly #plan = new Map<
    string,
    { at: number; value?: PlanUsage; pending?: Promise<PlanUsage | undefined> }
  >()
  /** Starts after a crash, so one that keeps crashing stops being started again. */
  readonly #crashes = new CrashRestarts()
  /** The warm chat: started hidden, and what it was started with, to check it still fits when it is claimed. */
  #warm:
    | {
        session: Session
        key: string
        ready: Promise<boolean>
        seen: number
        timer: NodeJS.Timeout
      }
    | undefined
  /** Chats whose first message is to be kept as their title once Claude Code gives them an id. */
  readonly #toName = new Map<string, string>()

  constructor(deps: SessionDeps) {
    super()
    this.#deps = deps
    // FI-197: each session learns which bypass covers it, or how many it covers, from the sessions open now.
    deps.bypassCover ??= (id) => {
      const owners = this.bypassOwners()
      const from = owners.get(id)
      if (from) return { from }
      const covers = coverCounts(owners).get(id)
      return covers ? { covers } : undefined
    }
    deps.onBypassChanged ??= () => {
      for (const s of this.liveSessions()) s.emit("state", s.info())
    }
  }

  /**
   * FI-197: each session a bypass covers, by the session whose bypass it is (bypass-groups.ts). Read from each session's
   * own fields, never its info(), which asks this in turn.
   */
  bypassOwners(): Map<string, string> {
    return bypassOwners(
      this.liveSessions().map((s) => ({
        id: s.id,
        ...(((h) => (h ? { hq: h } : {}))(this.#deps.hqKind?.(s.cwd, s.unattended))),
        ...(s.startedBy ? { startedBy: s.startedBy } : {}),
        hasBypass: s.bypass !== undefined,
        account: s.account,
      })),
    )
  }

  /** A session about to be brought back: shown at once, as starting, with what it had. */
  expect(opts: StartSessionOptions): void {
    const r = opts.restore
    if (!r || this.#sessions.has(r.id)) return
    const info: SessionInfo = {
      id: r.id,
      cwd: opts.cwd,
      project: path.basename(findProjectRoot(opts.cwd)),
      ...(opts.kind === "chat" ? { kind: "chat" as const } : {}),
      ...(opts.model !== undefined ? { model: opts.model } : {}),
      mode: opts.mode ?? "default",
      ...(opts.effort !== undefined ? { effort: opts.effort } : {}),
      extreme: opts.extreme === true,
      state: "starting",
      ...(opts.resume !== undefined ? { sdkSessionId: opts.resume, historyFrom: opts.resume } : {}),
      pendingApprovals: 0,
      createdAt: r.createdAt,
      restarted: { wasRunning: r.wasRunning, ...(r.crashed ? { crashed: true } : {}) },
      ...(r.paused ? { paused: r.paused } : {}),
      ...(opts.resources !== undefined && this.#deps.limiter ? { resources: opts.resources } : {}),
      ...(opts.account !== undefined && opts.account !== MAIN_ACCOUNT
        ? { account: opts.account }
        : {}),
      ...this.#deps.sessionMeta?.(opts.resume),
    }
    this.#coming.set(r.id, { info, opts })
    this.emit("session", info)
  }

  async start(opts: StartSessionOptions): Promise<Session> {
    const id = opts.restore?.id
    try {
      if (id && this.#dismissed.has(id)) throw new Error("It was closed before it started")
      // R-473: Claude Code still loading the organisation's settings passes by itself, if slowly under load. Every start
      // (a new session, a routine run, a restore, a start again) tries again after each wait; never with the kill switch
      // engaged, nor once you have closed it meanwhile. Anything else fails at once, as before.
      const waits = this.#deps.settingsBackoffMs ?? SETTINGS_BACKOFF_MS
      // REV-041 H1, M1, L2: Close or Stop for this id, at any point from here, ends the tries at once.
      const gen = id ? this.#retryGen(id) : 0
      for (let attempt = 0; ; attempt++) {
        try {
          const s = await this.#start(opts)
          if (id) this.#coming.delete(id)
          return s
        } catch (e) {
          const wait = waits[attempt]
          // REV-041 M2: a safety stop, the organisation check or the kill switch is never tried again, whatever it says.
          if (wait === undefined || e instanceof SafetyError || e instanceof OrgGuardError || e instanceof KillSwitchEngagedError) throw e
          if (!settingsStillLoading((e as Error).message)) throw e
          this.#deps.log(`session ${id ?? "(new)"} (${path.basename(opts.cwd)}): Claude Code is still loading the organisation's settings; trying again in ${Math.round(wait / 1000)} s (${attempt + 1} of ${waits.length})`)
          const wanted = id ? await this.#waitRetry(id, gen, wait) : await new Promise<boolean>((r) => setTimeout(() => r(true), wait))
          if (!wanted || this.#deps.kill.isEngaged() || (id && this.#dismissed.has(id))) throw e
        }
      }
    } catch (e) {
      const c = id ? this.#coming.get(id) : undefined
      if (id && this.#dismissed.delete(id)) {
        // Closed by you: nothing is kept, and nothing is shown as failed.
        this.#coming.delete(id)
      } else if (id && c) {
        const info: SessionInfo = {
          ...c.info,
          state: "error",
          error: `Codehouse could not bring this session back: ${describeStop((e as Error).message)}`,
        }
        this.#coming.set(id, { ...c, info })
        this.emit("session", info)
      }
      throw e
    }
  }

  async #start(opts: StartSessionOptions): Promise<Session> {
    if (this.#deps.kill.isEngaged()) throw new KillSwitchEngagedError()
    // O56, 8 (30 Nov): from Neighbourhood Watch, by any route (a new session, a team, a tutor, an adversary), a session
    // starts only when this computer allows it, and never in Extreme approval. Here, where every start ends up.
    // Owner, 21 Dec: "On CNW I'm not permitted to start new code sessions on the host. This needs to be allowed." On
    // unless switched off at the computer (remoteStart: false), and only for someone signed in to Neighbourhood Watch,
    // never an allowed network on its own.
    const via = remoteNow()
    if (via) {
      if ((this.#deps.config() as { remoteStart?: unknown }).remoteStart === false)
        throw new Error("This computer does not let Neighbourhood Watch start sessions. Switch it on at the computer: Settings, Neighbourhood Watch.")
      if (!via.signedIn) throw new Error("Sign in to Neighbourhood Watch to start a session on this computer.")
      if (opts.extreme || (opts as { extremeMax?: unknown }).extremeMax)
        throw new Error("A session started from Neighbourhood Watch never runs in Extreme approval. Start it in Manual, Plan, Accept edits or Auto.")
    }
    // B37: IT's policy for this computer is there but does not check out, so nothing starts until it does.
    const managed = this.#deps.managedPolicyProblem?.()
    if (managed) throw new ManagedPolicyError(managed)
    // E-100: a safety canary failed on this build; nothing starts until it passes.
    const canary = this.#deps.canaryProblem?.()
    if (canary) throw new CanaryFailedError(canary)
    // Resume starts a conversation with what it last ran with, for anything the screen did not choose (owner, 31 Oct).
    // The mode is checked again with every other option before Claude Code starts (invariant 3).
    if (opts.resume !== undefined && !opts.restore) {
      const was = this.#deps.resumeSettings?.(opts.resume) ?? {}
      const effort = Effort.safeParse(was.effort)
      opts = {
        ...(was.model !== undefined ? { model: was.model } : {}),
        ...(effort.success ? { effort: effort.data } : {}),
        ...(was.mode !== undefined ? { mode: was.mode } : {}),
        ...(was.extreme !== undefined ? { extreme: was.extreme } : {}),
        ...(was.resources !== undefined ? { resources: was.resources } : {}),
        ...opts,
      }
    }
    // T-067: a session starts (or carries on after a resume) only within the organisation's settings.
    const ms = this.#deps.policy?.()?.managedSettings
    if (!modeAllowed(ms, opts.mode ?? "default")) throw new ManagedSettingError(managedRefusal(ms, `the broadest mode allowed is ${ms?.maxMode}`))
    if (opts.extreme === true && !extremeAllowed(ms)) throw new ManagedSettingError(managedRefusal(ms, "Max approval is turned off"))
    if (opts.localModel !== undefined && !providerAllowed(ms, "local") && !providerAllowed(ms, "gateway")) throw new ManagedSettingError(managedRefusal(ms, "models other than Claude are not allowed"))
    if (opts.localModel === undefined && !providerAllowed(ms, "claude")) throw new ManagedSettingError(managedRefusal(ms, "Claude is not one of the providers allowed"))
    // C-015: no higher than this project's record allows; a session asked for more starts lowered, and says so.
    if (opts.kind !== "chat" && this.#deps.autonomy) {
      const project = path.basename(findProjectRoot(opts.cwd))
      const cap = this.#deps.autonomy.capFor(project)
      const c = clamp(opts.mode ?? "default", opts.extreme === true, cap)
      if (c.lowered) {
        this.#deps.log?.(`${project}: started at ${LEVEL_NAMES[c.extreme ? "extreme" : c.mode]}, its record's cap, not higher`)
        opts = { ...opts, mode: c.mode, extreme: c.extreme }
      }
    }
    // C-004: nothing new starts while memory is committed over the point in Settings; one coming back after a restart
    // or a force stop was open before and takes back what it had.
    if (!opts.restore || opts.restore.wake)
      await this.#deps.governor?.admit(
        opts.restore?.wake ? "session started again" : opts.kind === "chat" ? "chat" : "session",
        opts.restore ? { sessionId: opts.restore.id } : { cwd: opts.cwd },
      )
    // D-007: a coding session does not start while a locked test has changed outside Codehouse; one coming back after
    // a restart was open before, and carries on.
    if (!opts.restore && opts.kind !== "chat" && this.#deps.locks) {
      const changed = await this.#deps.locks.changedOutside(opts.cwd)
      if (changed.length) throw new LockedTestsChangedError(changed)
    }
    // D-059: nor while what the project tells Claude changed outside Codehouse, until you approve the change.
    if (!opts.restore && opts.kind !== "chat" && this.#deps.instructions) {
      const changed = await this.#deps.instructions.changedOutside(opts.cwd).catch((e: unknown) => {
        // N1: could not check is not a change: the start fails closed, without a review for you to answer.
        if (e instanceof PinsUncheckedError) throw e
        return ["(the pins could not be read)"]
      })
      if (changed.length) {
        // N1 (Everworld, 29 Dec): a run no one is watching is refused, recorded and stopped; it never waits for you.
        if (opts.unattended === true && this.#deps.refusesUnattended?.(opts.cwd) === true)
          await recordUnattendedInstructions(this.#deps.audit, opts.cwd, changed)
        else await recordInstructionsChanged(this.#deps.audit, "desktop", opts.cwd, undefined, changed)
        throw new InstructionsChangedError(changed)
      }
    }
    const config = this.#deps.config()
    // B09: the most open at once, over every account and both kinds. A session coming back after a restart is not
    // counted against it: it was open before.
    if (config.maxSessions !== undefined && !opts.restore) {
      const open = [...this.#sessions.values()].filter((s) => s.live && this.#warm?.session !== s)
      if (open.length >= config.maxSessions) throw new SessionLimitError(config.maxSessions)
    }
    // Checked again inside Session.start with the live account. This early check gives a clear message
    // when there is nothing to compare against.
    // Each account has the organisation confirmed for it; an account Codehouse does not know never starts.
    const accountId = opts.account ?? MAIN_ACCOUNT
    if (accountId !== MAIN_ACCOUNT && !this.#deps.accounts?.get(accountId))
      throw new OrgGuardError("no-expected-org", "That account is not signed in to Codehouse.")
    const monitor =
      accountId === MAIN_ACCOUNT
        ? this.#deps.account
        : (this.#deps.accounts?.monitor(accountId) ?? this.#deps.account)
    const early = checkOrg(
      monitor.last()?.organization ? { organization: monitor.last()?.organization } : undefined,
      accountId === MAIN_ACCOUNT
        ? config.expectedOrg
        : this.#deps.accounts?.get(accountId)?.expectedOrg,
    )
    if (!early.ok && early.code === "no-expected-org")
      throw new OrgGuardError(early.code, early.message)
    if (opts.localModel !== undefined) {
      if (opts.kind !== "chat")
        throw new SessionFolderError("Only a chat can run on a model on this computer.")
      if (opts.research)
        throw new SessionFolderError(
          "Research needs web search, which models on this computer do not have.",
        )
      if (!this.#deps.local)
        throw new SessionFolderError("Models on this computer are not switched on.")
      try {
        await this.#deps.local.check(opts.localModel)
      } catch (e) {
        throw new SessionFolderError((e as Error).message)
      }
    }
    // A plain chat takes the warm one when it is ready and still fits; anything else is started as before.
    const warm = await this.#claimWarm(opts)
    if (warm) return warm
    // E-012: the repository of a worktree made for this start, to set it up once the session runs.
    let madeWorktree: string | undefined
    // After the checks above, so a refused start leaves nothing behind.
    if (opts.kind === "chat" && (opts.restore || opts.resume !== undefined)) {
      // A chat brought back, or carried on in a fork (Retry, Edit), keeps its own folder, where Claude Code finds the
      // conversation; and only a folder Codehouse made for chats.
      const dir = this.#deps.chatsDir
      if (!dir || !sameFolder(path.dirname(path.resolve(opts.cwd)), dir))
        throw new SessionFolderError("That chat's folder is not one Codehouse made for chats.")
      opts = { ...opts, mode: "plan", extreme: false, freshFolder: false }
    } else if (opts.kind === "chat") {
      // The folder the screen sent is ignored: a chat always gets a new one of its own.
      const dir = this.#deps.chatsDir
      if (!dir) throw new SessionFolderError("Chats are not available here.")
      fs.mkdirSync(dir, { recursive: true })
      const name = projectName(opts.title ?? "")
      // Plan mode, whatever was asked: the folder keeps a chat away from your projects, Plan mode keeps it from
      // changing anything at all, including in your workspace folders, which the rules would otherwise let it edit.
      opts = {
        ...opts,
        mode: "plan",
        extreme: false,
        freshFolder: false,
        // Every chat a folder of its own, even when an earlier one with the same name is still empty.
        cwd: freeFolder(path.join(dir, name === "project" ? "chat" : name), false),
      }
    } else if (opts.freshFolder) {
      const root = config.projectsFolder
      if (!root || !sameFolder(path.dirname(path.resolve(opts.cwd)), root))
        throw new SessionFolderError(
          "A new project goes straight into your projects folder. Set it in Settings, then try again.",
        )
      opts = { ...opts, cwd: freeFolder(path.resolve(opts.cwd)) }
    } else if (opts.worktree) {
      // B10: a coding session in a worktree of its own, beside the repository, on a new branch. (A chat was dealt
      // with above: it always gets a folder of its own.)
      if (!this.#deps.worktrees) throw new SessionFolderError("Worktrees are not available here.")
      let wt: Awaited<ReturnType<Worktrees["create"]>>
      try {
        wt = await this.#deps.worktrees.create(opts.cwd, opts.worktree.base, opts.worktree.about)
      } catch (e) {
        throw new SessionFolderError((e as Error).message)
      }
      await this.#deps.audit.record({
        session: "host",
        event: "worktree_created",
        channel: "host",
        tool: "git",
        cwd: wt.repo,
        input: { path: wt.path, branch: wt.branch, base: wt.baseName },
        verdict: {
          outcome: "allow",
          ruleId: "worktree-created",
          reason: "A worktree was made for a new coding session.",
          risk: 0,
          decidedBy: "human-desktop",
          policyHash: "",
        },
        latencyMs: 0,
      })
      opts = { ...opts, cwd: wt.path, inWorktree: { branch: wt.branch, repo: wt.repo } }
      madeWorktree = wt.repo
    }
    // Ask about code (owner, 6 Nov): a chat about a code session open now, looked up by its id. The chat keeps where
    // the session works and its conversation's id, so it can read them; it never writes to either.
    if (opts.aboutId !== undefined && !opts.about) {
      if (opts.kind !== "chat")
        throw new SessionFolderError("Only a chat can be about a code session.")
      const target = this.#sessions.get(opts.aboutId)?.info()
      if (!target || target.kind === "chat")
        throw new SessionFolderError("Choose a code session that is open to ask about.")
      opts = {
        ...opts,
        // Owner, 17 Nov: a question is named first by the code session it asks about.
        ...(opts.title ? { title: aboutTitle(target.title ?? target.project, opts.title) } : {}),
        about: {
          id: target.id,
          title: target.title ?? target.project,
          cwd: target.cwd,
          ...(target.sdkSessionId ? { sdkSessionId: target.sdkSessionId } : {}),
        },
      }
    }
    // A project belongs to a chat only, and must exist.
    if (opts.chatProject) {
      if (opts.kind !== "chat") throw new SessionFolderError("Only a chat can belong to a project.")
      if (!this.#deps.projects?.get(opts.chatProject))
        throw new SessionFolderError("There is no project with that name.")
      // B17: a project can allow only some providers; a chat in it uses one of them or does not start.
      const allowed = this.#deps.projects.providers(opts.chatProject)
      const using = opts.localModel !== undefined ? "local" : "claude"
      if (allowed && !allowed.includes(using))
        throw new SessionFolderError(
          `The project ${opts.chatProject} allows only ${allowed.map((p) => (p === "claude" ? "Claude" : "models on this computer")).join(" and ")}, so this chat cannot use ${using === "claude" ? "Claude" : "a model on this computer"}.`,
        )
    }
    ensureFolder(opts.cwd, this.#deps.log)
    if (opts.freshFolder) await gitInit(opts.cwd, this.#deps.log)
    const session = new Session(this.#deps, opts)
    this.#wire(session)
    if (opts.kind === "chat" && opts.title && !opts.restore)
      this.#toName.set(session.id, opts.title)
    this.#starting.set(session.id, session)
    try {
      await session.start()
    } finally {
      this.#starting.delete(session.id)
    }
    this.#sessions.set(session.id, session)
    this.emit("session", session.info())
    // E-012: only a worktree made just now is set up, never one a session is brought back in.
    if (madeWorktree) void session.setUpWorktree(madeWorktree)
    // E-018: with decoys switched on, a code session's folder gets its decoy credentials, once (never a chat's).
    if (opts.kind !== "chat" && (this.#deps.config() as { honeytokens?: { enabled?: boolean } }).honeytokens?.enabled === true)
      this.#deps.honeytokens?.plant(session.cwd)
    return session
  }

  /** E-061: how the server judges a promotion's gate, with the session's evidence. */
  setPromotionGate(fn: NonNullable<SessionDeps["promotionGate"]>): void {
    this.#deps.promotionGate = fn
  }

  get(id: string): Session | undefined {
    return this.#sessions.get(id)
  }

  /** Sends a session's state, messages and events on, except a warm chat's, which no one sees until it is claimed. */
  #wire(session: Session): void {
    const hidden = () => this.#warm?.session === session
    session.on("state", (info) => {
      if (hidden()) return
      this.emit("session", info)
      const title = this.#toName.get(session.id)
      if (title && info.sdkSessionId) {
        this.#toName.delete(session.id)
        // Redacted before it is kept (invariant 12).
        const kept = chatTitle(redactString(title, { terms: this.#deps.config().redactTerms }))
        void this.#deps
          .nameChat?.(info.sdkSessionId, kept)
          ?.then(() => this.announce(info.sdkSessionId as string))
          .catch(() => undefined)
      }
    })
    session.on("message", (message) => {
      if (!hidden()) this.emit("message", { sessionId: session.id, message })
    })
    session.on("event", (e) => {
      if (!hidden()) this.emit("event", { sessionId: session.id, type: e.type, data: e.data })
    })
    session.on("prompted", (text) => {
      if (!hidden()) this.emit("prompted", { sessionId: session.id, text })
    })
    session.on("crashed", (c) => {
      if (hidden()) void this.#dropWarm("its Claude Code stopped")
      else void this.#afterCrash(session, c)
    })
    session.on("settingsLoading", (c: { text: string | undefined; wasRunning: boolean }) => {
      if (hidden()) void this.#dropWarm("its Claude Code was not ready")
      else void this.#afterSettingsLoading(session, c.text, c.wasRunning)
    })
  }

  /** What a plain chat is started with now; a warm chat started with anything else is not used. */
  #chatKey(): string {
    const c = this.#deps.config()
    const memory = this.#deps.memory?.forChat() ?? []
    return crypto
      .createHash("sha256")
      .update(
        JSON.stringify({
          day: new Date().toISOString().slice(0, 10),
          global: c.globalInstructions ?? "",
          profile: c.profile ?? null,
          memory: memory.map((m) => [m.id, m.at]),
          policy: this.#deps.policy()?.hash ?? "",
        }),
      )
      .digest("hex")
  }

  /**
   * Asked for while New chat or the quick prompt is open: starts the warm chat if there is none, or keeps the one there
   * is from being put away. Never with the kill switch on, without chats, or with free memory short; a warm chat that
   * cannot start is dropped quietly and the next chat starts as before.
   */
  warmChat(): void {
    // E-096: nothing is started ahead of time in safe mode.
    if (this.#deps.safeMode?.()) return
    const w = this.#warm
    if (w) {
      w.seen = Date.now()
      return
    }
    const d = this.#deps
    const dir = d.chatsDir
    if (!dir || d.kill.isEngaged()) return
    if ((d.freeMemory ?? os.freemem)() < WARM_MIN_FREE_BYTES) return
    // Only once the account has been checked and found in the right organisation (invariant 14 is checked again at start).
    if (d.account.last()?.org.ok !== true) return
    try {
      fs.mkdirSync(dir, { recursive: true })
      const cwd = freeFolder(path.join(dir, "chat"), false)
      ensureFolder(cwd, d.log)
      const session = new Session(d, {
        cwd,
        kind: "chat",
        mode: "plan",
        extreme: false,
        freshFolder: false,
      })
      const timer = setInterval(() => {
        const now = this.#warm
        if (now?.session !== session) return clearInterval(timer)
        if (Date.now() - now.seen > WARM_IDLE_MS) void this.#dropWarm("it was not used")
        else if ((d.freeMemory ?? os.freemem)() < WARM_MIN_FREE_BYTES / 2)
          void this.#dropWarm("free memory is short")
      }, 30_000)
      timer.unref()
      this.#wire(session)
      const ready = session.start().then(
        () => true,
        (e: Error) => {
          d.log(`warm chat not started: ${e.message}`)
          if (this.#warm?.session === session) void this.#dropWarm("it could not start")
          return false
        },
      )
      this.#warm = { session, key: this.#chatKey(), ready, seen: Date.now(), timer }
    } catch (e) {
      d.log(`warm chat not started: ${(e as Error).message}`)
    }
  }

  /** Puts the warm chat away and removes its empty folder. */
  async #dropWarm(why: string): Promise<void> {
    const w = this.#warm
    if (!w) return
    this.#warm = undefined
    clearInterval(w.timer)
    this.#deps.log(`warm chat put away: ${why}`)
    await w.session.close().catch(() => undefined)
    try {
      fs.rmdirSync(w.session.cwd)
    } catch {
      // not empty or already gone: left as it is
    }
  }

  /** The warm chat for a plain chat that fits it, named from the first message, or undefined to start as before. */
  async #claimWarm(opts: StartSessionOptions): Promise<Session | undefined> {
    const w = this.#warm
    if (!w) return undefined
    const plain =
      opts.kind === "chat" &&
      !opts.restore &&
      !opts.resume &&
      !opts.chatProject &&
      !opts.instructions &&
      !opts.research &&
      opts.aboutId === undefined &&
      opts.about === undefined &&
      opts.model === undefined &&
      opts.effort === undefined &&
      opts.resources === undefined &&
      opts.localModel === undefined &&
      (opts.account ?? MAIN_ACCOUNT) === MAIN_ACCOUNT
    if (!plain) return undefined
    const started = await w.ready
    if (this.#warm !== w) return undefined
    if (!started || !w.session.fresh || w.key !== this.#chatKey() || this.#deps.kill.isEngaged()) {
      await this.#dropWarm("it no longer fits")
      return undefined
    }
    this.#warm = undefined
    clearInterval(w.timer)
    const s = w.session
    if (opts.title) {
      s.label(opts.title)
      this.#toName.set(s.id, opts.title)
    }
    this.#sessions.set(s.id, s)
    this.emit("session", s.info())
    return s
  }

  /** The sessions that are open and able to answer. */
  liveSessions(): Session[] {
    return [...this.#sessions.values()].filter((s) => s.live)
  }

  /** A notify_user from the Companion: shown on the desktop as a session event. The phone path comes later. */
  notify(sessionId: string, text: string): void {
    this.emit("event", { sessionId, type: "notify_user", data: { text } })
  }

  list(): SessionInfo[] {
    const coming = [...this.#coming.values()]
      .filter((c) => !this.#sessions.has(c.info.id))
      .map((c) => c.info)
    return [...[...this.#sessions.values()].map((s) => s.info()), ...coming]
  }

  /**
   * Puts away a session that could not come back, or one still starting (owner, 31 Oct: End did nothing on a session
   * that sat on Starting). True when there was one.
   */
  dismiss(id: string): boolean {
    const c = this.#coming.get(id)
    if (!c || this.#sessions.has(id)) return false
    this.#coming.delete(id)
    if (c.info.state === "starting") {
      this.#dismissed.add(id)
      void this.#starting.get(id)?.close()
    }
    this.emit("session", { ...c.info, state: "ended" })
    return true
  }

  /** Tells the window again about every open session with this Claude Code id, after its title or pin changed. */
  announce(sdkSessionId: string): void {
    for (const s of this.#sessions.values()) {
      const info = s.info()
      if (info.sdkSessionId === sdkSessionId) this.emit("session", info)
    }
  }

  /**
   * The account's plan limits, read on one of its open sessions, at most once a minute unless asked fresh. Nothing
   * when the account has no session open, since starting one only to ask would start Claude Code.
   */
  async planUsage(account = MAIN_ACCOUNT, fresh = false): Promise<PlanUsage | undefined> {
    const c = this.#plan.get(account)
    if (c?.pending) return c.pending
    if (c && !fresh && Date.now() - c.at < PLAN_FRESH_MS) return c.value
    const s = [...this.#sessions.values()].find((x) => x.account === account && x.live)
    if (!s) return c?.value
    const pending = s
      .planUsage()
      .catch(() => undefined)
      .then((value) => {
        const kept = value ?? c?.value
        this.#plan.set(account, { at: Date.now(), ...(kept ? { value: kept } : {}) })
        return kept
      })
    this.#plan.set(account, { ...(c ?? { at: 0 }), pending })
    return pending
  }

  /** D-025: you were heard from, on the desktop or the phone: every session's dead-man timer starts again. */
  heartbeat(): void {
    for (const s of this.#sessions.values()) s.heartbeat()
  }

  /** E-089: on battery, with "Pause Extreme on battery" on in Settings, each working Extreme session pauses. */
  async pauseForBattery(): Promise<number> {
    let n = 0
    for (const s of this.#sessions.values())
      if (s.live && !s.paused && s.info().extreme) {
        await s.pause(0, undefined, "battery").catch((e: Error) => this.#deps.log(`session ${s.id}: ${e.message}`))
        n++
      }
    return n
  }

  /** E-089: on mains power again, each session the battery paused starts again. */
  async resumeAfterBattery(): Promise<void> {
    for (const s of this.#sessions.values())
      if (s.paused?.reason === "battery") await s.resume("mains").catch((e: Error) => this.#deps.log(`session ${s.id}: ${e.message}`))
  }

  /** The kill switch: every turn and every background task stops. */
  async interruptAll(): Promise<void> {
    await this.#dropWarm("the kill switch")
    await Promise.allSettled([...this.#sessions.values()].map((s) => s.stop("kill-switch")))
  }

  /** C-004: the sessions that could be suspended to free memory: open, idle, nothing in the background or waiting. */
  idle(): SessionInfo[] {
    return [...this.#sessions.values()]
      .filter((s) => s.live && this.#warm?.session !== s)
      .map((s) => s.info())
      .filter(
        (i) =>
          i.state === "idle" && !i.background?.length && i.pendingApprovals === 0 && !i.evaluation,
      )
  }

  /**
   * C-004: suspends an idle session to free memory. Its Claude Code process ends; the session stays listed, and
   * Start again brings it back on the same conversation under the same id (asking the memory governor first). Only
   * an idle one: nothing running, in the background or waiting for you.
   */
  async suspend(id: string): Promise<SessionInfo> {
    const s = this.#sessions.get(id)
    if (!s) throw new Error("That session is not open")
    if (!this.idle().some((i) => i.id === id))
      throw new Error("Only a session that is idle, with nothing in the background or waiting, can be suspended.")
    const opts = s.restartOptions()
    const before = s.info()
    await s.close()
    this.#sessions.delete(id)
    const info: SessionInfo = {
      ...before,
      state: "error",
      suspended: true,
      error:
        "Suspended to free memory. Start again brings it back on the same conversation, when memory allows.",
    }
    delete info.background
    delete info.backgroundTasks
    this.#coming.set(id, {
      info,
      opts: { ...opts, restore: { id, createdAt: s.createdAt, wasRunning: false, wake: true } },
    })
    this.emit("session", info)
    return info
  }

  /**
   * Ends a session's Claude Code process at once, for a session that does not stop when asked, and starts it again
   * on the same conversation under the same id, so its pane and transcript stay.
   */
  /**
   * /add-dir: a folder you added to a coding session from the desktop. Checked (extra-dirs.ts), recorded first, then
   * the session starts again on the same conversation with it, since Claude Code takes its folders when it starts. Not
   * while Claude is working, so no turn is cut off.
   */
  async addDir(id: string, dir: string, dataDir?: string): Promise<Session> {
    const s = this.#sessions.get(id)
    if (!s) throw new Error("That session is not open")
    const info = s.info()
    if (info.kind === "chat") throw new Error("A chat has no folders to add.")
    if (s.running || info.state !== "idle") throw new Error("Wait until Claude has finished, then add the folder.")
    const checked = checkExtraDir({ dir, cwd: s.cwd, have: info.extraDirs ?? [], ...(dataDir ? { dataDir } : {}) })
    if ("error" in checked) throw new Error(checked.error)
    const recorded = await this.#deps.audit.record({
      session: id,
      event: "settings_changed",
      channel: "desktop",
      tool: "add-dir",
      cwd: s.cwd,
      project: s.project,
      input: { dir: checked.dir },
      verdict: {
        outcome: "allow",
        ruleId: "add-dir",
        reason: `You added the folder ${checked.dir} to this session: your rules treat it as inside, as they do your workspace folders.`,
        risk: 0,
        decidedBy: "human-desktop",
        policyHash: this.#deps.policy?.()?.hash ?? "",
      },
      latencyMs: 0,
    })
    if (!recorded) throw new Error("It could not be recorded, so the folder was not added.")
    const again = s.restartOptions()
    const createdAt = s.createdAt
    await s.close()
    this.#sessions.delete(id)
    return await this.start({ ...again, extraDirs: [...(again.extraDirs ?? []), checked.dir], restore: { id, createdAt, wasRunning: false, addedDir: checked.dir } })
  }

  /**
   * Owner, 17 Dec: "for sessions that have been closed I want to be able to reopen them". A session you closed (or that
   * stopped with an error) starts again on the same conversation under the same id, so it keeps its place in the
   * sidebar and its transcript, as Add folder and Start again do. Not one that is still open.
   */
  async reopen(id: string): Promise<Session> {
    const s = this.#sessions.get(id)
    if (!s) {
      // One that could not come back after a restart: Start again's path.
      if (this.#coming.get(id)?.opts.restore) return await this.forceStop(id)
      throw new Error("That session is not open")
    }
    const state = s.info().state
    if (state !== "ended" && state !== "error") throw new Error("That session is still open.")
    const again = s.restartOptions()
    const createdAt = s.createdAt
    await s.close()
    this.#sessions.delete(id)
    return await this.start({ ...again, restore: { id, createdAt, wasRunning: false } })
  }

  async forceStop(id: string): Promise<Session> {
    const s = this.#sessions.get(id)
    const c = this.#coming.get(id)
    if (!s && c?.info.state === "error" && c.opts.restore) {
      // One that could not come back: Start again tries once more, without carrying on by itself. A suspended one
      // asks the memory governor first (C-004), and stays suspended if it is refused.
      if (c.info.suspended) {
        await this.#deps.governor?.admit("session started again", { sessionId: id })
      }
      const info: SessionInfo = { ...c.info, state: "starting" }
      delete info.error
      delete info.suspended
      this.#coming.set(id, { ...c, info })
      this.emit("session", info)
      return await this.start({ ...c.opts, restore: { ...c.opts.restore, forced: true, wake: false } })
    }
    if (!s) throw new Error("That session is not open")
    const again = s.restartOptions()
    const wasRunning = s.running
    const createdAt = s.createdAt
    await s.close()
    this.#sessions.delete(id)
    return await this.start({ ...again, restore: { id, createdAt, wasRunning, forced: true } })
  }

  /**
   * A session that was working when its Claude Code crashed is started again on the same conversation and carries on
   * where it was (owner, 1 Nov: a crash when Windows ran out of memory stopped a build session). At most twice in 30
   * minutes, never with the kill switch engaged, and only once it is in the audit log. One that was not working, or
   * that has crashed too often, stays stopped with the reason in words, and Start again is yours.
   */
  /** Owner, 18 Dec: how many times each session was started again for settings still loading, in the last 10 minutes. */
  readonly #settingsTries = new Map<string, number[]>()

  /**
   * REV-041 H1, M1, L2: tries again pending for a session, by id. Close or Stop moves its count on and wakes what waits,
   * so no try begun before it carries on, at a wait or between starts.
   */
  readonly #retryGens = new Map<string, number>()
  readonly #retryWakers = new Map<string, Set<() => void>>()

  #retryGen(id: string): number {
    return this.#retryGens.get(id) ?? 0
  }

  /** Waits `ms`; true if the try is still wanted then (nothing closed or stopped the session meanwhile). */
  #waitRetry(id: string, gen: number, ms: number): Promise<boolean> {
    if (this.#retryGen(id) !== gen) return Promise.resolve(false)
    return new Promise((resolve) => {
      const set = this.#retryWakers.get(id) ?? new Set<() => void>()
      this.#retryWakers.set(id, set)
      const done = (wanted: boolean) => {
        clearTimeout(t)
        set.delete(wake)
        if (!set.size) this.#retryWakers.delete(id)
        resolve(wanted && this.#retryGen(id) === gen)
      }
      const wake = () => done(false)
      const t = setTimeout(() => done(true), ms)
      set.add(wake)
    })
  }

  /** REV-041: you closed or stopped this session: every try again pending for it ends now. Whether one was waiting. */
  cancelRetries(id: string): boolean {
    this.#retryGens.set(id, this.#retryGen(id) + 1)
    const set = this.#retryWakers.get(id)
    const waiting = !!set?.size
    for (const wake of [...(set ?? [])]) wake()
    return waiting
  }

  /**
   * REV-041 H1, H2: Close from you. Tries again pending end; one still starting is put away; one that stopped with an
   * error ends, so it leaves the saved sessions and does not come back at the next start. True if there was one.
   */
  async closeByYou(id: string): Promise<boolean> {
    this.cancelRetries(id)
    const s = this.#sessions.get(id)
    if (!s) return this.dismiss(id)
    await s.close({ byYou: true })
    return true
  }

  /**
   * Owner, 18 Dec ("Ask - didnt work"): Claude Code refused to start because it was still loading the organisation's
   * settings. After a few seconds the session is started again on the same id and asked your message again, up to
   * three times in ten minutes; then it stays stopped with Claude Code's reason, and Start again.
   */
  async #afterSettingsLoading(s: Session, text: string | undefined, wasRunning = false): Promise<void> {
    const now = Date.now()
    const tries = (this.#settingsTries.get(s.id) ?? []).filter((t) => now - t < 10 * 60_000)
    if (tries.length >= SETTINGS_TRIES) {
      this.#deps.log(`session ${s.id} (${s.project}): Claude Code is still loading the organisation's settings; not tried again`)
      return
    }
    this.#settingsTries.set(s.id, [...tries, now])
    // R-473: longer each time (5 s, then the start backoff's waits), as it can take minutes under load.
    const waits = this.#deps.settingsBackoffMs ?? SETTINGS_BACKOFF_MS
    // REV-041 H1, L2: Close or Stop during the wait ends it at once, and nothing starts afterwards.
    const gen = this.#retryGen(s.id)
    const wanted = await this.#waitRetry(s.id, gen, tries.length === 0 ? Math.min(SETTINGS_WAIT_MS, waits[0] ?? SETTINGS_WAIT_MS) : (waits[tries.length - 1] ?? SETTINGS_WAIT_MS))
    // You may have closed or stopped it, or engaged the kill switch, meanwhile.
    if (!wanted || this.#deps.kill.isEngaged() || this.#sessions.get(s.id) !== s) return
    // With your message, it is asked again; without one, one that was working carries on (R-473).
    const opts: StartSessionOptions = {
      ...s.restartOptions(),
      restore: { id: s.id, createdAt: s.createdAt, wasRunning: text === undefined && wasRunning, ...(text !== undefined ? { ask: text } : {}) },
    }
    this.#sessions.delete(s.id)
    await s.close()
    // REV-041 M1: closed or stopped while the old one was put away: it ends, and is not started.
    if (this.#retryGen(s.id) !== gen) {
      await s.close({ byYou: true })
      return
    }
    if (this.#deps.kill.isEngaged()) return
    this.expect(opts)
    try {
      await this.start(opts)
      this.#deps.log(`session ${s.id} (${s.project}) started again: Claude Code had been loading the organisation's settings`)
    } catch (e) {
      this.#deps.log(`session ${s.id} could not start again after the settings loaded: ${(e as Error).message}`)
    }
  }

  async #afterCrash(s: Session, c: { wasRunning: boolean; message: string }): Promise<void> {
    if (!c.wasRunning || this.#deps.kill.isEngaged() || this.#sessions.get(s.id) !== s) return
    if (!this.#crashes.take(s.id)) {
      this.#deps.log(`session ${s.id} (${s.project}) crashed again; not started again by itself`)
      return
    }
    const written = await this.#deps.audit.record({
      session: s.id,
      event: "session_restarted_after_crash",
      channel: "host",
      tool: "session",
      cwd: s.cwd,
      project: s.project,
      input: { exit: c.message },
      verdict: {
        outcome: "allow",
        ruleId: "session-restarted-after-crash",
        reason:
          "Claude Code crashed while the session was working, so Codehouse started it again on the same conversation.",
        risk: 0,
        decidedBy: "rules",
        policyHash: this.#deps.policy()?.hash ?? "",
      },
      latencyMs: 0,
    })
    // Checked again after the wait: you may have closed it, or engaged the kill switch, meanwhile.
    if (!written || this.#deps.kill.isEngaged() || this.#sessions.get(s.id) !== s) return
    const opts: StartSessionOptions = {
      ...s.restartOptions(),
      restore: {
        id: s.id,
        createdAt: s.createdAt,
        wasRunning: true,
        crashed: true,
        // Review, 19 Dec (Host 7): the run goes on counting from where it was.
        ...(s.info().carryOn && !s.info().carryOn!.ended ? { carry: { turns: s.info().carryOn!.turns, spentUsd: s.info().carryOn!.spentUsd } } : {}),
      },
    }
    this.#sessions.delete(s.id)
    await s.close()
    // Listed as coming back, so if it cannot start it stays on screen with the reason and Start again.
    this.expect(opts)
    try {
      await this.start(opts)
      this.#deps.log(`session ${s.id} (${s.project}) started again after a crash`)
    } catch (e) {
      this.#deps.log(`session ${s.id} could not start again after a crash: ${(e as Error).message}`)
    }
  }

  async closeAll(): Promise<void> {
    await this.#dropWarm("Codehouse is closing")
    await Promise.allSettled(
      [...this.#sessions.values(), ...this.#starting.values()].map((s) => s.close()),
    )
  }
}
