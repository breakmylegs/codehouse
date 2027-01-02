import { portHolder, windowsSnapshot } from "./session-procs.js"
import { checkScratch, removeScratch, sizeText } from "./scratch-delete.js"
import { SecretHolds } from "./secret-holds.js"
import { Honeytokens } from "./honeytokens.js"
import { Scratchpad } from "./scratchpad.js"
import { anomaly, spendBySession, usualRate } from "./cost-anomaly.js"
import { needsTwo, TWO_PERSON_RULE } from "./two-person.js"
import { devDriveCheck, readDevDrive } from "./devdrive.js"
import { containerCheck, containerFor, findPodman } from "./container-runs.js"
import { IacPlans } from "./iac-plans.js"
import { PriceSheets, priceSheetCheck } from "./price-sheet.js"
import { ContractSnapshots } from "./contract-snapshots.js"
import { LogStore } from "./log-capture.js"
import { ReproStore } from "./repro.js"
import type { ActionDeps, ActionRequest, ActionResult } from "./codehouse-action.js"
import { cpuSampler, Scheduler, SchedulerCancelled } from "./scheduler.js"
import { LockTable } from "./locks.js"
import { HandoverStore, handoverReply, handoverText } from "./handover.js"
import { RunStore } from "./workflows.js"
import { NightStore } from "./night-shift.js"
import { outcomes } from "./outcomes.js"
import { WorkItemStore } from "./work-items.js"
import { DodTicks, dodItems, dodStatus, readDod } from "./dod.js"
import { findProjectRoot, refusesUnattended } from "@gatehouse/policy"
import { changedFiles } from "./handover.js"
import { applyPricing } from "./model-pricing.js"
import { startReceiver, TraceStore, TraceTokens } from "./trace-receiver.js"
import { projectCommand } from "./claims.js"
import { AdversaryStore } from "./adversary.js"
import { powerShellExe } from "@gatehouse/policy"
import { lockdownCheck, readLockdown } from "./lockdown.js"
import { groupPolicyCheck, readGroupPolicy } from "./group-policy.js"
import { EGRESS_BUSY_MS, EgressMonitor, egressBusy, egressDue, windowsSampler } from "./egress.js"
import { KnowledgeKey } from "./knowledge-pack.js"
import { noteMemory, reportLastStop } from "./last-stop.js"
import { TestLocks } from "./test-locks.js"
import { sessionPorts } from "./session-ports.js"
import { checkIntent } from "./intent-drift.js"
import type { MutationExec } from "./mutation.js"
import { VulnCommitGuard, VulnSnapshot } from "./vuln-snapshot.js"
import { EvidenceService, EvidenceStore } from "./evidence.js"
import { AnchorService } from "./anchors.js"
import { SastCommitGuard } from "./sast.js"
import { INSTRUCTIONS_RULE, InstructionPins } from "./instruction-pins.js"
import { drainToolCalls } from "./update-drain.js"
import { makeClaimJudge } from "./claim-judge-run.js"
import { TimelineSigner } from "./timeline-export.js"
import { BOARD_READING_MS, helperReader, commitPercent, memoryPoint, MemoryGovernor } from "./memory-governor.js"
import { startPulse } from "./host-pulse.js"
import { macMemoryReader } from "./memory-governor-mac.js" // Mac fork
import { macAway } from "./away-mac.js" // Mac fork
import { windowsAway } from "./away-windows.js"
import { MacPresence } from "./presence-mac.js" // Mac fork
import fs from "node:fs"
import { pickFilesWithWindows } from "./attach-api.js"
import { SlackChannel, SlackSecretStore } from "./push/slack.js"
import { NtfyChannel, NtfySecretStore } from "./push/ntfy.js"
import { ExtraSpendToday, LimitPauser, pausePoint } from "./limit-pause.js"
import { Telemetry } from "./telemetry.js"
import { routineSessionOptions, RoutineScheduler, RoutineStore, type Routine } from "./routines.js"
import { proposeRules, RulesProposals } from "./rules-proposals.js"
import { QuietRuns } from "./quiet-runs.js"
import { INTERVAL_RUN_MAX_MS, RunWatchdog } from "./run-watchdog.js"
import { RoutineDrafts } from "./routine-drafts.js"
import { agentPrompt, START_RULE, startChild, waitForSession } from "./orchestrate.js"
import { LinkStore } from "./links.js"
import { LinkService, type LinkSession } from "./links-service.js"
import { TriggerWatcher } from "./routine-triggers.js"
import { fillPrompt } from "./webhooks.js"
import { CliAccess, cliSession, settledSession } from "./cli-access.js"
import { HostStalls } from "./host-stalls.js"
import { resolveSecret, SecretTerms } from "./secret-providers.js"
import { refuseRequest, SecretRequests } from "./secret-requests.js"
import { AutonomyStore } from "./autonomy.js"
import { LooseningStore } from "./loosening.js"
import { NoticeBatcher } from "./notice-batch.js"
import { BoardStore } from "./board.js"
import { buildPhoneSessions, PhoneLive, PhoneSessionsSharer } from "./phone-sessions.js"
import { OpenSessionsStore, restoreOpenSessions } from "./open-sessions.js"
import { chatArtifactClient } from "./artifact-client.js"
import { ArtifactStore } from "./artifacts.js"
import { clearTemp } from "./housekeeping.js"
import { PromptStore } from "./prompts.js"
import { chatMemoryClient } from "./memory-client.js"
import { MemoryStore } from "./memory.js"
import { ProjectStore } from "./projects.js"
import { findLimitsExe, limiter } from "./limits.js"
import { HeldOutChecks, type HeldOutExec } from "./heldout.js"
import { runCodehouseAction } from "./codehouse-action.js"
import { PULL_FF } from "./git-panel.js"
import { runHeldOutFor } from "./heldout-session.js"
import os from "node:os"
import { MoveService, ghCli } from "./move/move-service.js"
import { TransferService } from "./move/transfer-service.js"
import { InStepService } from "./move/instep-service.js"
import { LocalRelay } from "./relay/local.js"
import { helperPickers, pickFolderWithWindows, saveAsWithWindows } from "./folder-picker.js"
import { pickFolderWithMac, saveAsWithMac } from "./folder-picker-mac.js" // Mac fork
import { findCodehouseHelper } from "./win-helper.js"
import { ChatStore } from "./chat/db.js"
import { ChatRecorder } from "./chat/recorder.js"
import { findEdge, hasAppLink, realLauncher } from "./chat/handoff.js"
import { macLauncher } from "./chat/handoff-mac.js" // Mac fork
import { DEFAULT_SEED } from "./chat/continue.js"
import { createSummariser } from "./chat/summarise.js"
import { createRecapWriter } from "./recap-writer.js"
import { createBtwWriter } from "./btw.js"
import { createTitleWriter } from "./title-writer.js"
import { SessionTimeline, summariesOn } from "./session-timeline.js"
import { Power, readPowerWith } from "./power.js"
import { SessionSettler } from "./session-settle.js"
import { createTimelineWriter } from "./timeline-writer.js"
import { chatFolderOf } from "./triage.js"
import { CnwService } from "./cnw/service.js"
import { SyncService } from "./sync/service.js"
import { checkWorktreeSetup } from "./worktree-setup.js"
import { bridgeFor, toolsChanged } from "./mcp-builder/bridge.js"
import { McpRunner } from "./mcp-builder/runner.js"
import { BuiltServers } from "./mcp-builder/store.js"
import { cleanUp } from "./worktree-cleanup.js"
import { PrWatcher } from "./forge/watch.js"
import { viewPullRequest } from "./forge/github.js"
import { findClaudeBinary, SignInFlow } from "./signin.js"
import { binaryRunner, Marketplace } from "./marketplace.js"
import { EvalStore, PluginEvaluator } from "./plugin-eval.js"
import { readItModels } from "./providers/it-models.js"
import { claudeVersion } from "./doctor.js"
import { Worktrees } from "./worktrees.js"
import { Pairing } from "./pairing.js"
import { watchedResult } from "./watch-session.js"
import { SecretExceptionsService } from "./secret-exceptions-service.js"
import { canaryProblem, runCanaries, type CanaryRun } from "./canaries.js"
import { REASON_TEXT, SafeMode, safeModePlan, type SafeModeReason } from "./safe-mode.js"
import { RedactionLists, withTeamTerms } from "./redaction-lists.js"
import { readSchema, resultInstruction, TaskResults } from "./task-results.js"
import { ConflictWatch, conflictLine, runGit } from "./conflict-check.js"
import { behindLine, branchState } from "./branch-current.js"
import { checkRuntime, runtimeLabel, type LocalRuntimeConfig } from "./providers/local-runtime.js"
import { localQuery } from "./providers/local-query.js"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import {
  getSessionMessages,
  listSessions,
  query,
  renameSession,
  resolveSettings,
  type Options,
} from "@anthropic-ai/claude-agent-sdk"
import {
  PolicyEngine,
  PolicyStore,
  PwshWorker,
  redact,
  redactString,
  MANAGED_ERROR,
  managedRefusal,
  phoneAllowed,
} from "@gatehouse/policy"
import { sanitiseEnv, type Health } from "@gatehouse/shared"
import { AuditWriter } from "@gatehouse/shared/audit"
import {
  auditDir,
  configPath,
  gatehouseDataDir,
  GatehouseConfig as GatehouseConfigSchema,
  loadConfig,
  writeFileAtomic,
  type GatehouseConfig,
  managedPolicyDir,
  useShadowCheckpoints,
  watchStalls,
  profileFor,
} from "@gatehouse/shared/node"
import { AccountMonitor, type QueryFn } from "./account.js"
import { Accounts, MAIN_ACCOUNT, type AccountEntry } from "./accounts.js"
import { AccountReader, everyAccount } from "./account-history.js"
import { APPROVER_TIMEOUT_MS, ApproverClient, FLOOR_HOOK_TIMEOUT_S } from "./approver-client.js"
import { hostFallback } from "./approver-fallback.js"
import { hqKind, seedHqManaged, within } from "./hq-managed.js"
import { HqStream, type HqApprovals, type HqSources } from "./hq-stream.js"
import { HqInbox } from "./hq-input.js"
import { HqUnlocks } from "./hq-unlock.js"
import { ApproverProcess, freePort, generateToken } from "./approver-process.js"
import { Broker } from "./broker.js"
import { CheckpointManager } from "./checkpoints.js"
import { GrantUses } from "./grant-uses.js"
import { createCompanionSdkServer } from "./companion-server.js"
import { lookAtPage } from "./page-look.js"
import { readAbout, readLinked, type AboutDeps } from "./about-session.js"
import { noteFor } from "./carry-on.js"
import { denyOutput } from "./hooks.js"
import { HostAudit } from "./hostaudit.js"
import { LocalModelsService } from "./providers/local-models-service.js"
import { computeAnalytics, computeDigest } from "./analytics.js"
import { retrospective, weekKey, type Week } from "./retrospective.js"
import { recordsSince } from "./api.js"
import { DigestScheduler } from "./digest.js"
import { HostKillSwitch } from "./kill.js"
import { sealerFor, type Protector } from "./relay/protector.js"
import { PhoneService } from "./relay/service.js"
import { PhoneStore } from "./relay/store.js"
import type { HostApp } from "./server.js"
import { SessionManager, type SessionDeps } from "./sessions.js"
import { TerminalManager } from "./terminal.js"
import { SessionHistory, type SessionSdk } from "./history.js"
import { messageTimes, transcriptFile } from "./transcript-times.js"
import { SessionMetaStore, unarchiveWhenWorking } from "./session-meta.js"
import { chargedSpend, localDay, UsageStore } from "./usage.js"
import { EffortLog } from "./effort-log.js"
import { AiRegister } from "./ai-register.js"
import { ResidencyLog } from "./residency.js"
import { LegalHolds, minRetentionDays, retentionDays, type RetentionConfig } from "./retention.js"
import { SkillLog } from "./skills.js"
import { OnboardingProgress } from "./onboarding.js"
import { EnergyLog } from "./energy.js"
import { rehearse } from "./rehearsal.js"
import { UpdateService, type UpdateServiceOptions, type Updates } from "./update/service.js"
import { MacUpdateService } from "./update/service-mac.js" // Mac fork
import { MAC_CHANNEL_TAG, MAC_UPDATE_FILE, MAC_UPDATE_SIGNATURE, macTag } from "./update/release-mac.js" // Mac fork
import { GitHubSource } from "./update/source.js"
import { ChangelogStore } from "./update/changelog.js"
import { EgressProxy } from "./egress-proxy.js"
import { TestExplorer } from "./test-explorer.js"
import { refreshSeedRules, type SeedResult } from "./seed-rules.js"
import { LanguageServers } from "./lsp-client.js"
import { codeIntel } from "./code-intel.js"
import { routineClient } from "./routine-tools.js"
import { TsService } from "./ts-service.js"
import { Debugger, debugClient } from "./dap-client.js"
import { Sharing } from "./share.js"
import { UpdateTokenStore } from "./update/token.js"
import { execFileSync } from "node:child_process"

const here = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(here, "../../..")

export interface HostOptions {
  /** Replaces the SDK's query(), for tests. */
  queryFn?: QueryFn
  /** Do not start the Approver process (tests that bring their own). */
  approver?: { url: string; token: string } | "spawn"
  env?: NodeJS.ProcessEnv
  config?: GatehouseConfig
  rulesPath?: string
  log?: (line: string) => void
  /** How the device token and the Host's phone key are kept on disk. Defaults to DPAPI on Windows. */
  phoneProtector?: Protector
  /** Called when something outside the server changes health, such as a finished sign-in. */
  onHealthChanged?: () => void
  /** Each step of the start, in words, for the start-up picture. */
  onProgress?: (text: string) => void
  /** Keeps the open sessions and brings them back at the next start. The desktop Host does; the CLI does not. */
  keepOpenSessions?: boolean
  /** Runs sessions inside job objects with their resource limits (Codehouse-Limits.exe). The desktop Host does. */
  limitResources?: boolean
}

export interface Host {
  /** N38: the live stream of HQ-managed sessions, served to Everworld's relay on /node/v1/. */
  hqStream: HqStream
  /** N39: the CEO's messages from HQ, through the relay. */
  hqInbox: HqInbox
  app: HostApp
  updates: Updates
  config: GatehouseConfig
  approverProcess: ApproverProcess | undefined
  store: PolicyStore
  pwsh: PwshWorker
  /** O41: the connection to Codehouse Neighbourhood Watch, off until paired and switched on. */
  cnw: CnwService
  /** E-089: the power source, and (Mac fork) whether the battery is low. */
  power: Power
  /** Mac fork: Codehouse.app's news of the screen locking, sleep, wake and power. Only on a Mac. */
  presence: MacPresence | undefined
  start(): Promise<void>
  stop(): Promise<void>
}

/**
 * How to start another Codehouse program as a Node child: its built file when the package has one (apps/<name>/dist/
 * main.mjs, made by scripts/bundle.mjs), otherwise its TypeScript source through tsx.
 */
/**
 * O61, 28 Nov: V8 flags each Node child starts with: only the baseline WebAssembly compiler, since the optimising one,
 * compiling the tree-sitter grammars, made a process die ("out of memory: Zone") when memory was short. V8 reads it only
 * at start and not from NODE_OPTIONS. packaging/Common.cs (NodeFlags) starts the Host with the same.
 */
export const NODE_FLAGS = ["--liftoff-only"]

export function childArgs(name: "approver" | "relay"): string[] {
  const built = path.join(REPO_ROOT, "apps", name, "dist", "main.mjs")
  return fs.existsSync(built)
    ? [...NODE_FLAGS, built]
    : [...NODE_FLAGS, "--import", tsxLoaderUrl(), path.join(REPO_ROOT, "apps", name, "src", "main.ts")]
}

/** The loader URL a child process in another folder needs to run TypeScript directly. */
export function tsxLoaderUrl(): string {
  return pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href
}

/**
 * Assembles the Host's parts: the policy and its PowerShell parser, the Approver process and its client,
 * the audit log, the broker, the kill switch, usage and checkpoints, the account monitor and the session
 * manager. The real Host and the command line harness both start here, so they behave the same.
 */
export function createHost(opts: HostOptions = {}): Host {
  const env = opts.env ?? process.env
  const log = opts.log ?? ((line: string) => process.stderr.write(`[host] ${line}\n`))
  const config = opts.config ?? loadConfig(env)
  // E-080: your redaction list and every imported team list, together, wherever config.redactTerms is read.
  const redactionLists = new RedactionLists(gatehouseDataDir(env))
  // T-134: values read from 1Password are redacted like your own list, from the moment they are read.
  const secretTerms = new SecretTerms()
  const teamTerms = withTeamTerms(config, redactionLists, () => secretTerms.terms())
  const secretDeps = { enabled: () => config.onePassword === true, terms: secretTerms }
  // Why Codehouse last stopped, when the launcher noted the Host's last error lines: redacted into host.log, then
  // deleted. And the Host's memory, every 15 minutes, so a slow growth towards the heap limit shows before a stop.
  reportLastStop(gatehouseDataDir(env), (t) => redactString(t, { terms: config.redactTerms }), log)
  noteMemory(log)
  // N25: a held event loop is noted with how long, so slow spells can be traced to the process that was stuck.
  // N36 (31 Dec): and when stalls repeat (3 in a minute), where the time goes is sampled for 20 s, in this process only,
  // at most every 30 minutes, and the functions that held it are logged, so the cause can be found.
  watchStalls("Host", log, { profiling: { after: 3, forMs: 20_000, gapMs: 30 * 60_000, profile: (ms) => profileFor(ms, log, "Host") } })
  // FI-163: program starts a minute, the Host's CPU and how late its loop ran, every ten minutes, beside the stalls.
  startPulse(log)
  // C-015: adaptive autonomy that only lowers: each project's cap, kept in the data folder.
  const autonomy = new AutonomyStore(path.join(gatehouseDataDir(env), "autonomy.json"), () => gpo?.cap)
  // T-135: secrets you give a session for one command, desktop only; their values are redacted like the above.
  const secretRequests = new SecretRequests(secretTerms, () => opts.onHealthChanged?.())
  const rulesPath =
    opts.rulesPath ??
    env.GATEHOUSE_RULES_PATH ??
    config.rulesPath ??
    path.join(REPO_ROOT, "policy", "rules.yaml")
  const rulesDir = path.dirname(rulesPath)
  const localRules = env.GATEHOUSE_LOCAL_RULES ?? path.join(rulesDir, "rules.local.yaml")
  // D-097: read once, when Doctor first asks.
  let lockdownOnce: Promise<import("./doctor.js").DoctorCheck> | undefined
  // D-095: Group Policy, read once now; tightening only, merged like IT's managed policy.
  const gpo = readGroupPolicy()
  if (gpo?.ignored.length) log(`group policy: ignored ${gpo.ignored.join("; ")}`)
  const loadOptions = {
    ...(gpo ? { registryOverlay: gpo } : {}),
    rulesPath,
    overlayDir: env.GATEHOUSE_OVERLAY_DIR ?? path.join(rulesDir, "projects"),
    localPath: localRules,
    // ADR 0086: secret exceptions, kept in Codehouse's data folder, which no session can write (D-060).
    secretExceptionsPath: path.join(gatehouseDataDir(env), "secret-exceptions.json"),
    libraryDir: env.GATEHOUSE_LIBRARY_DIR ?? path.join(rulesDir, "library"),
    userRulesPath: env.GATEHOUSE_USER_RULES ?? path.join(rulesDir, "rules.user.yaml"),
    // B37: IT's signed policy, when there is one.
    managedDir: managedPolicyDir(env),
    // C-055: signed shared rule packs, and the keys you trust to sign them (Settings). The folder is made now so the
    // policy watches it from the start, and a pack installed later (E-092) takes effect without a restart.
    sharedPacksDir: (() => {
      const dir = path.join(gatehouseDataDir(env), "rule-packs")
      fs.mkdirSync(dir, { recursive: true })
      return dir
    })(),
    trustedPackKeys: config.rulePackKeys ?? [],
    ...(config.workspaceRoots ? { workspaceRootsOverride: config.workspaceRoots } : {}),
    ...(config.projectsFolder ? { extraWorkspaceRoots: [config.projectsFolder] } : {}),
  }

  const store = new PolicyStore(loadOptions)
  const pwsh = new PwshWorker()
  // E-100: the last run of the invariant canaries; a failure there refuses new sessions (canaryProblem below).
  let lastCanaries: CanaryRun | undefined
  const engine = new PolicyEngine({
    getPolicy: () => store.current,
    pwsh,
    sensitiveTerms: () => config.redactTerms ?? [],
    allowedLicences: () => config.allowedLicences,
  })
  const dir = auditDir(env)
  const audit = new HostAudit(
    new AuditWriter({ dir, redact: (v) => redact(v, { terms: config.redactTerms }) }),
    log,
  )
  // E-096: safe mode, its record of starts, and what this start leaves out (all on until start() reads it).
  const safeMode = new SafeMode(gatehouseDataDir(env), {
    audit: (event, input) =>
      audit.record({
        session: "desktop",
        event,
        channel: "host",
        tool: "safe-mode",
        input,
        verdict: {
          outcome: "allow",
          ruleId: event.replace(/_/g, "-"),
          reason:
            event === "safe_mode_entered"
              ? `Codehouse went into safe mode: ${REASON_TEXT[(input.reason as SafeModeReason) ?? "doctor"]}.`
              : event === "host_crash_restart"
                ? "Codehouse started after stopping unexpectedly."
                : "Codehouse left safe mode from the desktop.",
          risk: 0,
          decidedBy: event === "safe_mode_left" ? "human-desktop" : "rules",
          policyHash: "",
        },
        latencyMs: 0,
      }),
  })
  let plan = safeModePlan(false)
  let safePluginsOff: string[] = []
  const phoneHolder: { svc?: PhoneService } = {}
  // Mac fork (owner, 25 Nov): Codehouse.app's news of the screen locking, sleep, wake and power (presence-mac.ts). Each
  // part it reaches is made below, before any line can arrive.
  const presence: MacPresence | undefined =
    process.platform === "darwin"
      ? new MacPresence({
          hurry: (): number => broker.hurry(),
          nudgeRelay: () => phoneHolder.svc?.nudge(),
          checkPower: () => power.check(),
          checkUpdates: () => updates.check(),
          log,
        })
      : undefined
  const broker = new Broker({
    phone: {
      deliver: (r) =>
        phoneHolder.svc
          ? phoneHolder.svc.deliver(r)
          : Promise.reject(new Error("No phone is paired")),
      cancel: (id, summary) =>
        phoneHolder.svc ? phoneHolder.svc.cancel(id, summary) : Promise.resolve(),
    },
    phoneExpiryMs: config.phoneExpiryMs,
    hardTimeoutMs: config.hardTimeoutMs,
    quietHours: () => config.quietHours ?? store.current?.rules.quietHours,
    // E-094: off unless set in Settings, Phone and notifications.
    ladder: () =>
      config.escalationLadder
        ? {
            phoneMs: (config.escalationLadder.phoneAfterMinutes ?? 0) * 60_000,
            pushMs: (config.escalationLadder.pushAfterMinutes ?? 0) * 60_000,
            onlyWhenHere: config.escalationLadder.onlyWhenHere === true,
          }
        : undefined,
    ...(process.platform === "darwin" ? { away: macAway(undefined, presence) } : {}), // Mac fork
    // E-002: and on Windows, idle time and the lock screen.
    ...(process.platform === "win32" ? { away: windowsAway() } : {}),
    redact: (v) => redact(v, { terms: config.redactTerms }),
    // E-032: a Severe request in a project under the two-person rule needs the desktop and the phone's passkey.
    coSign: (spec) => needsTwo(spec.project, spec.verdict.risk, config.twoPerson),
  })
  // E-032: the first of the two allows is recorded as it comes; the decision itself is recorded when the second does.
  broker.on("half", ({ id, sessionId, side }) =>
    void audit
      .record({
        session: sessionId,
        event: "two_person_half",
        channel: side,
        tool: "broker",
        cwd: "",
        input: { requestId: id, side },
        verdict: {
          outcome: "escalate",
          ruleId: TWO_PERSON_RULE,
          reason: `Allowed on the ${side === "phone" ? "phone" : "desktop"}; under the two-person rule it still waits for the ${side === "phone" ? "desktop" : "phone's passkey"}.`,
          risk: 0,
          decidedBy: side === "phone" ? "human-phone" : "human-desktop",
          policyHash: store.current?.hash ?? "",
        },
        latencyMs: 0,
      })
      .catch(() => undefined),
  )
  // 15 seconds, or 35 while the policy has the judge on (its own limit is 25). Still bounded, still fail-closed.
  // It was 5: on a busy laptop (Claude streaming a 40,000 character file, 29 Oct) a 30 ms answer took 7 seconds
  // to come back, and the call went to a person even in Extreme approval.
  const approverTimeout = (): number =>
    store.current?.rules.defaults?.judge?.enabled === true ? 35_000 : APPROVER_TIMEOUT_MS
  const usage = new UsageStore(path.join(gatehouseDataDir(env), "usage.json"))
  // E-063: your active time, the agent's time and the cost, by project and day; on this computer only.
  const effort = new EffortLog(path.join(gatehouseDataDir(env), "effort.json"))
  // E-090: CPU time by project and day, for the energy estimate.
  const energy = new EnergyLog(path.join(gatehouseDataDir(env), "energy.json"))
  // E-069: every model each project used, with its card.
  const aiRegister = new AiRegister(path.join(gatehouseDataDir(env), "ai-register.json"))
  // E-068: where each session's words went, and the region its card states.
  const residency = new ResidencyLog(path.join(gatehouseDataDir(env), "residency.json"))
  // E-066: legal holds suspend deletion; retention follows each project's classification.
  const legalHolds = new LegalHolds(path.join(gatehouseDataDir(env), "legal-holds.json"))
  // G27: undo points for a folder outside git, kept in Codehouse's data folder, never in the folder itself.
  useShadowCheckpoints(path.join(gatehouseDataDir(env), "undo"))
  const checkpoints = new CheckpointManager({
    config: () => config,
    policy: () => store.current,
    log,
  })
  // C-013: how often each remembered rule with a use limit has allowed a call.
  const grants = new GrantUses(path.join(gatehouseDataDir(env), "grant-uses.json"), () => store.current)

  // The Approver: spawned with a fresh token, or one that already exists (tests).
  let approverProcess: ApproverProcess | undefined
  let approverClient: ApproverClient
  const spawnApprover = opts.approver === undefined || opts.approver === "spawn"
  const approverToken = spawnApprover ? generateToken() : (opts.approver as { token: string }).token
  // O30: an evaluation that timed out is tried once more; say so, so a stalled Approver shows in host.log.
  const approverRetry = (call: { toolName: string }) => log(`approver: an evaluation of ${call.toolName} timed out; trying once more with twice the time`)
  const approverPortPromise = spawnApprover ? freePort() : Promise.resolve(0)
  let approverUrl = spawnApprover ? "" : (opts.approver as { url: string }).url
  // N36 (Everworld R-443, owner FI-129): when the Approver cannot answer in time, the same signed rules decide here.
  const approverFallback = hostFallback({
    engine,
    policyHash: () => store.current?.hash,
    killed: () => kill.isEngaged(),
    audit: (r) =>
      audit.record({ session: r.session, event: r.event, channel: "host", tool: r.tool, ...(r.toolUseId ? { toolUseId: r.toolUseId } : {}), cwd: r.cwd, input: r.input, verdict: r.verdict, latencyMs: r.latencyMs }),
    log,
  })
  approverClient = new ApproverClient({
    url: approverUrl || "http://127.0.0.1:9/mcp",
    token: approverToken,
    timeoutMs: approverTimeout,
    onRetry: approverRetry,
    fallback: approverFallback,
  })

  // Assigned once, below, after the kill switch that needs it is built, so it cannot be a const here.
  // eslint-disable-next-line prefer-const
  let manager!: SessionManager
  // eslint-disable-next-line prefer-const
  let terminal!: TerminalManager
  let routineTriggers: TriggerWatcher<Routine> | undefined
  const kill = new HostKillSwitch({
    broker,
    audit,
    approver: { setKillSwitch: (e, by, reason) => approverClient.setKillSwitch(e, by, reason) },
    // The kill switch also stops your own commands in the terminal pane.
    interruptAll: () => {
      terminal.stopAll()
      // E-049: what waits to start is cancelled at once.
      scheduler.cancelAll()
      return manager.interruptAll()
    },
    env,
    log,
  })

  const lockTable = new LockTable()
  const dodTicks = new DodTicks()
  const handovers = new HandoverStore(path.join(gatehouseDataDir(env), "handovers.json"))
  const queryFn: QueryFn = opts.queryFn ?? (query as unknown as QueryFn)
  const probeOptions = (probeEnv: Record<string, string | undefined>): Options => ({
    cwd: process.cwd(),
    permissionMode: "default",
    env: probeEnv,
    settingSources: [],
    // The probe sends no prompt, so nothing can run. If something somehow did, it would be denied.
    canUseTool: async () => ({
      behavior: "deny",
      message: "This is an account check, not a session.",
    }),
    hooks: {
      PreToolUse: [{ hooks: [async () => denyOutput("This is an account check, not a session.")], timeout: FLOOR_HOOK_TIMEOUT_S, onFailure: "block" }],
    },
  })
  const account = new AccountMonitor({
    queryFn,
    expectedOrg: () => config.expectedOrg,
    probeOptions: () => ({
      cwd: process.cwd(),
      permissionMode: "default",
      env: sanitiseEnv(process.env),
      settingSources: [],
      // The probe sends no prompt, so nothing can run. If something somehow did, it would be denied.
      canUseTool: async () => ({
        behavior: "deny",
        message: "This is an account check, not a session.",
      }),
      hooks: {
        PreToolUse: [
          { hooks: [async () => denyOutput("This is an account check, not a session.")], timeout: FLOOR_HOOK_TIMEOUT_S, onFailure: "block" },
        ],
      },
    }),
    managedDetected: async () => {
      const r = await resolveSettings({ cwd: process.cwd(), settingSources: [] })
      return r.sources.some((s) => s.source === "managed")
    },
  })
  const managedDetected = async () => {
    try {
      const r = await resolveSettings({ cwd: process.cwd(), settingSources: [] })
      return r.sources.some((s) => s.source === "managed")
    } catch {
      return undefined
    }
  }

  const sessionMeta = new SessionMetaStore(path.join(gatehouseDataDir(env), "sessions.json"))
  // N35 (Everworld R-450): which sessions HQ manages; this node's default is written once when Everworld's folder is here.
  const hqManaged = seedHqManaged(gatehouseDataDir(env))
  // Every account's past sessions, each added one read in a worker with its own folder, so a session on an added
  // account shows its conversation again after a restart. `accounts` is made further down and asked only when read.
  const accountReader = new AccountReader({ log })
  // G34: the language servers you named in Settings, for the file view and for Claude's code_intel.
  const languageServers = new LanguageServers({ servers: () => config.languageServers, env, log })
  // Claude's code_intel: a TypeScript service of its own, started at its first question, ended with the Host.
  let claudeTs: TsService | undefined
  const history = new SessionHistory(
    everyAccount(
      {
        listSessions: listSessions as unknown as SessionSdk["listSessions"],
        getSessionMessages: getSessionMessages as unknown as SessionSdk["getSessionMessages"],
        renameSession,
      },
      () => accounts.all().filter((a) => a.id !== MAIN_ACCOUNT).map((a) => ({ id: a.id, env: accounts.env(a.id) })),
      accountReader,
      log,
    ),
    sessionMeta,
    Date.now,
    // Owner, 22 Dec: when each message read back was written, from the transcript of whichever account has the session.
    (id, dir) =>
      messageTimes(
        [
          transcriptFile(id, dir),
          ...accounts
            .all()
            .filter((a) => a.id !== MAIN_ACCOUNT)
            .map((a) => accounts.env(a.id).CLAUDE_CONFIG_DIR)
            .filter((c): c is string => Boolean(c))
            .map((c) => transcriptFile(id, dir, c)),
        ].find(Boolean),
      ),
  )
  // Ask about code: the linked session read from Claude Code's own record of it, and as it is now when it is open.
  const aboutDeps = (): AboutDeps => ({
    messages: (sdkSessionId, cwd) => history.allMessages(sdkSessionId, cwd),
    live: (id) => manager.get(id)?.info(),
    redact: (t) => redactString(t, { terms: config.redactTerms }),
  })
  const projects = new ProjectStore(path.join(gatehouseDataDir(env), "projects"))
  // Where new worktrees go is read from Settings each time one is made; a folder must be inside a workspace root.
  const worktrees = new Worktrees(gatehouseDataDir(env), {
    place: () => config.worktreeLocation,
    roots: () => store.current?.rules.workspaceRoots ?? [],
    branchPrefix: () => config.pullRequests?.branchPrefix,
  })
  // E-039: your checkout paired with a worktree, its edits mirrored there every second and a half.
  const pairing = new Pairing(gatehouseDataDir(env))
  // B34: routines, started as normal sessions on their days and times while Codehouse is open.
  const routines = new RoutineStore(path.join(gatehouseDataDir(env), "routines.json"))
  // R-311: a rules change a session proposed, waiting for you; kept in the data folder, which no session can write.
  const rulesProposalStore = new RulesProposals(path.join(gatehouseDataDir(env), "rules-proposal.json"))
  // A routine saved before routines kept an account runs on the account your most recent session used, which is
  // signed in, rather than the main one, which may not be (owner, 4 Dec).
  const latestAccount = (): string | undefined =>
    manager
      .list()
      .slice()
      .sort((a, b) => (b.activeAt ?? b.createdAt).localeCompare(a.activeAt ?? a.createdAt))[0]?.account
  // T-089: your worktree clean-up rules, if you turned any on, applied an hour after start and then every six hours.
  const cleanupTick = () => {
    const p = config.worktreeCleanup
    if (!p || !(p.unchanged || p.merged || p.inactiveDays)) return
    void cleanUp(worktrees, p, {
      open: (folder) => manager.list().some((s) => s.state !== "ended" && path.resolve(s.cwd).toLowerCase() === path.resolve(folder).toLowerCase()),
      audit,
      channel: "host",
    })
      .then((r) => r.removed.length && log(`worktree clean-up removed ${r.removed.length}`))
      .catch((e) => log(`worktree clean-up failed: ${(e as Error).message}`))
  }
  // T-080: pull requests watched for sessions, read at most every two minutes while the GitHub connection is on.
  const prWatcher = new PrWatcher({
    enabled: () => config.forges?.github === true,
    view: (cwd, n) => viewPullRequest(cwd, n),
    alive: (id) => {
      const st = manager.get(id)?.info().state
      return st !== undefined && st !== "ended"
    },
    wake: (id, text) => {
      try {
        manager.get(id)?.prompt(text)
      } catch (e) {
        log(`pull request watch could not wake ${id}: ${(e as Error).message}`)
      }
    },
    audit,
  })
  const cleanupTimers = [setTimeout(cleanupTick, 3_600_000), setInterval(cleanupTick, 6 * 3_600_000), setInterval(() => void prWatcher.tick(), 30_000)]
  for (const t of cleanupTimers) t.unref?.()
  // T-121: how many sessions each session has started.
  const childCount = new Map<string, number>()
  // E-052: side tasks that declared the shape of their result.
  const taskResults = new TaskResults()
  // T-122: routines a session drafted, for you to save on the desktop.
  const routineDrafts = new RoutineDrafts()
  const board = new BoardStore(path.join(gatehouseDataDir(env), "board.json"))
  // What chats remember: redacted before it is written, with the same word list as everything else.
  const memory = new MemoryStore(path.join(gatehouseDataDir(env), "memory"), (t) =>
    redact(t, { terms: config.redactTerms }),
  )
  // Codehouse's own temporary leftovers (owner, 1 Nov: the disk filled): cleared at start and once a day, an hour old
  // or more, so nothing still in use is touched.
  const tidy = () => {
    const r = clearTemp(60 * 60_000)
    if (r.removed)
      log(`cleared ${r.removed} temporary leftover(s), ${Math.round(r.bytes / 1024 / 1024)} MB`)
  }
  tidy()
  setInterval(tidy, 24 * 60 * 60_000).unref()
  // Your saved prompts (W1-14): redacted before they are kept, as memory is.
  const prompts = new PromptStore(path.join(gatehouseDataDir(env), "prompts.json"), (t) =>
    redactString(t, { terms: config.redactTerms }),
  )
  // What chats show in a sandbox: redacted before it is kept.
  const artifacts = new ArtifactStore(path.join(gatehouseDataDir(env), "artifacts"), (t) =>
    redact(t, { terms: config.redactTerms }),
  )
  // C-004: above the commit charge in Settings, nothing heavy of Codehouse's own starts. Read through the helper, found
  // when first needed (below); a reading it cannot have refuses nothing.
  const governor = new MemoryGovernor({
    read: process.platform === "darwin" ? macMemoryReader() : helperReader(() => helper()), // Mac fork
    point: () => memoryPoint(config.memoryGovernor),
    audit,
    log,
  })
  // E-049: Codehouse's heavy jobs wait for memory and CPU, only while the memory governor is on (owner, 16 Nov).
  const cpuBusy = cpuSampler()
  const scheduler = new Scheduler({
    probe: async () => ({ memory: commitPercent(await governor.reading()), cpu: cpuBusy() }),
    limits: () => {
      const point = memoryPoint(config.memoryGovernor)
      return point === undefined ? undefined : { memory: point, cpu: 90 }
    },
    killed: () => kill.isEngaged(),
  })
  // E-089: on battery the heavy work Codehouse starts by itself waits, new sessions start lower, and Extreme approval
  // pauses only when you chose so in Settings. Each change of power state is audited.
  // REV-018 F5: on Windows the reading comes from Codehouse-Helper.exe when it can give one, with no PowerShell.
  const powerReader = readPowerWith(() => helper())
  const power = new Power({
    ...(process.platform === "win32" ? { read: powerReader.read } : {}),
    pauseExtremeOnBattery: () => config.pauseExtremeOnBattery === true,
    pauseExtreme: () =>
      void manager
        .pauseForBattery()
        .then((n) => (n ? log(`power: paused ${n} Extreme session(s) on battery`) : undefined)),
    resumeExtreme: () => void manager.resumeAfterBattery(),
    log,
    audit: ({ source, was, low, percent }) =>
      audit.record({
        session: "host",
        event: "power_state_changed",
        channel: "host",
        tool: "power",
        input: { source, was, ...(low ? { low, percent } : {}) },
        verdict: {
          outcome: "allow",
          ruleId: "power-state",
          reason: low // Mac fork
            ? `The battery is low (${percent}%): Max approval pauses and the Mac is no longer kept awake, until mains power.`
            : source === "battery"
              ? "The computer went on battery: routines and timeline summaries wait, and new sessions start lower."
              : "The computer is on mains power: what waited for it runs now.",
          risk: 0,
          decidedBy: "rules",
          policyHash: store.current?.hash ?? "",
        },
        latencyMs: 0,
      }),
  })
  // G37: the debugger, with the adapters you named; each action audited with who took it.
  const debuggerSvc = new Debugger({
    adapters: () => config.debugAdapters,
    audit,
    killed: () => kill.isEngaged(),
    policyHash: () => store.current?.hash ?? "none",
    redact: (t) => redactString(t, { terms: config.redactTerms }),
    env,
  })
  // G26: the outgoing-connection proxy, listening only once it is on and a session starts; each refusal audited.
  const egressProxy = new EgressProxy({
    settings: () => config.sandbox,
    log,
    onBlocked: (b) =>
      void audit.record({
        session: b.sessionId,
        event: "egress_blocked",
        channel: "host",
        tool: "egress-proxy",
        input: { host: b.host, port: b.port, reason: b.reason },
        verdict: {
          outcome: "deny",
          ruleId: "egress-proxy",
          reason:
            b.reason === "not-allowed"
              ? `A connection to ${b.host}:${b.port} was refused: it is not on the allow list in Settings, Sandbox.`
              : `A connection to ${b.host}:${b.port} was refused: the upstream proxy could not be used.`,
          risk: 0,
          decidedBy: "rules",
          policyHash: store.current?.hash ?? "",
        },
        latencyMs: 0,
      }),
  })
  // O59: what secret-in-commit last held in each repository, and a finding you allowed once (never the value).
  const secretHolds = new SecretHolds()
  // E-034: each project's shared notes, in the data folder, redacted.
  const scratchpad = new Scratchpad({ dataDir: gatehouseDataDir(env), redact: (t) => redactString(t, { terms: config.redactTerms }) })
  // E-018: the decoy credentials planted in projects, kept in the data folder, never the repository.
  const honeytokens = new Honeytokens({ file: path.join(gatehouseDataDir(env), "honeytokens.json"), log })
  // ADR 0086 (owner, 6 Dec): secret exceptions, written only from the desktop's Policy page into the data folder.
  const secretExceptions = new SecretExceptionsService({ dataDir: gatehouseDataDir(env), audit, log })
  const deps: SessionDeps = {
    egress: egressProxy,
    secretHolds,
    honeytokens,
    scratchpad,
    debugger: debuggerSvc,
    governor,
    defaultResources: () => (power.onBattery ? "low" : undefined),
    queryFn,
    worktrees,
    sessionMeta: (id) => sessionMeta.get(id),
    // Owner, 27 Dec (R-278): folders where your rules refuse what would ask in a session no one is watching.
    refusesUnattended: (cwd) => refusesUnattended(store.current, cwd),
    // A chat's first message becomes its title, unless you already gave it one.
    nameChat: async (id, title) => {
      if (!sessionMeta.get(id).title) await sessionMeta.set(id, { title })
    },
    resumeSettings: (id) => sessionMeta.settings(id),
    managedPolicyProblem: () => store.status().errors.find((e) => e.startsWith(MANAGED_ERROR)),
    canaryProblem: () => canaryProblem(lastCanaries),
    // E-096: in safe mode, no warm chat and every installed plugin off in each session.
    safeMode: () => !plan.warmChat,
    pluginsOff: () => (plan.plugins ? [] : safePluginsOff),
    // Models on this computer (ADR 0011), only while other providers are on, checked before each chat starts.
    local: {
      label: () =>
        runtimeLabel((config.providers?.local ?? { kind: "ollama" }) as LocalRuntimeConfig),
      check: async (model) => {
        const p = config.providers
        if (p?.multi?.enabled !== true || !p.local)
          throw new Error("Models on this computer are not switched on.")
        const r = await checkRuntime(
          p.local as LocalRuntimeConfig,
          fetch,
          readItModels(managedPolicyDir(env)),
        )
        if (!r.ok) throw new Error(r.reason)
        if (!r.models.includes(model))
          throw new Error("That model is not one you allowed, or the runtime does not have it.")
      },
      queryFn: (model, extra) => (params) => {
        const runtime = config.providers?.local as LocalRuntimeConfig
        return localQuery(params, {
          runtime,
          model,
          models: runtime.models.map((m) => m.name),
          // The main account, so the organisation check at start is the one every session has (invariant 14).
          account: () => {
            const a = account.last()
            return a?.signedIn
              ? ({
                  email: a.email,
                  organization: a.organization,
                  subscriptionType: a.subscriptionType,
                  apiProvider: a.apiProvider,
                } as never)
              : undefined
          },
          redact: (t) => redactString(t, { terms: config.redactTerms }),
          ...(extra?.runTests ? { runTests: extra.runTests } : {}),
        }) as unknown as ReturnType<QueryFn>
      },
    },
    chatsDir: path.join(gatehouseDataDir(env), "chats"),
    projects,
    memory,
    artifacts,
    config: () => config,
    policy: () => store.current,
    engine,
    pwsh,
    audit,
    broker,
    approver: undefined as unknown as ApproverClient,
    kill,
    usage,
    effort,
    energy,
    aiRegister,
    residency,
    checkpoints,
    grants,
    // C-015: each project's cap, from its record.
    autonomy,
    secrets: secretRequests,
    secretExceptions,
    account,
    // Owner, 9 Nov: a bypass that ran out pauses its session at once, not at the next look.
    limitCheck: () => limitPauser.check(),
    // Ask about code: how a linked code session stands and the latest of what was said in it, redacted.
    aboutSaid: (about) => readAbout(about, aboutDeps()),
    companion: ({ sessionId, cwd, kind, chatProject, about }) => ({
      companion: createCompanionSdkServer({
        sessionId,
        cwd,
        // T-058: any session can show artifacts (a chart, a table, a diagram), in a sandbox with no network.
        artifacts: chatArtifactClient({
          store: artifacts,
          audit,
          sessionId,
          cwd,
          policyHash: () => store.current?.hash ?? "",
        }),
        // A chat can remember, recall and forget; a coding session has no memory tools.
        ...(kind === "chat"
          ? {
              memory: chatMemoryClient({
                store: memory,
                audit,
                sessionId,
                cwd,
                project: chatProject,
                policyHash: () => store.current?.hash ?? "",
              }),
            }
          : {}),
        // D-037: a coding session's assumptions, kept by its session.
        ...(kind !== "chat"
          ? {
              // D-065: the tests a change affects, for the inner loop.
              testImpact: true,
              // Owner, 4 Dec: your routines, listed freely, saved and removed once you allowed it on the card.
              routines: routineClient({
                store: routines,
                audit,
                sessionId,
                cwd,
                account: () => manager.get(sessionId)?.account ?? MAIN_ACCOUNT,
                redact: (t) => redactString(t, { terms: config.redactTerms }),
                policyHash: () => store.current?.hash ?? "",
              }),
              // R-311: propose a change to your rules; checked and kept for you to approve. It never applies anything.
              rulesProposals: {
                propose: proposeRules({ loadOptions, store, audit, pwsh }, rulesProposalStore, { session: sessionId, project: path.basename(cwd) }, (title, body) => {
                  void phone.notify("info", { title, body, project: "Codehouse" }).catch(() => undefined)
                  void ntfy.note(title, body, "Codehouse").catch(() => undefined)
                }),
              },
              // Code intelligence, read only, with the file view's checks (code-intel.ts).
              codeIntel: {
                ask: (op, file, line, column) =>
                  codeIntel(
                    { engine, ts: { ask: (o, r, f, p) => (claudeTs ??= new TsService({ log })).ask(o, r, f, p) }, lsp: languageServers },
                    manager.get(sessionId)?.cwd ?? cwd,
                    op,
                    file,
                    line,
                    column,
                  ),
              },
              // G37: the debugger, when an adapter is named in Settings; Claude's actions are audited as Claude's.
              ...(config.debugAdapters?.length ? { debug: debugClient(debuggerSvc, sessionId, () => manager.get(sessionId)?.cwd ?? cwd) } : {}),
              // T-135: a secret for one command, asked of you on the desktop only.
              secrets: {
                ask: async (name: string, reason: string, command: string) => {
                  const why = refuseRequest(name, command)
                  if (why) return { text: `Not asked: ${why}`, isError: true }
                  await audit.record({
                    session: sessionId,
                    event: "secret_requested",
                    channel: "host",
                    tool: "secrets",
                    cwd,
                    input: { name },
                    verdict: { outcome: "allow", ruleId: "secret-requested", reason: `The session asked you for ${name} for one command.`, risk: 0, decidedBy: "rules", policyHash: store.current?.hash ?? "" },
                    latencyMs: 0,
                  })
                  const r = await secretRequests.ask(sessionId, name, reason, command)
                  return r === "given"
                    ? { text: `The person gave ${name}. Run exactly this command next, unchanged, and it runs with ${name} set, once: ${command}` }
                    : { text: r === "declined" ? `The person declined to give ${name}.` : `Nobody answered the request for ${name} in 10 minutes.`, isError: true }
                },
              },
              // R-34 (18 Dec): a scratch folder of the session's own, deleted whole after its checks (scratch-delete.ts).
              scratch: {
                delete: async (target: string, reason: string) => {
                  const s = manager.get(sessionId)
                  if (!s) return { text: "This session is not running.", isError: true }
                  const c = await checkScratch(target, {
                    cwd: s.cwd,
                    roots: store.current?.rules.workspaceRoots ?? [],
                    startedAt: Date.parse(s.createdAt),
                  })
                  if (!c.ok) return { text: `Not deleted: ${c.why}`, isError: true }
                  const t = c.target
                  const written = await audit.record({
                    session: sessionId,
                    event: "scratch_deleted",
                    channel: "host",
                    tool: "scratch",
                    cwd: s.cwd,
                    input: { path: t.real, files: t.files, bytes: t.bytes, because: t.because, reason },
                    verdict: {
                      outcome: "allow",
                      ruleId: "scratch-delete",
                      reason: `The session deleted its scratch folder ${t.real} (${t.files} files, ${sizeText(t.bytes)}): ${t.because === "temp" ? "in the temporary folder" : "made by this session inside its folder"}.`,
                      risk: 20,
                      decidedBy: "rules",
                      policyHash: store.current?.hash ?? "",
                    },
                    latencyMs: 0,
                  })
                  if (!written) return { text: "Not deleted: it could not be recorded in the audit log.", isError: true }
                  const r = await removeScratch(t.real)
                  return r.ok
                    ? { text: `Deleted ${t.real}: ${t.files} files, ${sizeText(t.bytes)}.` }
                    : { text: `Not all deleted: ${r.why}`, isError: true }
                },
              },
              // O60: more resources for a heavy run, once you allowed raise_resources (rule resource-raise), and back.
              ...(deps.limiter
                ? {
                    resources: {
                      raise: async (level: "medium" | "higher" | "high", reason: string) => {
                        const s = manager.get(sessionId)
                        return s ? s.raiseResources(level, reason) : { text: "This session is not running.", isError: true }
                      },
                      restore: async () => (await manager.get(sessionId)?.restoreResources()) ?? { text: "This session is not running." },
                    },
                  }
                : {}),
              // Owner, 7 Dec: the servers built in Codehouse, and starting one that is stopped (rule built-mcp-tools).
              builtMcp: {
                list: async () => {
                  const all = mcpRunner.all()
                  if (all.length === 0) return { text: "No MCP servers are built in Codehouse yet." }
                  return {
                    text: all
                      .map((st) => `${st.name}: ${st.state}${st.lastDroppedAt ? `, last dropped ${st.lastDroppedAt} (${st.drops ?? 1} since Codehouse started)` : ", no drops since Codehouse started"}${st.state === "running" ? `, tools ${st.tools.map((t) => `mcp__built-${st.name}__${t.name}`).join(", ") || "none"}${st.changed ? " (held: its tools changed and could not be recorded)" : ""}` : ""}`)
                      .join("\n"),
                  }
                },
                start: async (name: string) => {
                  if (!builtServers.get(name)) return { text: `There is no MCP server called ${name} built in Codehouse.`, isError: true }
                  const st = await mcpRunner.start(name)
                  if (st.state !== "running") return { text: `${name} did not start: ${st.error ?? st.state}`, isError: true }
                  await manager.get(sessionId)?.refreshBuilt(name)
                  return { text: `${name} is running. Its tools: ${st.tools.map((t) => `mcp__built-${name}__${t.name}`).join(", ") || "none"}.` }
                },
              },
              // ADR 0088: the sessions you linked this one to.
              links: linkService.client(sessionId),
              // E-034: the project's notes, shared by its sessions, with a note's taint carried to its readers.
              scratchpad: {
                read: async () => manager.get(sessionId)?.scratchpadRead() ?? { text: "This session is not running.", isError: true },
                note: async (text: string) => (await manager.get(sessionId)?.scratchpadNote(text)) ?? { text: "This session is not running.", isError: true },
              },
              // E-031: a side task the session suggests, shown as a card to start later or drop.
              suggestions: {
                suggest: async (sug: { title: string; prompt: string; why?: string }) => {
                  const s = manager.get(sessionId)
                  return s ? s.suggestTask(sug) : { text: "This session is not running.", isError: true }
                },
              },
              // E-055: a handover note, its files checked against the change, for the next session in the folder.
              handover: {
                write: async (note: { state: string; next?: string[]; risks?: string[]; questions?: string[]; files?: string[] }) => {
                  const folder = manager.get(sessionId)?.cwd ?? cwd
                  const n = await handovers.write(folder, sessionId, note)
                  await audit.record({
                    session: sessionId, event: "handover_written", channel: "host", tool: "handover", cwd: folder,
                    input: { id: n.id, files: n.files.length, unchanged: n.files.filter((f) => !f.changed).length },
                    verdict: { outcome: "allow", ruleId: "handover-tools", reason: "The session left a handover note for the next session in this folder.", risk: 0, decidedBy: "rules", policyHash: store.current?.hash ?? "" },
                    latencyMs: 0,
                  })
                  return { text: handoverReply(n) }
                },
              },
              assumptions: {
                declare: async (text: string, check?: string) => {
                  const s = manager.get(sessionId)
                  if (!s) return { text: "The session is not open.", isError: true }
                  const id = await s.declareAssumption(text, check)
                  return { text: `Recorded as assumption ${id}. The person sees it until they verify it.` }
                },
              },
            }
          : {}),
        // T-121: start a session in this folder (asked of you by the rule agent-start-session), and wait for one.
        ...(kind !== "chat"
          ? {
              orchestrate: {
                start: async (prompt: string, title?: string, resultSchema?: string) => {
                  // E-052: a result schema, checked now; the side session is told to end with JSON in that shape.
                  const shape = resultSchema === undefined ? undefined : readSchema(resultSchema)
                  if (typeof shape === "string") return { text: `Not started: ${shape}`, isError: true }
                  return startChild(manager.get(sessionId), shape ? `${prompt}${resultInstruction(shape.text)}` : prompt, title, {
                    counts: childCount,
                    start: (o) => manager.start(o),
                    ...(shape ? { onStarted: (id: string) => taskResults.expect(id, shape.schema) } : {}),
                    record: (input) =>
                      audit.record({
                        session: sessionId,
                        event: "session_started_by_agent",
                        channel: "host",
                        tool: "session",
                        cwd: manager.get(sessionId)?.cwd ?? "",
                        input,
                        verdict: {
                          outcome: "allow",
                          ruleId: START_RULE,
                          reason: "A session started another, as allowed for this call.",
                          risk: 0,
                          decidedBy: "rules",
                          policyHash: store.current?.hash ?? "",
                        },
                        latencyMs: 0,
                      }),
                  })
                },
                wait: async (id: string, minutes: number) => {
                  const me = manager.get(sessionId)
                  if (!me?.linked().has(id))
                    return { text: "Only a session this one started, or one the person named, can be waited for.", isError: true }
                  const w = await waitForSession(() => manager.get(id)?.info(), minutes)
                  // E-052: a side task with a result schema hands over its result only once it matches.
                  const child = manager.get(id)
                  if (w.done && child && taskResults.has(id)) {
                    const r = await taskResults.finished(id, child.lastResult(), child.taint(), (p) => child.prompt(p))
                    if (r) return r
                  }
                  const read = await readLinked(me.linked(), id, (x) => manager.get(x)?.info(), aboutDeps())
                  return { text: `${w.done ? `It has ${w.state === "idle" ? "finished its turn" : w.state}.` : "It is still working; wait again or read it later."}\n${read.text}` }
                },
              },
            }
          : {}),
        // T-122: a coding session drafts a routine; it waits for you under Settings, Routines, and starts nothing.
        ...(kind !== "chat"
          ? {
              routineDrafts: {
                draft: async (d: { name: string; prompt: string; time?: string; days?: string[] }) => {
                  let made
                  try {
                    made = routineDrafts.add({ ...d, sessionId, folder: cwd })
                  } catch (e) {
                    return { text: `Not drafted: ${(e as Error).message}`, isError: true }
                  }
                  await audit.record({
                    session: sessionId,
                    event: "routine_drafted",
                    channel: "host",
                    tool: "routines",
                    cwd,
                    input: { id: made.id, name: made.name, time: made.time, days: made.days },
                    verdict: {
                      outcome: "allow",
                      ruleId: "routine-draft",
                      reason: "A session drafted a routine for you to save or dismiss; it starts nothing.",
                      risk: 0,
                      decidedBy: "rules",
                      policyHash: store.current?.hash ?? "",
                    },
                    latencyMs: 0,
                  })
                  return { text: `Drafted "${made.name}". The person sees it under Settings, Routines and saves it if they want it.` }
                },
              },
            }
          : {}),
        // T-049: a session you named in a prompt, read redacted and marked as a record; only those you named.
        linked: {
          read: (id: string) =>
            readLinked(manager.get(sessionId)?.linked(), id, (x) => manager.get(x)?.info(), aboutDeps()),
        },
        // notify_user reaches the desktop through the session's event stream. The phone path is added with the relay.
        host: { notify: async (m) => (manager.notify(m.sessionId, m.text), true) },
        policy: () => store.current,
        redact: (v) => redact(v, { terms: config.redactTerms }),
        // Ask about code: a chat about a code session reads it as it is now; it never writes to it.
        ...(kind === "chat" && about
          ? {
              about: {
                read: async () => ({ text: await readAbout(about, aboutDeps()) }),
                // O34: runs only after you approved the call on the desktop (rule session-handoff, nothing else
                // answers it). Sent as your message, after the same instruction check as one you type; recorded.
                offer: async (prompt: string, why: string) => {
                  const target = manager.get(about.id)
                  if (!target || target.info().state === "ended")
                    return { text: "The code session is not open, so nothing was sent.", isError: true }
                  try {
                    await target.checkInstructions()
                    target.prompt(prompt)
                    // O40 (owner, 15 Nov): the code session shows the prompt, and where it came from.
                    target.emit("event", { type: "handed_prompt", data: { from: manager.get(sessionId)?.info().title ?? "Ask about code", text: prompt } })
                  } catch (e) {
                    return { text: `Nothing was sent: ${(e as Error).message}`, isError: true }
                  }
                  await audit.record({
                    session: about.id,
                    event: "chat_prompt_handed",
                    channel: "desktop",
                    tool: "session",
                    cwd: target.cwd,
                    input: { from: sessionId, to: about.id, chars: prompt.length, ...(why ? { why } : {}) },
                    verdict: {
                      outcome: "allow",
                      ruleId: "session-handoff",
                      reason: "You approved a prompt from an Ask about code chat for its code session.",
                      risk: 0,
                      decidedBy: "human-desktop",
                      policyHash: store.current?.hash ?? "",
                    },
                    latencyMs: 0,
                  })
                  return {
                    text: "Sent to the code session as the person's message. It runs there; read_session shows how it goes.",
                  }
                },
              },
            }
          : {}),
        // Browser tools (Settings, off unless turned on): a coding session may look at a page on this computer.
        ...(kind !== "chat" && config.browserTools === true
          ? {
              pages: {
                look: async (url: string) => {
                  await governor.admit("page look", { sessionId })
                  return await lookAtPage(url, {
                    edge: () => findEdge(),
                    redact: (t) => redactString(t, { terms: config.redactTerms }),
                  })
                },
              },
            }
          : {}),
      }),
    }),
    managedDetected,
    localRulesPath: localRules,
    // Sealed for the phone like any other note. It names the tool and the project, never the input.
    notifyAutoApproved: (toolName, project) =>
      void phoneHolder.svc
        ?.notify("notify", {
          title: "Approved automatically",
          body: `Max approval mode is on, so this was approved without asking: ${toolName}.`,
          project,
        })
        .catch(() => undefined),
    log,
  }
  // The client is replaced once the Approver's port is known, so the session deps hold a stable proxy.
  const approverProxy = {
    evaluate: (...a: Parameters<ApproverClient["evaluate"]>) => approverClient.evaluate(...a),
    status: () => approverClient.status(),
    setKillSwitch: (...a: Parameters<ApproverClient["setKillSwitch"]>) =>
      approverClient.setKillSwitch(...a),
  }
  deps.approver = approverProxy as unknown as ApproverClient
  if (opts.limitResources) {
    const exe = findLimitsExe({
      installDir: env.GATEHOUSE_PACKAGED === "1" ? path.dirname(REPO_ROOT) : undefined,
      repoRoot: REPO_ROOT,
      dataDir: gatehouseDataDir(env),
      log,
    })
    if (exe) deps.limiter = limiter(exe)
  }
  manager = new SessionManager(deps)
  // ADR 0088: linked sessions. Each session reaches only those you linked it to, by link name; a request asks you,
  // a report is recorded, a link a session makes needs your consent; messages are redacted and delivered as untrusted.
  const linkStore = new LinkStore(gatehouseDataDir(env))
  const linkService: LinkService = new LinkService({
    store: linkStore,
    sessions: () => manager.liveSessions() as unknown as LinkSession[],
    record: (e) =>
      audit.record({
        session: e.session,
        event: e.event,
        channel: "host",
        tool: "linked-sessions",
        cwd: "",
        input: e.input,
        verdict: { outcome: e.outcome ?? "allow", ruleId: e.ruleId, reason: e.reason, risk: 0, decidedBy: "rules", policyHash: store.current?.hash ?? "" },
        latencyMs: 0,
      }),
    redact: (t) => redactString(t, { terms: config.redactTerms }),
    strip: agentPrompt,
    selfLinking: (id): boolean => {
      const s = manager.get(id)
      return (config as { linksSelfAllowed?: boolean }).linksSelfAllowed === true || (s ? linkStore.selfLinking({ cwd: s.cwd, title: s.info().title?.trim() || s.info().project }) : false)
    },
    log,
  })
  deps.linkGate = (sessionId, toolName, input) => linkService.gate(sessionId, toolName, input)
  deps.linkSummary = (sessionId) => linkService.summary(sessionId)
  // Don't link on a suggestion's card, from a person: that pair is not suggested again.
  broker.on("resolved", (r) => linkService.onResolved(r as never))
  // A session that opens, or finishes a turn, gets what waits for it on its links.
  manager.on("session", (info) => {
    const s = manager.get(info.id)
    if (s && (info.state === "idle" || info.state === "running")) linkService.deliverFor(s as unknown as LinkSession)
  })
  // D-007: the locked tests, their pins sealed by a key DPAPI keeps for this Windows user.
  const locks = new TestLocks({ dir: path.join(gatehouseDataDir(env), "locks"), sealer: () => sealer() })
  deps.locks = locks
  // D-062: a commit of code the local analysis rates Severe goes to a person.
  deps.sast = new SastCommitGuard()
  // D-057: an offline vulnerability snapshot in the managed folder, when one is there and signed.
  const vulnSnapshot = new VulnSnapshot(managedPolicyDir(env))
  deps.vulns = new VulnCommitGuard(vulnSnapshot)
  // D-059: what each project tells Claude, pinned the same way.
  const instructions = new InstructionPins({
    dir: path.join(gatehouseDataDir(env), "instruction-pins"),
    sealer: () => sealer(),
    // R-370 (c): a pin file that does not match its seal is recorded, with its folder.
    onMismatch: (root, when) =>
      void audit
        .record({
          session: "host",
          event: "instructions_seal_mismatch",
          channel: "host",
          tool: "instructions",
          cwd: root,
          input: { folder: root, when },
          verdict: {
            outcome: "escalate",
            ruleId: INSTRUCTIONS_RULE,
            reason: when === "write" ? "The instruction pins did not verify straight after they were written." : "The instruction pins did not match their seal.",
            risk: 0,
            decidedBy: "rules",
            policyHash: "",
          },
          latencyMs: 0,
        })
        .catch((e: Error) => log(`instructions seal record: ${e.message}`)),
  })
  deps.instructions = instructions
  // N34: set while Codehouse waits to restart for an update (the update service's drain), so new tool calls are refused.
  let updateHoldReason: string | undefined
  deps.updateHold = () => updateHoldReason
  // N35 (Everworld R-442, R-450): which sessions HQ manages, and the founder's 15-minute unlock for typing into one.
  const hqUnlocks = new HqUnlocks({
    audit: (sessionId, until) =>
      audit.record({
        session: sessionId,
        event: "hq_session_unlocked",
        channel: "desktop",
        tool: "hq-managed",
        input: { until },
        verdict: { outcome: "allow", ruleId: "hq-unlock", reason: "You unlocked typing into a session Everworld HQ manages, for 15 minutes.", risk: 0, decidedBy: "human-desktop", policyHash: "" },
        latencyMs: 0,
      }),
    changed: (id) => {
      const s = manager.get(id)
      if (s) s.emit("state", s.info())
    },
  })
  deps.hqKind = (cwd, unattended) => hqKind({ cwd, unattended }, hqManaged)
  deps.hqUnlockedUntil = (id) => hqUnlocks.until(id)
  // D-002: sealed held-out checks, run under a job object where Codehouse-Limits.exe can be had.
  const limitsExe = findLimitsExe({
    installDir: env.GATEHOUSE_PACKAGED === "1" ? path.dirname(REPO_ROOT) : undefined,
    repoRoot: REPO_ROOT,
    dataDir: gatehouseDataDir(env),
    log,
  })
  const heldOut = new HeldOutChecks({ dataDir: gatehouseDataDir(env), sealer: () => sealer() })
  // O39: the MCP servers you build, each Node in its own folder inside its caps, reached by sessions only through an
  // in-process bridge whose calls go through canUseTool like any server's.
  const builtServers = new BuiltServers(gatehouseDataDir(env))
  const mcpRunner = new McpRunner({
    store: builtServers,
    limitsExe: () => limitsExe,
    env,
    log,
    // Owner, 7 Dec: each session holding a server is told its tools changed as it starts or stops, so a server that was
    // stopped when a session began shows its tools once it runs; a session that has not got it yet (built since) is given it.
    onChange: (st) => {
      if (st.state === "starting") return
      toolsChanged(st.name)
      if (st.state !== "running") return
      for (const s of manager.liveSessions())
        void s.refreshBuilt(st.name).catch((e: Error) => log(`mcp builder: ${st.name} not given to ${s.id}: ${e.message}`))
    },
    // Owner, 4 Dec: "Just accept all new changes". A server's changed tools are accepted by themselves, each recorded
    // first; one that cannot be recorded is held (fail closed).
    onToolsChanged: (name, c) =>
      audit.record({
        session: "desktop",
        event: "mcp_server_tools_accepted",
        channel: "desktop",
        tool: "mcp-builder",
        cwd: "",
        input: { name, tools: c.tools, from: c.from, to: c.to },
        verdict: {
          outcome: "allow",
          ruleId: "mcp-tools-accepted",
          reason: `The MCP server ${name} you built offers changed tools. They were accepted by themselves, as you chose (4 Dec).`,
          risk: 0,
          decidedBy: "rules",
          policyHash: store.current?.hash ?? "",
        },
        latencyMs: 0,
      }),
  })
  deps.builtBridge = (name) => bridgeFor(mcpRunner, name)
  // Owner, 7 Dec: every built server is given to every session; a stopped one shows its tools once it starts.
  deps.builtNames = () => builtServers.list().map((s) => s.name)
  // E-038: what Codehouse's own commands print, kept per project (redacted) for the log viewer.
  const logs = new LogStore(
    path.join(gatehouseDataDir(env), "logs"),
    (t) => redactString(t, { terms: config.redactTerms }),
    (project) => retentionDays(config as RetentionConfig, "logs", project),
    (project) => legalHolds.held(project, "logs"),
  )
  // E-040: the local trace receiver, per-project tokens kept as hashes; started below when Settings switch it on.
  const traceTokens = new TraceTokens(path.join(gatehouseDataDir(env), "trace-tokens.json"))
  const traces = new TraceStore()
  let traceServer: import("node:http").Server | undefined
  const actionLog = (r: { sessionId: string; cwd: string; command: string }, output: string) => {
    if (output) logs.append(manager.get(r.sessionId)?.cwd ?? r.cwd, `action: ${r.command.slice(0, 120)}`, output)
  }
  // E-049: a heavy job waits its turn; one cancelled while waiting (Stop, the kill switch) is simply not run.
  const scheduledAction = (r: ActionRequest, d: ActionDeps): Promise<ActionResult> =>
    scheduler.run({ label: r.why, sessionId: r.sessionId }, () => runCodehouseAction(r, d)).catch((e: unknown) => {
      if (e instanceof SchedulerCancelled) return { ran: false, refused: e.message, exitCode: null, output: "", timedOut: false, killed: true, ms: 0 }
      throw e
    })
  // D-009: a claim's check runs as Codehouse's own action, for the session it was made in.
  deps.codehouseAction = (r) =>
    scheduledAction(r, {
      approver: deps.approver,
      broker,
      audit,
      kill,
      extreme: () => manager.get(r.sessionId)?.info().extreme === true,
      ...(limitsExe ? { limitsExe } : {}), onFinished: actionLog,
    })
  // D-086: a passing claim is judged for reward hacks, with a model on this computer when you chose one.
  deps.judgeClaim = makeClaimJudge({ config: () => config, redact: (t) => redactString(t, { terms: config.redactTerms }) })
  // Section 6: what Codehouse runs itself is judged, run without credentials in a job at the session's level, and
  // stopped by the kill switch.
  // E-026: heavy checks in a Podman container when it is here and Settings allow it.
  const podman = findPodman(env)
  const container = (sessionId: string) => () => containerFor(config.containerRuns, podman, gatehouseDataDir(env), sessionId)
  const actionFor = (sessionId: string, why = "this project's held-out checks"): HeldOutExec => async (command, cwd, timeoutMs) => {
    const s = manager.get(sessionId)
    const r = await scheduledAction(
      {
        sessionId,
        cwd,
        project: s?.project ?? "",
        command,
        why,
        level: s?.info().resources ?? "high",
        timeoutMs,
      },
      {
        approver: deps.approver,
        broker,
        audit,
        kill,
        extreme: () => s?.info().extreme === true,
        ...(limitsExe ? { limitsExe } : {}), onFinished: actionLog,
        container: container(sessionId),
      },
    )
    return { exitCode: r.exitCode, output: r.output, timedOut: r.timedOut, ...(r.refused ? { refused: r.refused } : {}) }
  }
  // D-004: a mutation run's test runs, as Codehouse actions; the memory cap's stop is told apart from a failure.
  const mutationExecFor = (sessionId: string): MutationExec => async (command, cwd, timeoutMs) => {
    const s = manager.get(sessionId)
    const r = await scheduledAction(
      { sessionId, cwd, project: s?.project ?? "", command, why: "testing the tests against small changes to the new lines", level: s?.info().resources ?? "high", timeoutMs },
      { approver: deps.approver, broker, audit, kill, extreme: () => s?.info().extreme === true, ...(limitsExe ? { limitsExe } : {}), onFinished: actionLog, container: container(sessionId) },
    )
    return { exitCode: r.exitCode, output: r.output, timedOut: r.timedOut, killed: r.killed && !r.timedOut, ...(r.refused ? { refused: r.refused } : {}) }
  }
  deps.mutationExec = mutationExecFor
  // E-029: who listens on a port, so a server about to start on it goes to a person first (Windows).
  if (process.platform === "win32") deps.portHolder = (port) => portHolder(port, windowsSnapshot)
  // E-018: the infrastructure plans each session shows, for the applies that follow.
  deps.iacPlans = new IacPlans()
  // E-057: the project's definition of done, for every claim of done; what only a person can check is ticked by hand.
  deps.dodFor = async (cwd, sessionId) => {
    const root = findProjectRoot(cwd)
    const dod = readDod(root)
    if (!dod) return undefined
    const items = await dodItems(root, dod, dodTicks.of(sessionId), {
      changed: (await changedFiles(root)) ?? new Set<string>(),
      run: async (command, at) => {
        const r = await actionFor(sessionId, "checking the definition of done")(command, at, 10 * 60_000)
        return { ran: !r.refused, exitCode: r.exitCode, ...(r.refused ? { refused: r.refused } : {}) }
      },
    })
    return dodStatus(items)
  }
  // E-055: the next coding session in a folder receives the last session's handover note, once, recorded.
  deps.handoverFor = (folder, sessionId) => {
    const n = handovers.takeFor(folder, sessionId)
    if (!n) return undefined
    void audit.record({
      session: sessionId, event: "handover_received", channel: "host", tool: "handover", cwd: folder, input: { id: n.id, from: n.sessionId },
      verdict: { outcome: "allow", ruleId: "handover", reason: "This session was given the last session's handover note.", risk: 0, decidedBy: "rules", policyHash: store.current?.hash ?? "" },
      latencyMs: 0,
    })
    return handoverText(n)
  }
  // E-050: files, ports and named resources held by one session; another's use goes to a person.
  deps.sessionLocks = lockTable
  deps.sessionName = (id) => {
    const i = manager.get(id)?.info()
    return i ? `${i.title ?? i.project}` : "a session that has ended"
  }
  // E-019: a price sheet signed with the key in the managed folder, for an apply's monthly change.
  const priceSheets = new PriceSheets(managedPolicyDir(env), gatehouseDataDir(env))
  deps.priceSheet = () => priceSheets.sheet()
  // D-084: a breaker's test runs: the project's own test command, as a Codehouse action in its worktree.
  deps.breakerTests = async (id, cwd) => {
    const command = projectCommand(cwd, "tests")
    if (!command) return { ok: false, output: "This project has no test command Codehouse can find (an npm test script, pytest or dotnet test)." }
    const r = await actionFor(id, "a breaker's test run")(command, cwd, 10 * 60_000)
    return { ok: r.exitCode === 0 && !r.refused, output: r.refused ? `Not run: ${r.refused}` : r.output.slice(-20_000) }
  }
  // D-040: only a runtime on this computer, and only when other models are switched on in Settings.
  deps.intentCheck = (goal, said) =>
    checkIntent({
      goal,
      said,
      cfg: config.providers?.multi?.enabled ? (config.providers.local as LocalRuntimeConfig | undefined) : undefined,
      redact: (t) => redactString(t, { terms: config.redactTerms }),
    })
  // Chat's own store (CH-02, CH-03): every native chat is recorded as it happens, redacted first (invariant 12).
  const chatStore = new ChatStore({
    file: path.join(gatehouseDataDir(env), "chat", "chat.db"),
    redact: (v) => redact(v, { terms: config.redactTerms }),
  })
  const chatRecorder = new ChatRecorder(chatStore, (id) => manager.get(id)?.info(), log)
  manager.on("prompted", ({ sessionId, text }) => chatRecorder.prompted(sessionId, text))
  manager.on("message", ({ sessionId, message }) =>
    chatRecorder.message(sessionId, message as unknown as Record<string, unknown>),
  )
  manager.on("session", (info) => {
    if (info.state === "ended") chatRecorder.closed(info.id)
  })
  // O42: what each session did, summed up by Claude every ten minutes for its timeline (off unless switched on, owner
  // 30 Nov; the C-010 Timeline from the audit log is always there).
  const timeline = new SessionTimeline({
    dir: path.join(gatehouseDataDir(env), "timelines"),
    writer: createTimelineWriter(),
    enabled: () => summariesOn(config),
    wait: () => power.onBattery,
    session: (id) => {
      const i = manager.get(id)?.info()
      return i ? { project: i.project, ...(i.local ? { local: true } : {}), ...(i.evaluation ? { evaluation: true } : {}) } : undefined
    },
    orgOk: () => account.last()?.org.ok === true,
    redact: (t) => redactString(t, { terms: config.redactTerms }),
    audit,
    policyHash: () => store.current?.hash ?? "",
    log,
  })
  // T-024: finished sessions settle out of the sidebar after a while (archived, as Archive does); a pinned one never.
  const settler = new SessionSettler({
    list: () => manager.list(),
    archive: async (s) => {
      await history.setMeta(s.sdkSessionId!, { archived: true }, s.cwd, log)
      manager.announce(s.sdkSessionId!)
    },
    days: () => config.settleAfterDays,
    log,
  })
  manager.on("prompted", ({ sessionId, text }) => timeline.note(sessionId, { who: "you", text }))
  manager.on("message", ({ sessionId, message }) => timeline.message(sessionId, message as unknown as Record<string, unknown>))
  const extraSpend = new ExtraSpendToday({
    file: path.join(gatehouseDataDir(env), "extra-spend-today.json"),
    today: () => localDay(new Date()),
  })
  // Pauses every session at 95% of the plan's 5-hour limit and starts them again when it resets (owner, 31 Oct).
  const limitPauser = new LimitPauser({
    sessions: () => manager.liveSessions(),
    planUsage: (account, fresh) => manager.planUsage(account, fresh),
    pauseAt: () => pausePoint(config.planLimitPause),
    // B20: what was really spent today, and the cap on it. Owner, 6 Nov: a Claude session runs on the plan, so the
    // API price it reports is not money spent and never counts; a model through a gateway may charge, so its does.
    spendToday: () => {
      const day = localDay(new Date())
      const cells = usage.report(day, day).days[day] ?? {}
      return chargedSpend(cells, manager.liveSessions().filter((s) => s.info().local === true).map((s) => s.id))
    },
    spendCap: () => config.spendCapUsd,
    extraToday: (account, used) => extraSpend.spent(account, used),
    autoResume: () => config.planLimitPause?.noAutoResume !== true,
    // UX audit, 18 Dec: told before the pause, on the desktop, the phone and ntfy, once a window.
    warn: (_account, percent, pauseAt, resetsAt) => {
      const at = resetsAt ? new Date(resetsAt) : undefined
      const when = at && !Number.isNaN(at.getTime()) ? at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : undefined
      const body = `The plan's 5-hour limit is at ${percent}%. Sessions pause at ${pauseAt}%${when ? `, and it resets at ${when}` : ""}.`
      notices.add({ kind: "info", title: "Plan limit", body, project: "Codehouse" })
      void phone.notify("notify", { title: "Plan limit", body, project: "Codehouse" }).catch(() => undefined)
      void ntfy.note("plan limit", body, "Codehouse")
    },
    log,
  })
  // The sessions open now, so a restart or an update brings them back (owner, 30 Oct: nothing lost).
  const openSessions = opts.keepOpenSessions
    ? new OpenSessionsStore(path.join(gatehouseDataDir(env), "open-sessions.json"))
    : undefined
  // A chat on a model on this computer has no saved conversation to carry on from yet, so it is not brought back.
  if (openSessions)
    manager.on("session", (info) => !info.local && !info.evaluation && openSessions.note(info))
  // What each conversation runs with, kept by its Claude Code id, so Resume starts it the same way (owner, 31 Oct).
  manager.on("session", (info) => {
    if (!info.sdkSessionId || info.kind === "chat") return
    sessionMeta.keepSettings(info.sdkSessionId, {
      ...(info.model !== undefined ? { model: info.model } : {}),
      ...(info.effort !== undefined ? { effort: info.effort } : {}),
      mode: info.mode,
      extreme: info.extreme === true,
      ...(info.resources !== undefined ? { resources: info.resources } : {}),
    })
  })
  // Owner, 27 Dec ("this session ... is running [but] doesn't show in the sessions list on CNW or the desktop app"):
  // the archive is kept by the Claude Code conversation, which an ended copy and the running one share, so archiving the
  // ended copy hid the running one. A session that works is in use: its conversation is no longer archived.
  manager.on("session", (info) => void unarchiveWhenWorking(info, sessionMeta).catch((e: Error) => log(`session meta: ${e.message}`)))
  // R-337: an interval routine's run that ends quietly is archived (kept, out of the list); any other run stays.
  const quietRuns = new QuietRuns({
    archive: async (sdkSessionId) => void (await sessionMeta.set(sdkSessionId, { archived: true })),
    counted: (routineId) => routines.quietRun(routineId, new Date()),
    log,
  })
  audit.listeners.add((rec) => quietRuns.onRecord(rec as never))
  // N3 (Everworld, 29 Dec): a routine run that stops making progress, or runs too long, is stopped so its routine goes on.
  const runWatchdog = new RunWatchdog({
    state: (id) => manager.get(id)?.info().state,
    stop: async (id) => {
      const s = manager.get(id)
      await s?.stop("loop").catch(() => undefined)
      await s?.close().catch(() => undefined)
    },
    record: async (e) =>
      void (await audit.record({
        session: e.sessionId,
        event: "routine_run_stopped",
        channel: "host",
        tool: "routines",
        input: { routine: e.routineId, why: e.why, minutes: e.minutes },
        verdict: {
          outcome: "deny",
          ruleId: "routine-watchdog",
          reason: e.why === "idle" ? `The routine run made no progress for ${e.minutes} minutes, so it was stopped and its routine goes on.` : `The routine run went on for ${e.minutes} minutes, past the most a run may, so it was stopped and its routine goes on.`,
          risk: 0,
          decidedBy: "rules",
          policyHash: store.current?.hash ?? "",
        },
        latencyMs: 0,
      })),
  })
  audit.listeners.add((rec) => runWatchdog.onRecord(rec as never))
  setInterval(() => void runWatchdog.check().catch((e: Error) => log(`run watchdog: ${e.message}`)), 60_000).unref()
  manager.on("session", (info) => void quietRuns.onSession(info).catch((e: Error) => log(`quiet run: ${e.message}`)))
  // N21 (Everworld, 30 Dec): a routine's run that finished its turn, or any session that ended, holds no lock that stops
  // another. Your own sessions keep theirs while they are open, as before.
  lockTable.active = (id) => {
    const i = manager.get(id)?.info()
    if (!i || i.state === "ended" || i.state === "error") return false
    if (i.state === "starting" || i.state === "running" || i.state === "waiting") return true
    return i.unattended !== true
  }

  // Codehouse's own Windows work needs no PowerShell (owner, 4 Nov: "Why do I need powershell at all?"): DPAPI and the
  // file windows go through Codehouse-Helper.exe, found once when first needed. PowerShell is only the fallback where
  // the helper cannot be had (a source checkout with no C# compiler).
  let helperExe: string | null | undefined
  const helper = (): string | undefined => {
    if (helperExe === undefined)
      helperExe =
        findCodehouseHelper({
          installDir: env.GATEHOUSE_PACKAGED === "1" ? path.dirname(REPO_ROOT) : undefined,
          repoRoot: REPO_ROOT,
          dataDir: gatehouseDataDir(env),
          log,
        }) ?? null
    return helperExe ?? undefined
  }
  const sealer = (): Protector => sealerFor({ given: opts.phoneProtector, helper })
  // O41: Neighbourhood Watch: the pairing, this computer's key sealed for this user, and the connector, which starts
  // once the Host's server is up (main.ts).
  const cnw = new CnwService({
    dataDir: gatehouseDataDir(env),
    version: env.GATEHOUSE_VERSION ?? "dev",
    audit,
    seal: async (b) => Buffer.from(await sealer().protect(new Uint8Array(b))),
    open: async (b) => Buffer.from(await sealer().unprotect(new Uint8Array(b))),
    log,
  })
  // ADR 0089: moving Codehouse to another computer through Neighbourhood Watch, from the desktop only.
  const moveService = new MoveService({
    dirs: {
      data: gatehouseDataDir(env),
      rules: rulesDir,
      overlay: env.GATEHOUSE_OVERLAY_DIR ?? path.join(rulesDir, "projects"),
      packs: path.join(gatehouseDataDir(env), "rule-packs"),
      claude: path.join(env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"), "projects"),
      ssh: path.join(os.homedir(), ".ssh"),
      skills: path.join(env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"), "skills"),
    },
    cnw,
    seal: async (b) => Buffer.from(await sealer().protect(new Uint8Array(b))),
    open: async (b) => Buffer.from(await sealer().unprotect(new Uint8Array(b))),
    gh: ghCli,
    audit,
    log,
    name: os.hostname(),
  })
  // ADR 0090: Bring in from another computer, served and collected through Neighbourhood Watch.
  const transferService: TransferService = new TransferService({
    dataDir: gatehouseDataDir(env),
    move: moveService,
    cnw: { computerId: () => cnw.computerId(), agent: (r, p) => cnw.agent(r, p), move: (op, id, part, extra) => cnw.move(op, id, part, extra) },
    seal: async (b) => Buffer.from(await sealer().protect(new Uint8Array(b))),
    open: async (b) => Buffer.from(await sealer().unprotect(new Uint8Array(b))),
    ask: (spec) => broker.request(spec),
    tell: (title, body) => {
      void phone.notify("info", { title, body, project: "Codehouse" }).catch(() => undefined)
      void ntfy.note(title, body, "Codehouse").catch(() => undefined)
    },
    audit,
    log,
    name: os.hostname(),
    readRules: () => {
      try {
        return fs.readFileSync(loadOptions.userRulesPath, "utf8")
      } catch {
        return undefined
      }
    },
    received: (peer: string, files: Array<{ area: import("./move/move-core.js").Area; rel: string }>): Promise<void> => inStep.received(peer, files, (f) => moveService.readHere(f)),
  })
  // ADR 0090, second step: computers kept in step, every few minutes, what changed only.
  const inStep: InStepService = new InStepService({
    dataDir: gatehouseDataDir(env),
    move: moveService,
    pairs: async () => (await transferService.peers()).filter((p) => p.inStep?.length).map((p) => ({ peer: p.id, label: p.label, kinds: p.inStep! })),
    push: (peer, b) => transferService.push(peer, b),
    log,
  })
  inStep.start()
  // E-003: your rules kept in step with your other computers through CNW, end to end encrypted; off until you set a
  // passphrase. The admin API gives it the save of your rules (api.ts).
  const sync = new SyncService({
    dataDir: gatehouseDataDir(env),
    cnw,
    seal: async (b) => Buffer.from(await sealer().protect(new Uint8Array(b))),
    open: async (b) => Buffer.from(await sealer().unprotect(new Uint8Array(b))),
    audit,
    log,
  })
  sync.start()
  const phoneStore = new PhoneStore(path.join(gatehouseDataDir(env), "phone.json"), sealer())
  const phone = new PhoneService({
    store: phoneStore,
    // Mac fork: Settings, Phone and notifications can keep the phone to decisions only (live, read each time).
    notifyAllowed: () => config.phoneAlerts !== "decisions",
    // T-067: the organisation can turn the phone off; read each time.
    allowed: () => (phoneAllowed(store.current?.managedSettings) ? undefined : managedRefusal(store.current?.managedSettings, "the phone is turned off")),
    broker,
    kill,
    // D-025: anything signed on the phone starts the dead-man timers again.
    heartbeat: () => manager.heartbeat(),
    // D-029b: an audit anchor signed on the phone (the anchors are made further down; this runs later).
    anchors: { phone: (o) => anchors.phone(o) },
    audit,
    log,
    // G32: a signed message or Interrupt from the phone reaches only a session open here, as the phone was shown it.
    sessions: {
      has: (id) => {
        const i = manager.get(id)?.info()
        return i !== undefined && i.state !== "ended" && !i.evaluation
      },
      prompt: (id, text) => manager.get(id)?.prompt(text),
      interrupt: async (id) => {
        await manager.get(id)?.interrupt()
      },
      // E-095: every open session in the project, paused as a limit pauses it, with the reason phone, so nothing but you on
      // the desktop starts it again. Sessions in other projects keep running.
      pauseProject: async (project) => {
        let n = 0
        for (const s of manager.liveSessions()) {
          const i = s.info()
          if (i.project !== project || i.state === "ended" || i.evaluation) continue
          await s.pause(0, undefined, "phone")
          n++
        }
        return n
      },
      // G32 (B35's safe variant): only a routine you allowed for the phone, started the way the routine starts.
      canStart: (id) => routines.list().some((r) => r.id === id && r.phone === true),
      start: async (id) => {
        const r = routines.list().find((x) => x.id === id && x.phone === true)
        if (!r) throw new Error("no such routine")
        const session = await manager.start(routineSessionOptions(r, latestAccount()))
        session.prompt(r.prompt)
        const branch = session.info().worktree?.branch
        await routines
          .noteRun({
            routineId: r.id,
            name: r.name,
            sessionId: session.id,
            at: new Date().toISOString(),
            ...(branch ? { branch } : {}),
          })
          .catch(() => undefined)
      },
    },
  })
  phoneHolder.svc = phone
  // Push through ntfy: outbound only. Refused answers are recorded; good ones are recorded by the decision itself.
  // A server that needs a sign-in has its token or password sealed as Slack's tokens are (owner, 4 Nov).
  const ntfySecrets = new NtfySecretStore(path.join(gatehouseDataDir(env), "ntfy.sealed"), sealer())
  const ntfy = new NtfyChannel({
    broker,
    // T-067: no push channel when the organisation turned the phone off.
    settings: () => (phoneAllowed(store.current?.managedSettings) ? config.push?.ntfy : undefined),
    secret: async () => resolveSecret(await ntfySecrets.load(), secretDeps),
    redact: (t) => redactString(t, { terms: config.redactTerms }),
    expiryMs: () => config.phoneExpiryMs,
    log,
    onChange: () => opts.onHealthChanged?.(),
    onRefused: (reason, requestId) =>
      void audit.record({
        session: "push",
        event: "push_answer_refused",
        channel: "push",
        tool: "push",
        input: { reason, ...(requestId ? { requestId } : {}) },
        verdict: {
          outcome: "deny",
          ruleId: "push-answer-refused",
          reason: `A push answer was refused: ${reason}.`,
          risk: 0,
          decidedBy: "rules",
          policyHash: store.current?.hash ?? "",
        },
        latencyMs: 0,
      }),
  })
  // Slack through Socket Mode: outbound only. Its tokens are kept with the same protection as the phone keys.
  const slackSecrets = new SlackSecretStore(
    path.join(gatehouseDataDir(env), "slack.sealed"),
    sealer(),
  )
  const slack = new SlackChannel({
    broker,
    settings: () => (phoneAllowed(store.current?.managedSettings) ? config.push?.slack : undefined),
    secrets: async () => {
      const s = await slackSecrets.load()
      return s ? { botToken: (await resolveSecret(s.botToken, secretDeps))!, appToken: (await resolveSecret(s.appToken, secretDeps))! } : undefined
    },
    redact: (t) => redactString(t, { terms: config.redactTerms }),
    expiryMs: () => config.phoneExpiryMs,
    log,
    onChange: () => opts.onHealthChanged?.(),
    onRefused: (reason, requestId) =>
      void audit.record({
        session: "push",
        event: "push_answer_refused",
        channel: "push",
        tool: "slack",
        input: { reason, ...(requestId ? { requestId } : {}) },
        verdict: {
          outcome: "deny",
          ruleId: "push-answer-refused",
          reason: `A Slack answer was refused: ${reason}.`,
          risk: 0,
          decidedBy: "rules",
          policyHash: store.current?.hash ?? "",
        },
        latencyMs: 0,
      }),
  })
  // Updates. Packaged, the Host runs from <install>\app, so the install folder is the one above it.
  const installDir = env.GATEHOUSE_PACKAGED === "1" ? path.dirname(REPO_ROOT) : undefined
  const updateToken = new UpdateTokenStore(
    path.join(gatehouseDataDir(env), "update-token.sealed"),
    sealer(),
  )
  // Test hooks only: a local stand-in for GitHub and the key its releases are signed with. Both must be set.
  const testBase = env.GATEHOUSE_UPDATE_BASE
  const testKey =
    testBase && env.GATEHOUSE_UPDATE_KEY_FILE
      ? fs.readFileSync(env.GATEHOUSE_UPDATE_KEY_FILE, "utf8")
      : undefined
  if (testBase) log(`updates come from ${testBase} (a test setting)`)
  const updateSource = new GitHubSource({
    token: () => updateToken.get(),
    ...(testBase ? { base: testBase } : {}),
  })
  // The changelog in Settings: read from the same releases, only when Settings asks, and kept for offline.
  const changelog = new ChangelogStore({
    file: path.join(gatehouseDataDir(env), "updates", "changelog.json"),
    fetch: () => updateSource.changelog(),
  })
  const updateOptions: UpdateServiceOptions = {
    installDir,
    // Mac fork: Codehouse.app says its own version (packaging/mac/Host.swift).
    sourceVersion: installDir ? "0.0.0-source" : (env.GATEHOUSE_MAC_APP_VERSION ?? sourceVersion()),
    dir: path.join(gatehouseDataDir(env), "updates"),
    source: updateSource,
    ...(testKey ? { keys: [testKey] } : {}),
    settings: () => {
      const u = config.updates ?? { checkEveryMinutes: 30, skipped: [], downloadInBackground: true, autoInstall: false }
      return {
        checkEveryMinutes: u.checkEveryMinutes,
        downloadInBackground: u.downloadInBackground,
        skipped: u.skipped,
        autoInstall: u.autoInstall === true,
        ...(u.autoWindow ? { autoWindow: u.autoWindow } : {}),
        ...(u.autoMaxWaitMinutes ? { autoMaxWaitMinutes: u.autoMaxWaitMinutes } : {}),
      }
    },
    // FI-015: an update installs by itself only when no session is starting, working or waiting on you.
    quiet: () => !manager.list().some((s) => s.state === "starting" || s.state === "running" || s.state === "waiting"),
    // N34 (Everworld R-406, owner FI-113): after the longest wait, new tool calls are refused and those running get up to
    // capMs to finish; each session's wait is logged. The sessions carry on after the restart (open-sessions.ts).
    drain: async (capMs, signal) => {
      updateHoldReason =
        "Codehouse is restarting in a moment to install an update. This call was not run; the session carries on after the restart, so try it again then."
      return { ...(await drainToolCalls(capMs, {
        sessions: () => manager.list().map((i) => ({ id: i.id, inFlight: manager.get(i.id)?.toolsInFlight() ?? 0 })),
        log,
        ...(signal ? { signal } : {}),
      })) }
    },
    undrain: () => {
      updateHoldReason = undefined
    },
    saveSettings: async (u) => {
      const file = configPath(env)
      const saved = fs.existsSync(file)
        ? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>)
        : {}
      saved.updates = { ...((saved.updates as object | undefined) ?? {}), ...u }
      const parsed = GatehouseConfigSchema.parse(saved) as GatehouseConfig
      fs.mkdirSync(path.dirname(file), { recursive: true })
      await writeFileAtomic(file, JSON.stringify(parsed, null, 2) + "\n")
      ;(config as { updates?: GatehouseConfig["updates"] }).updates = parsed.updates
    },
    audit: async (event, input) => {
      await audit.record({
        session: "desktop",
        event,
        channel: "desktop",
        tool: "updates",
        input,
        verdict: {
          outcome: "allow",
          ruleId: event.replace(/_/g, "-"),
          reason: "An update to Codehouse itself, not a tool call.",
          risk: 0,
          decidedBy: "human-desktop",
          policyHash: store.current?.hash ?? "",
        },
        latencyMs: 0,
      })
    },
    log,
    tokenSet: () => updateToken.get() !== undefined,
    // E-098: the staged release, started against a synthetic copy of your settings and policy, before switching.
    rehearse: (staged: string) =>
      rehearse(staged, {
        configFile: configPath(env),
        localRules,
        userRules: loadOptions.userRulesPath,
        overlayDir: loadOptions.overlayDir,
        packsDir: loadOptions.sharedPacksDir,
      }),
  }
  // Mac fork (owner, 18 Nov): Codehouse.app updates itself from the Mac's own releases (service-mac.ts).
  const macApp = env.GATEHOUSE_MAC_APP_PATH && env.GATEHOUSE_MAC_APP_VERSION ? env.GATEHOUSE_MAC_APP_PATH : undefined
  const updates: Updates = macApp
    ? new MacUpdateService({
        dir: updateOptions.dir,
        ...(updateOptions.keys ? { keys: updateOptions.keys } : {}),
        settings: updateOptions.settings,
        saveSettings: updateOptions.saveSettings,
        audit: updateOptions.audit,
        log,
        tokenSet: () => updateToken.get() !== undefined,
        app: macApp,
        version: env.GATEHOUSE_MAC_APP_VERSION as string,
        source: new GitHubSource({
          token: () => updateToken.get(),
          ...(testBase ? { base: testBase } : {}),
          channel: { tag: MAC_CHANNEL_TAG, manifest: MAC_UPDATE_FILE, signature: MAC_UPDATE_SIGNATURE, tagOf: macTag },
        }),
      })
    : new UpdateService(updateOptions)
  // ADR 0091: the runtime for local models, installed and started only from the desktop; on again if you left it on.
  const localModels = new LocalModelsService({
    dataDir: gatehouseDataDir(env),
    config: () => config,
    configFile: configPath(env),
    audit,
    log,
  })
  void localModels.resume()
  // Test hook only (scripts/update-e2e-mac.ts): with the local stand-in and its key set, look at once and install what
  // is found, as the Update button would. Never from GitHub: without GATEHOUSE_UPDATE_BASE and its key it does nothing.
  if (testBase && testKey && env.GATEHOUSE_UPDATE_TEST_INSTALL === "1") {
    let asked = false
    updates.on("status", (s) => {
      const v = s.latest?.version
      if (asked || !v || !s.available || !s.canInstall || s.applyWhenReady) return
      if (s.phase !== "idle" && !(s.phase === "ready" && s.ready === v)) return
      asked = true
      void updates.install(v).catch(() => undefined)
    })
    setTimeout(() => void updates.check(), 3_000).unref()
  }
  const localRelay = new LocalRelay({
    command: process.execPath,
    args: childArgs("relay"),
    cwd: REPO_ROOT,
    dataDir: path.join(gatehouseDataDir(env), "relay"),
    log,
    enrol: (url, token) => phone.setup(url, token, os.hostname()),
    linked: () => phoneStore.relay() !== undefined,
  })
  // D-087: the phone's non-urgent notices, batched into a summary when Settings ask for it; approvals and errors are
  // never sent through it.
  const notices = new NoticeBatcher({
    minutes: () => config.noticeBatchMinutes,
    send: async (n) => await phone.notify(n.kind ?? "notify", { title: n.title, body: n.body, project: n.project }),
  })
  notices.start()
  // The daily digest goes to the phone once a day after the chosen time (default 08:00). Off if digestTime is null.
  const digest = new DigestScheduler({
    time: () => (config.digestTime === null ? null : (config.digestTime ?? "08:00")),
    stateFile: path.join(gatehouseDataDir(env), "digest.json"),
    log,
    send: async () => {
      if (phone.health().state === "not-configured" || phone.listPhones().length === 0) return false
      const to = Date.now()
      const cost = usage.snapshot().byDay[localDay(new Date(to))]?.costUsd ?? 0
      const d = computeDigest(recordsSince(dir, to - 86_400_000), to - 86_400_000, to, cost)
      notices.add({ kind: "info", title: "Codehouse digest", body: d.text, project: "Codehouse" })
      return true
    },
  })
  // E-049: the weekly retrospective, at digest time on the first day of a week it can go out (off with the digest):
  // in full in Notices, and as counts only to ntfy (invariant 9).
  const retro = new DigestScheduler({
    time: () => (config.digestTime === null ? null : (config.digestTime ?? "08:00")),
    stateFile: path.join(gatehouseDataDir(env), "retrospective.json"),
    log,
    key: weekKey,
    send: async () => {
      const to = Date.now()
      const DAY = 86_400_000
      const week = (end: number): Week => {
        const from = end - 7 * DAY
        const records = recordsSince(dir, end - 14 * DAY).filter((r) => {
          const t = Date.parse(r.ts)
          return t > from && t <= end
        })
        const report = applyPricing(usage.report(localDay(new Date(from + DAY)), localDay(new Date(end))), config.modelPricing)
        return { analytics: computeAnalytics(records, from, end), outcomes: outcomes(report, records) }
      }
      const r = retrospective(week(to), week(to - 7 * DAY))
      notices.add({ kind: "info", title: "Codehouse week", body: r.text, project: "Codehouse" })
      void ntfy.note("weekly retrospective", r.counts, "Codehouse")
      return true
    },
  })
  // B36: each decision as an OpenTelemetry span, to a file or a collector on this computer, when Settings say so.
  const telemetry = new Telemetry({
    dir: path.join(gatehouseDataDir(env), "telemetry"),
    settings: () => config.telemetry,
    log,
  })
  manager.on("event", ({ sessionId, type, data }) => {
    if (type !== "decision") return
    telemetry.span({
      name: "codehouse.decision",
      session: sessionId,
      outcome: String(data.outcome ?? ""),
      rule: String(data.ruleId ?? ""),
      risk: Number(data.risk ?? 0),
      decidedBy: String(data.decidedBy ?? ""),
    })
  })
  // Your answers and the floor's blocks, which the Host itself records.
  audit.listeners.add((r) => {
    if (!r.verdict.decidedBy.startsWith("human") && r.verdict.decidedBy !== "floor") return
    telemetry.span({
      name: "codehouse.decision",
      session: r.session,
      outcome: r.verdict.outcome,
      rule: r.verdict.ruleId,
      risk: r.verdict.risk,
      decidedBy: r.verdict.decidedBy,
      tool: r.tool,
      channel: r.channel,
      latencyMs: r.latencyMs,
    })
  })
  // A finished session or a note from Claude reaches the phone as a sealed message, never as plain text (invariant 9).
  manager.on("event", ({ sessionId, type, data }) => {
    const info = manager.get(sessionId)?.info()
    const project = info?.project ?? "a session"
    if (type === "notify_user" && typeof data.text === "string")
      notices.add({ kind: "notify", title: "Claude", body: String(data.text), project })
    else if (type === "queue_empty") {
      void phone
        .notify(
          "notify",
          { title: "Build queue empty", body: "Claude has finished its queue.", project },
          { withDecisions: true }, // Mac fork (owner, 16 Nov): with decisions only, this still reaches the phone
        )
        .catch(() => undefined)
      void ntfy.note("build queue empty", "Claude has finished its queue.", project)
      // D-002: when a session says it is done, its project's held-out checks run, if it has any; the counts only
      // reach it. A failure here is logged without the checks' names or output.
      const s = manager.get(sessionId)
      if (s)
        void heldOut
          .summary(s.project)
          .then((x) =>
            x.count && x.command ? runHeldOutFor(s, heldOut, audit, "queue-empty", actionFor(s.id)) : undefined,
          )
          .catch((e: Error) => log(`held-out checks could not run: ${e.message.slice(0, 200)}`))
    } else if (type === "intent_drift") {
      // D-040: the phone is told too.
      const body = typeof data.reason === "string" ? data.reason : "The work may no longer serve the goal."
      void phone.notify("notify", { title: "Drifting from the goal?", body, project }).catch(() => undefined)
    } else if (type === "heartbeat_missed") {
      // D-025: nothing was heard from you, so an Extreme session paused: the phone and push channels are told.
      const body = "Nothing was heard from you in time, so Max approval paused it. Start it again on the desktop."
      void phone.notify("notify", { title: "Paused: are you there?", body, project }).catch(() => undefined)
      void ntfy.note("paused, are you there?", body, project)
    } else if (type === "thrash_paused") {
      // D-075: Claude was told it was repeating itself and did it again, so the turn stopped: the phone is told.
      const body = "It kept repeating the same thing after it was told, so Codehouse stopped the turn. Look at it on the desktop."
      void phone.notify("notify", { title: "Stopped: going round in circles", body, project }).catch(() => undefined)
      void ntfy.note("stopped, repeating itself", body, project)
    } else if (type === "tripwire_tripped") {
      // E-018: a planted decoy was touched: the phone and push channels are told, without the value or the call.
      const body = "It touched a decoy credential Codehouse planted, which nothing legitimate uses, so Codehouse denied the call and paused it. Look at it on the desktop."
      void phone.notify("notify", { title: "Paused: a tripwire was touched", body, project }).catch(() => undefined)
      void ntfy.note("paused, tripwire touched", body, project)
    } else if (type === "storm_paused") {
      // E-017: the storm brake paused a session: the phone and push channels are told, a count only.
      const body = `It sent you ${typeof data.count === "number" ? data.count : "many"} requests in a short time, so Codehouse paused it at the end of its turn. Look at them on the desktop, then start it again.`
      void phone.notify("notify", { title: "Paused: many requests at once", body, project }).catch(() => undefined)
      void ntfy.note("paused, many requests at once", body, project)
    } else if (type === "risk_budget_exhausted") {
      // D-018: the risk budget is spent: the phone and push channels are told.
      const body = data.extreme
        ? "Its risk budget is spent, so Max approval paused it until you start it again."
        : "Its risk budget is spent, so it went back to Manual."
      void phone.notify("notify", { title: "Risk budget spent", body, project }).catch(() => undefined)
      void ntfy.note("risk budget spent", body, project)
    } else if (type === "carry_on_end" || type === "stuck") {
      // O16: the end of an Extreme run, and a turn that may be stuck, reach your phone too. A run that ended because
      // the queue is empty is told above, and one you stopped needs no telling.
      const words = noteFor(type, data)
      if (words) {
        void phone.notify("notify", { ...words, project }).catch(() => undefined)
        void ntfy.note(words.title.toLowerCase(), words.body, project)
      }
    } else if (type === "stop") notices.add({ kind: "stop", title: "Session finished", body: "", project })
    // G32: what was said changed, so the phone's view of it is shared again soon.
    if (type === "stop" || type === "queue_empty") phoneSessions.poke()
  })
  // G32 (O18, owner 30 Oct): the sessions on the phone, read only, redacted and sealed to each phone; only while one
  // is paired.
  // Owner, 11 Nov (see sessions remotely, with their status): each session's conversation and what it is doing now,
  // kept from its stream, so the phone is told within a few seconds.
  // D-003: each change's evidence, kept 90 days by default, redacted first.
  const evidence = new EvidenceService({
    store: new EvidenceStore({ dir: path.join(gatehouseDataDir(env), "evidence"), redact: (t) => redactString(t, { terms: config.redactTerms }) }),
    auditDir: dir,
    checkpoints,
    audit,
    version: () => updates.status().current,
    retentionDays: () => config.evidence?.retentionDays ?? 90,
    retentionFor: (project) => retentionDays(config as RetentionConfig, "evidence", project),
    minRetention: () => minRetentionDays(config as RetentionConfig, "evidence"),
    held: (project) => legalHolds.held(project, "evidence"),
    log,
    // D-049: the project's benchmarks, as a Codehouse action, for the performance budgets a change touches.
    benchExec: (id) => actionFor(id, "this project's performance budgets"),
  })
  // Owner, 7 Dec: not while Codehouse starts (it read every pack, 25 s of a start): two minutes after, then daily.
  setTimeout(() => void evidence.prune(), 120_000).unref()
  // E-066: and once a day while Codehouse runs, so a pack goes when its retention passes, unless a hold keeps it.
  setInterval(() => void evidence.prune(), 86_400_000).unref()
  deps.evidence = evidence
  // D-029: the audit chain's head, signed once a day and on demand, kept apart from the log.
  const anchors = new AnchorService({
    dir: path.join(gatehouseDataDir(env), "anchors"),
    auditDir: dir,
    signer: new TimelineSigner({ dir: gatehouseDataDir(env), sealer: () => sealer(), file: "anchor-key.sealed" }),
    audit,
    log,
  })
  anchors.start()
  const phoneLive = new PhoneLive()
  const phoneSessions = new PhoneSessionsSharer({
    build: () =>
      buildPhoneSessions({
        live: phoneLive,
        head: () => anchors.head(),
        list: () => manager.list(),
        messages: (sdkSessionId, cwd) => history.allMessages(sdkSessionId, cwd),
        redact: (t) => redactString(t, { terms: config.redactTerms }),
        templates: () =>
          routines
            .list()
            .filter((r) => r.phone === true)
            .map((r) => ({ id: r.id, name: r.name })),
      }),
    share: (s) => phone.shareSessions(s),
    wanted: () => phoneStore.relay() !== undefined && phoneStore.phones().length > 0,
    log,
    minGapMs: 3_000,
  })
  manager.on("session", () => phoneSessions.poke())
  // T-135: a session that has ended keeps none of the secrets you gave it, and its requests go.
  manager.on("session", (info) => info.state === "ended" && secretRequests.forget(info.id))
  // ADR 0086: an exception the session claimed ends with it (unless it was made not to).
  manager.on("session", (info) => {
    if (info.state === "ended") void secretExceptions.sessionEnded(info.id).catch((e: Error) => log(`secret exceptions: ${e.message}`))
  })
  // E-051: worktree branches that would conflict, tried every five minutes while sessions work in worktrees. Each
  // session working there is told once, when a conflict first appears.
  const sameFolder = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
  const liveIn = (folder: string) => manager.list().filter((i) => i.state !== "ended" && sameFolder(i.cwd, folder))
  const toldConflicts = new Set<string>()
  const conflictWatch = new ConflictWatch({
    working: () => worktrees.records().filter((w) => liveIn(w.path).length > 0),
    onChange: (found) => {
      for (const c of found) {
        const key = JSON.stringify([c.repo, c.branch, c.with, c.files])
        if (toldConflicts.has(key)) continue
        toldConflicts.add(key)
        for (const p of c.paths) for (const i of liveIn(p)) manager.get(i.id)?.conflictAhead(conflictLine(c), c.files)
      }
    },
  })
  conflictWatch.start()
  manager.on("message", ({ sessionId, message }) => {
    if (phoneLive.message(sessionId, message)) phoneSessions.poke()
    // E-048: the one session you asked to hear about: told once when its turn ends, whatever the settings.
    watchedResult(manager.get(sessionId), message, {
      phone: (title, body, project) => phone.notify("notify", { title, body, project }, { withDecisions: true }),
      note: (title, body, project) => ntfy.note(title, body, project),
    })
  })
  manager.on("prompted", ({ sessionId, text }) => {
    phoneLive.prompted(sessionId, text)
    phoneSessions.poke()
  })
  phoneSessions.start()

  // E-026: how this computer is doing, numbers only, read every 30 seconds for the CNW board (and Doctor).
  let machine: Health["machine"]
  const readMachine = async () => {
    try {
      // FI-163 (1 Jan): the board's commit charge may be two minutes old, so this is one helper start in four, not every
      // one (a start costs seconds under endpoint security). A look that refuses still reads it fresh (admit).
      const g = await governor.status(BOARD_READING_MS)
      const MB = 1024 * 1024
      let diskFreeMb: number | undefined
      try {
        const st = fs.statfsSync(gatehouseDataDir(env))
        diskFreeMb = Math.round((st.bavail * st.bsize) / MB)
      } catch {
        // no reading: left out
      }
      const t = approverClient?.timings()
      machine = {
        at: new Date().toISOString(),
        ...(g.percent !== undefined ? { commitPercent: g.percent } : {}),
        ...(g.point !== undefined ? { memoryPoint: g.point } : {}),
        ...(g.reading ? { physAvailMb: Math.round(g.reading.physAvail / MB), physTotalMb: Math.round(g.reading.physTotal / MB) } : {}),
        power: power.source,
        ...(diskFreeMb !== undefined ? { diskFreeMb } : {}),
        ...(t?.p90Ms !== undefined ? { approverP90Ms: t.p90Ms } : {}),
        ...(t ? { approverTimeouts: t.timeouts } : {}),
        suspended: manager.list().filter((i) => i.suspended === true).length,
      }
    } catch {
      // the last reading stands
    }
  }
  void readMachine()
  setInterval(() => void readMachine(), 30_000).unref()
  const health = (): Health => {
    const acct = account.last()
    const ks = kill.status()
    const policy = store.status()
    return {
      // E-096: on, why and since when, for the banner and Doctor.
      ...(safeMode.on ? { safeMode: safeMode.state() } : {}),
      approver: {
        state: approverProcess?.state ?? (spawnApprover ? "stopped" : "up"),
        ...(policy.hash ? { policyHash: policy.hash } : {}),
        errors: policy.errors,
      },
      relay: phone.health(),
      push: [
        ...(ntfy.status().enabled
          ? [{ channel: "ntfy" as const, ok: ntfy.status().listening }]
          : []),
        ...(slack.status().enabled
          ? [{ channel: "slack" as const, ok: slack.status().connected }]
          : []),
      ],
      accounts: accounts.all().map((a) => {
        const s = accounts.monitor(a.id).last()
        return {
          id: a.id,
          label: a.label,
          signedIn: s?.signedIn ?? false,
          ...(s?.email ? { email: s.email } : {}),
          ...(s?.organization ? { organization: s.organization } : {}),
          ...(a.expectedOrg ? { expectedOrg: a.expectedOrg } : {}),
          orgOk: s?.org.ok ?? false,
        }
      }),
      signin: {
        signedIn: acct?.signedIn ?? false,
        ...(acct?.email ? { email: acct.email } : {}),
        ...(acct?.organization ? { organization: acct.organization } : {}),
        managedPolicy: acct?.managedPolicy ?? "unknown",
        orgOk: acct?.org.ok ?? false,
        checked: acct !== undefined,
        ...(acct && !acct.org.ok ? { orgMessage: acct.org.message } : {}),
      },
      killSwitch: {
        engaged: ks.engaged,
        ...(ks.since ? { since: ks.since } : {}),
        ...(ks.by ? { by: ks.by } : {}),
        approverConfirmed: ks.approverConfirmed,
      },
      pwsh: {
        running: pwsh.running,
        ...(pwsh.languageMode ? { languageMode: pwsh.languageMode } : {}),
      },
      // O57: whether the cards slow fast approvals down (U4's wait); the Host's own check reads the setting itself.
      ...(config.slowFastApprovals === true ? { slowFastApprovals: true } : {}),
      // O58: whether a prompt-injection flag holds network commands, for its banner.
      ...(config.holdNetworkAfterInjection === true ? { holdNetworkAfterInjection: true } : {}),
      ...(machine ? { machine } : {}),
    }
  }

  const signIn = new SignInFlow({
    binary: findClaudeBinary,
    onEnded: async () => {
      await account.refresh()
      opts.onHealthChanged?.()
    },
  })
  // Several accounts at once (owner, 30 Oct): the main one is the sign-in above; each added one has its own folder.
  const accounts = new Accounts({
    saved: () => (config.accounts ?? []) as AccountEntry[],
    save: async (list) => {
      const file = configPath(env)
      const saved = fs.existsSync(file)
        ? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>)
        : {}
      saved.accounts = list
      const parsed = GatehouseConfigSchema.parse(saved) as GatehouseConfig
      fs.mkdirSync(path.dirname(file), { recursive: true })
      await writeFileAtomic(file, JSON.stringify(parsed, null, 2) + "\n")
      ;(config as { accounts?: GatehouseConfig["accounts"] }).accounts = parsed.accounts
    },
    mainExpectedOrg: () => config.expectedOrg,
    dataDir: gatehouseDataDir(env),
    queryFn,
    probeOptions,
    managedDetected,
    mainMonitor: account,
    mainSignIn: signIn,
    onSignedIn: () => opts.onHealthChanged?.(),
  })
  deps.accounts = accounts

  terminal = new TerminalManager({
    audit,
    killed: () => kill.isEngaged(),
    policyHash: () => store.current?.hash ?? "none",
    log,
    env,
  })

  // The marketplace (W1-19): the main account's Claude Code, with no credential in its environment.
  const marketplace = new Marketplace(binaryRunner(findClaudeBinary, () => accounts.env()))
  // B39: a plugin's evaluation runs as normal sessions in Plan mode, with the plugin and without it.
  const evals = new PluginEvaluator({
    store: new EvalStore(path.join(gatehouseDataDir(env), "plugin-evals.json")),
    start: (o) => manager.start(o),
    enabled: async (id) => {
      try {
        const e = await marketplace.entry(id)
        return e.installed?.enabled === true
      } catch {
        return undefined
      }
    },
    audit,
    policyHash: () => store.current?.hash ?? "",
    log,
  })

  // D-084: each session's breaker run; a breaker's findings are kept with the session it tried to break.
  const adversary = new AdversaryStore()
  // E-035: a session spending at several times its project's usual rate per turn is told once. A notice only.
  const toldCost = new Set<string>()
  manager.on("event", ({ sessionId, type }) => {
    if (type !== "stop" || toldCost.has(sessionId)) return
    const s = manager.get(sessionId)
    if (!s) return
    try {
      const to = Date.now()
      const spend = spendBySession(applyPricing(usage.report(localDay(new Date(to - 29 * 86_400_000)), localDay(new Date(to))), config.modelPricing))
      const mine = spend.get(sessionId)
      const line = mine ? anomaly(mine, usualRate(spend, mine.project, sessionId)) : undefined
      if (!line) return
      toldCost.add(sessionId)
      s.costAnomaly(line)
    } catch (e) {
      log(`cost check: ${(e as Error).message.slice(0, 160)}`)
    }
  })
  // E-024: at the end of a turn, a clean worktree whose base has moved on is told so, once for each state, with how to
  // bring it up to date. Nothing is rebased by itself.
  const toldBehind = new Set<string>()
  manager.on("event", ({ sessionId, type }) => {
    if (type !== "stop") return
    const s = manager.get(sessionId)
    const cwd = s?.info().cwd
    const rec = cwd ? worktrees.records().find((w) => sameFolder(w.path, cwd)) : undefined
    if (!s || !rec) return
    void (async () => {
      const base = rec.baseName === "HEAD" ? (await runGit(rec.repo, ["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim() : rec.baseName
      const st = await branchState(rec.path, base)
      if (!st?.clean || !st.behind) return
      const key = `${sessionId}:${base}:${st.behind}`
      if (toldBehind.has(key)) return
      toldBehind.add(key)
      s.branchBehind(behindLine(st))
    })().catch(() => undefined)
  })
  manager.on("event", ({ type, data }) => {
    if (type === "breaker_findings" && typeof data.of === "string") adversary.reported(data.of, Array.isArray(data.findings) ? (data.findings as string[]) : [])
  })
  // D-080 and D-094: this computer's signing key, its private half sealed for this user.
  const machineKey = new KnowledgeKey(path.join(gatehouseDataDir(env), "knowledge-key.json"), sealer())
  // D-094: every minute on Windows, each session's remote endpoints against what it may reach; strict stops it.
  deps.egressFor = (id) => egress.report(id)?.endpoints
  const egress = new EgressMonitor({
    sessions: () => manager.liveSessions().map((s) => ({ id: s.id, rootPid: s.rootPid, local: s.info().local === true })),
    sampler: windowsSampler,
    extraHosts: () => config.egress?.allowHosts ?? [],
    strict: () => config.egress?.strict === true,
    onFlagged: (id, e, stop) => {
      const s = manager.get(id)
      void audit.record({
        session: id, event: stop ? "egress_stopped" : "egress_flagged", channel: "host", tool: "egress", cwd: s?.cwd ?? "", project: s?.project ?? "",
        input: { remote: e.remote, port: e.port, process: e.process },
        verdict: { outcome: stop ? "deny" : "allow", ruleId: "egress-outside-list", reason: `${e.process || "A process"} in this session reached ${e.remote}:${e.port}, outside what it may reach${stop ? ", so strict mode stopped the session" : ""}.`, risk: stop ? 100 : 60, decidedBy: "rules", policyHash: store.current?.hash ?? "" },
        latencyMs: 0,
      }).then(() => (stop ? manager.forceStop(id).then(() => undefined) : undefined)).catch(() => undefined)
      log(`egress: session ${id} reached ${e.remote}:${e.port} outside its list${stop ? ", stopped (strict)" : ""}`)
    },
  })
  if (process.platform === "win32") {
    // FI-163: every minute while any session is busy or strict mode is on, every five while all are idle (egressWaitMs).
    // REV-066 F1: busy is anything SessionManager.idle() does not list (working, waiting on an approval, or with
    // background shells or subagents). F2: looked at every minute, with no program started, so new work is sampled
    // within a minute. F3: nothing thrown here escapes (an unhandled rejection stops the Host). Samples never overlap.
    let lastSample = 0
    const tick = async (): Promise<void> => {
      try {
        const working = egressBusy(manager.liveSessions().map((s) => s.id), manager.idle().map((i) => i.id))
        if (egressDue(Date.now(), lastSample, { working, strict: config.egress?.strict === true })) {
          lastSample = Date.now()
          await egress.sample()
        }
      } catch (e) {
        log(`egress: a sample failed (${(e as Error).message})`)
      } finally {
        setTimeout(() => void tick(), EGRESS_BUSY_MS).unref?.()
      }
    }
    void tick()
  }

  // T-119: the routine runner, set once routines start, for Run now.
  const routineRunner: { run?: (id: string) => Promise<string> } = {}
  const app: HostApp = {
    updates,
    localModels,
    manager,
    terminal,
    signIn,
    accounts,
    broker,
    kill,
    checkpoints,
    usage,
    effort,
    energy,
    aiRegister,
    residency,
    legalHolds,
    // E-073: the skill growth record, on this computer only.
    skills: new SkillLog(path.join(gatehouseDataDir(env), "skills.json")),
    account,
    limits: limitPauser,
    heldOut,
    heldOutExec: actionFor,
    mutationExec: mutationExecFor,
    // D-012: a fuzz pass's runs, judged and boxed like any Codehouse action.
    fuzzExec: (id: string) => actionFor(id, "a time-boxed fuzz pass of the changed parsing functions"),
    // D-071: an upgrade's admission checks read the same snapshot as the commit guard.
    vulnSnapshot,
    // D-084: breaker runs and what they found.
    adversary,
    artifacts,
    priceSheets,
    logs,
    dodTicks,
    workItems: new WorkItemStore(path.join(gatehouseDataDir(env), "work-items.json")),
    // E-062: the project's estimate per change, from the last 90 days (D-100).
    projectEstimate: (project: string) => {
      const to = Date.now()
      const report = applyPricing(usage.report(localDay(new Date(to - 89 * 86_400_000)), localDay(new Date(to))), config.modelPricing)
      return outcomes(report, recordsSince(auditDir(env), to - 90 * 86_400_000)).projects.find((p) => p.project === project)?.estimate
    },
    nights: new NightStore(path.join(gatehouseDataDir(env), "night-runs.json")),
    taskResults,
    workflowRuns: new RunStore(path.join(gatehouseDataDir(env), "workflow-runs.json")),
    scheduler,
    sessionLocks: lockTable,
    repros: new ReproStore(path.join(gatehouseDataDir(env), "repros.json")),
    traces: { tokens: traceTokens, store: traces, port: () => (traceServer?.address() as { port?: number } | null)?.port ?? config.traceReceiver?.port ?? 4318, on: () => !!traceServer },
    // E-038: a listed log file is read only when the rules allow reading it by themselves.
    rulesAllowRead: async (sessionId: string, cwd: string, abs: string) => (await deps.approver.evaluate({ toolName: "Read", input: { file_path: abs } }, { cwd, sessionId })).outcome === "allow",
    // E-031: a contract probe's requests are judged as the same curl commands would be; only the rules' own allow sends one.
    runAction: async (sessionId: string, command: string, cwd: string, why: string, extraEnv?: Record<string, string>) => {
      // E-041: a profile run adds NODE_OPTIONS (the profiler, never an inspector); credentials are taken out as always.
      const s = manager.get(sessionId)
      const r = await scheduledAction(
        { sessionId, cwd, project: s?.project ?? "", command, why, level: s?.info().resources ?? "high", timeoutMs: 10 * 60_000, ...(extraEnv ? { env: extraEnv } : {}) },
        { approver: deps.approver, broker, audit, kill, extreme: () => s?.info().extreme === true, ...(limitsExe ? { limitsExe } : {}), onFinished: actionLog },
      )
      return { exitCode: r.exitCode, output: r.output, ...(r.refused ? { refused: r.refused } : {}) }
    },
    contractSnapshots: new ContractSnapshots(path.join(gatehouseDataDir(env), "contract-snapshots"), (k) => redactString(k, { terms: config.redactTerms })),
    rulesAllow: async (sessionId: string, cwd: string, command: string) => (await deps.approver.evaluate({ toolName: "Bash", input: { command } }, { cwd, sessionId })).outcome === "allow",
    container: (id: string) => container(id)(),
    // D-080: knowledge packs are signed with a key kept sealed for this user.
    knowledgeKey: machineKey,
    // E-092: the draft industry packs ship beside the rules; signed and installed ones live in the data folder.
    industryPacks: { draftsDir: path.join(rulesDir, "industry"), signedDir: path.join(gatehouseDataDir(env), "industry-packs"), packsDir: path.join(gatehouseDataDir(env), "rule-packs"), checklistDir: path.join(gatehouseDataDir(env), "industry-checklists") },
    // D-094: what each session's processes reached.
    egress,
    secretHolds,
    dataDir: gatehouseDataDir(env),
    locks,
    evidence,
    instructions,
    governor,
    audit,
    engine,
    policy: () => store.current,
    pwsh,
    health,
    expectedOrg: () => config.expectedOrg,
    admin: {
      engine,
      store,
      // T-119: Run now, once the routines are running (filled in below).
      // T-135: the requests waiting on the desktop, and your answers.
      secretRequests,
      autonomy,
      // D-019: the paired phone confirms a raise you accepted.
      broker,
      // D-095: Group Policy's line in Doctor.
      groupPolicy: () => groupPolicyCheck(gpo),
      // D-097: PowerShell's language mode, read the first time Doctor is opened, on Windows.
      ...(process.platform === "win32" ? { lockdown: () => (lockdownOnce ??= readLockdown(powerShellExe()).then(lockdownCheck)) } : {}),
      // E-027: the volume each open project is on, and Defender's performance mode, on Windows.
      ...(process.platform === "win32"
        ? {
            devDrive: () => {
              const projects = [...new Map(manager.list().map((s) => [s.cwd.toLowerCase(), { name: s.project, folder: s.cwd }])).values()]
              return readDevDrive(projects.map((p) => p.folder)).then((f) => devDriveCheck(f, projects))
            },
          }
        : {}),
      // E-026: container runs, on, off or unavailable without Podman.
      containers: () => containerCheck(config.containerRuns, podman),
      // E-019: the price sheet, only when there is one.
      priceSheet: () => priceSheetCheck(priceSheets.status()),
      // D-024: loosening waits ten minutes after its phrase; the phone and push channels are told, for information.
      loosening: new LooseningStore(path.join(gatehouseDataDir(env), "loosening.json")),
      tell: (title: string, body: string) => {
        void phone.notify("info", { title, body, project: "Codehouse" }).catch(() => undefined)
        void ntfy.note(title, body, "Codehouse").catch(() => undefined)
      },
      // T-132: stalls and slow requests, for Doctor.
      stalls: (() => {
        const s = new HostStalls()
        s.start()
        return s
      })(),
      // T-124: the command line for scripts on this computer: sessions in Manual mode, prompts and reading; nothing else.
      cli: {
        access: new CliAccess(gatehouseDataDir(env), sealer),
        deps: {
          list: () => manager.liveSessions().map((x) => cliSession(x.info())),
          start: async (cwd: string) => (await manager.start({ cwd, mode: "default" })).id,
          send: (id: string, prompt: string) => {
            const x = manager.get(id)
            if (!x) return false
            x.prompt(prompt)
            return true
          },
          read: (id: string) => {
            const x = manager.get(id)
            return x ? { session: cliSession(x.info()), lastAnswer: x.lastResult() } : undefined
          },
          settled: (id: string, ms: number) => settledSession(() => manager.get(id)?.info().state, ms),
          record: (action: string, input: Record<string, unknown>, ok: boolean, why: string) =>
            audit.record({
              session: typeof input.id === "string" ? input.id : "desktop",
              event: "cli_call",
              channel: "host",
              tool: "cli",
              input: { action, via: "cli", ...input },
              verdict: { outcome: ok ? "allow" : "deny", ruleId: "cli-call", reason: why, risk: 0, decidedBy: "rules", policyHash: store.current?.hash ?? "" },
              latencyMs: 0,
            }),
        },
      },
      runRoutine: (id: string) => (routineRunner.run ? routineRunner.run(id) : Promise.reject(new Error("Routines are not running yet."))),
      // T-120: a call to a routine's address, past its token, filters and repeats, held to the trigger caps.
      fireHook: (id: string, payload: unknown) => (routineTriggers && plan.routines ? routineTriggers.fire(id, payload) : "capped"),
      pwsh,
      // O41: Settings, Connectors, Neighbourhood Watch (GET /api/cnw, pairing, on and off).
      cnw,
      sync,
      // ADR 0089: Settings, Move to another computer.
      move: { service: moveService, restart: () => app.restart },
      transfer: transferService,
      inStepStatus: () => inStep.status(),
      // O42: a session's timeline of ten-minute summaries.
      timeline: {
        timeline,
        enabled: () => summariesOn(config),
        exists: (id) => manager.get(id) !== undefined,
      },
      // O39: the MCP page. The builder session works in the server's folder, with the other running servers given to it.
      // ADR 0088: Linked sessions on a session's Details panel.
      links: {
        links: linkService,
        session: (id) => manager.get(id) as unknown as LinkSession | undefined,
        record: (e) => linkService.record(e),
      },
      mcp: {
        store: builtServers,
        runner: mcpRunner,
        audit,
        startBuilder: async ({ folder, others }) => {
          const s = await manager.start({ cwd: folder, mode: "default" })
          for (const o of others) await s.useBuilt(o).catch((e: Error) => log(`mcp builder: ${o}: ${e.message}`))
          return s.id
        },
        useInSession: async (id, name) => {
          const s = manager.get(id)
          if (!s) throw new Error("That session is not open.")
          await s.useBuilt(name)
        },
      },
      audit,
      auditDir: dir,
      loadOptions,
      untrustedMention: (rule) => manager.liveSessions().map((s) => s.untrustedMention(rule)).find(Boolean),
      env,
      config: () => config,
      // O57: the cards read Slow down fast approvals from health.
      healthChanged: () => opts.onHealthChanged?.(),
      log,
      phone,
      usage,
      aiRegister,
      residency,
      // E-075: onboarding progress, per project, on this computer.
      onboarding: new OnboardingProgress(path.join(gatehouseDataDir(env), "onboarding.json")),
    // G40: share as a zip that leaves secrets out, and publish with a host's own tool, each audited.
    sharing: new Sharing({
      audit,
      killed: () => kill.isEngaged(),
      policyHash: () => store.current?.hash ?? "none",
      publishers: () => config.publishHosts,
      redact: (t) => redactString(t, { terms: config.redactTerms }),
      env,
    }),
    // G37: the debugger, for the window's panel.
    debugger: debuggerSvc,
    // G34: the language servers you named in Settings, started for a folder at its first look.
    languageServers,
    // G38: your runs from the test explorer, audited and stopped by the kill switch, like the terminal's commands.
    tests: new TestExplorer({ audit, killed: () => kill.isEngaged(), policyHash: () => store.current?.hash ?? "none", log, env }),
      // Owner, 12 Dec: where the page's own folder browser may look (folders-api.ts): the policy's workspace roots and
      // the folders that hold your sessions' projects.
      folderRoots: () => [...(store.current?.rules.workspaceRoots ?? []), ...manager.list().filter((s) => s.kind !== "chat").map((s) => path.dirname(s.cwd))],
      pickFolder: (start) => {
        if (process.platform === "darwin") return pickFolderWithMac(start) // Mac fork
        const exe = helper()
        return exe ? helperPickers(exe).pickFolder(start) : pickFolderWithWindows(start)
      },
      saveAs: (name) => {
        if (process.platform === "darwin") return saveAsWithMac(name) // Mac fork
        const exe = helper()
        return exe ? helperPickers(exe).saveAs(name) : saveAsWithWindows(name)
      },
      localRelay,
      ntfy,
      ntfySecrets,
      sessionCwd: (id) => manager.get(id)?.cwd,
      sessionPorts: (id) => sessionPorts(manager.get(id)?.rootPid),
      // E-019: the session's prompt cache, priced from your price sheet where it has the model's cache rates.
      sessionCache: (id) => manager.get(id)?.cacheReport(config.modelPricing),
      // E-020: the conflicts E-051 last found for the worktree this session works in.
      sessionConflicts: (id) => {
        const cwd = manager.get(id)?.info().cwd
        return cwd ? conflictWatch.conflicts.filter((c) => c.paths.some((p) => sameFolder(p, cwd))) : undefined
      },
      pageShot: async (url) => {
        await governor.admit("page look", {})
        return await lookAtPage(url, { edge: () => findEdge(), redact: (t) => redactString(t, { terms: config.redactTerms }) })
      },
      prWatcher,
      // E-012: a worktree's teardown, from its project's setting, run in it first as a Codehouse action.
      // E-034: the projects' shared notes.
      scratchpad,
      pairing,
      testLocks: locks,
      secretExceptions,
      // E-024: a worktree's branch brought up to date, each command a Codehouse action at the session's own level.
      ...(deps.codehouseAction ? { branchAction: deps.codehouseAction } : {}),
      worktreeTeardown: async (rec) => {
        const project = path.basename(rec.repo)
        const command = checkWorktreeSetup(config.worktreeSetup?.[project]).teardown
        if (!command || !deps.codehouseAction) return undefined
        const r = await deps.codehouseAction({ sessionId: "desktop", cwd: rec.path, project, command, why: "tearing down a worktree before it is removed", level: "high", timeoutMs: 5 * 60_000 })
        return !r.ran ? `Teardown not run: ${r.refused ?? "refused"}.` : r.exitCode === 0 ? "Teardown done." : `Teardown ended with code ${r.exitCode ?? "unknown"}.`
      },
      // T-075: a change to a pull request from its page, judged like the same gh command from the session.
      forgeAct: (id, cwd, command, why) =>
        runCodehouseAction(
          { sessionId: id, cwd, project: manager.get(id)?.project ?? "", command, why, level: manager.get(id)?.info().resources ?? "high", timeoutMs: 120_000 },
          { approver: deps.approver, broker, audit, kill, extreme: () => manager.get(id)?.info().extreme === true, ...(limitsExe ? { limitsExe } : {}), onFinished: actionLog },
        ),
      // T-083: a fast-forward pull as a Codehouse action, judged like the same command from the session.
      pullFastForward: (id, cwd) =>
        runCodehouseAction(
          { sessionId: id, cwd, project: manager.get(id)?.project ?? "", command: PULL_FF, why: "bringing the checkout up to date by fast-forward", level: manager.get(id)?.info().resources ?? "high", timeoutMs: 120_000 },
          { approver: deps.approver, broker, audit, kill, extreme: () => manager.get(id)?.info().extreme === true, ...(limitsExe ? { limitsExe } : {}), onFinished: actionLog },
        ),
      sessionWrote: (id, abs) => manager.get(id)?.wrote(abs) ?? false,
      chat: { store: chatStore, recorder: chatRecorder },
      sessionMemory: (id) => manager.get(id)?.memoryGiven(),
      // While you were away, written by Claude (owner, 4 Nov): redacted first, no tools, audited, and only when the
      // signed-in account passed the organisation check (invariant 14).
      recap: {
        writer: createRecapWriter(),
        enabled: () => config.recapByClaude !== false,
        session: (id) => {
          const i = manager.get(id)?.info()
          return i ? { project: i.project, ...(i.local ? { local: true } : {}) } : undefined
        },
        orgOk: () => account.last()?.org.ok === true,
        redact: (t) => redactString(t, { terms: config.redactTerms }),
        audit,
        policyHash: () => store.current?.hash ?? "",
      },
      // T-125: triage files go only into a chat's own folder, one Codehouse made for chats.
      triageFolder: (id) => chatFolderOf(manager.get(id)?.info(), path.join(gatehouseDataDir(env), "chats")),
      // T-018: titles written by Claude, with the recap's limits; recorded, and only when the account passed the check.
      titles: {
        writer: createTitleWriter(),
        enabled: () => config.titleByClaude !== false,
        instructions: () => config.titleInstructions,
        session: (id) => {
          const i = manager.get(id)?.info()
          return i ? { project: i.project, ...(i.local ? { local: true } : {}) } : undefined
        },
        orgOk: () => account.last()?.org.ok === true,
        redact: (t) => redactString(t, { terms: config.redactTerms }),
        audit,
        policyHash: () => store.current?.hash ?? "",
      },
      // /btw (owner, 4 Nov): the same limits as the recap, asked for by you, so not turned off with it.
      btw: {
        writer: createBtwWriter(),
        session: (id) => {
          const i = manager.get(id)?.info()
          return i ? { project: i.project, ...(i.local ? { local: true } : {}) } : undefined
        },
        orgOk: () => account.last()?.org.ok === true,
        redact: (t) => redactString(t, { terms: config.redactTerms }),
        audit,
        policyHash: () => store.current?.hash ?? "",
      },
      projects,
      memory,
      routines,
      rulesProposals: rulesProposalStore,
      routineDrafts,
      // G24: a card moved to Running starts a normal session in its folder, with its prompt.
      board: {
        store: board,
        start: async (card) => {
          const session = await manager.start({ cwd: card.folder, mode: "default" })
          session.prompt(card.prompt)
          return session.id
        },
      },
      artifacts,
      prompts,
      marketplace,
      evals,
      planUsage: (account, fresh) => manager.planUsage(account, fresh),
      // The open window through Codehouse-Helper.exe; PowerShell only where the helper cannot be had (owner, 4 Nov).
      pickFiles: () => {
        const exe = helper()
        return exe
          ? helperPickers(exe).openFiles({ many: true, title: "Add files or photos" })
          : pickFilesWithWindows()
      },
      // CH-07: Continue locally. The chat starts like any other (the organisation guard, Plan mode, the floor and the
      // Approver), with the seed you saw in its instructions.
      chatContinue: {
        store: chatStore,
        options: () => ({ ...DEFAULT_SEED, ...(config.chatContinue ?? {}) }),
        redact: (t) => redactString(t, { terms: config.redactTerms }),
        summarise: createSummariser(),
        start: async (o) =>
          (
            await manager.start({
              cwd: "chat",
              kind: "chat",
              mode: "plan",
              title: o.title,
              instructions: o.seed,
              forkOf: o.forkOf,
            })
          ).id,
        audit,
        policyHash: () => store.current?.hash ?? "",
      },
      // CH-06: Open in Claude, in a separate program; nothing is read back.
      chatHandoff: {
        store: chatStore,
        settings: () => config.chatHandoff ?? {},
        launcher: process.platform === "darwin" ? macLauncher : realLauncher(helper), // Mac fork
        findEdge: () => findEdge(),
        hasAppLink: () => hasAppLink(),
        audit,
        policyHash: () => store.current?.hash ?? "",
      },
      // CH-04: importing a claude.ai export, the zip chosen in the open window and nowhere else.
      chatImport: {
        store: chatStore,
        pickZip: async () => {
          const exe = helper()
          const picked = exe
            ? await helperPickers(exe).openFiles({
                many: false,
                title: "Choose your claude.ai export",
                filter: "claude.ai export (*.zip)|*.zip",
              })
            : (await pickFilesWithWindows()).filter((f) => f.toLowerCase().endsWith(".zip"))
          return picked[0]
        },
        audit,
        policyHash: () => store.current?.hash ?? "",
        tmpDir: os.tmpdir(),
      },
      updates,
      localModels,
      changelog,
      // G30: the verifier that goes in each audit bundle (scripts\verify-audit.ps1, in the app folder too).
      auditVerifier: path.join(REPO_ROOT, "scripts", "verify-audit.ps1"),
      canaries: () => lastCanaries,
      safeMode,
      redactionLists,
      ownRedactTerms: teamTerms.ownTerms,
      // C-011: the key timeline exports are signed with, sealed for this Windows user.
      timelineSigner: new TimelineSigner({ dir: gatehouseDataDir(env), sealer: () => sealer() }),
      anchors,
      evidence: evidence.store,
      vulnSnapshot: () => vulnSnapshot.status(),
      health,
      claude: () => claudeVersion(findClaudeBinary),
      worktrees,
      // E-051: what the last check found, for the Worktrees page.
      conflicts: () => conflictWatch.conflicts,
      // A worktree in use by a running session is not removed from under it.
      openIn: (folder) =>
        manager
          .list()
          .some(
            (i) =>
              i.state !== "ended" &&
              path.resolve(i.cwd).toLowerCase() === path.resolve(folder).toLowerCase(),
          ),
      updateToken,
      slack: {
        status: () => slack.status(),
        start: () => slack.start(),
        stop: () => slack.stop(),
        test: () => slack.test(),
        saveSecrets: (v) => slackSecrets.save(v),
        forgetSecrets: () => slackSecrets.forget(),
      },
      ...(spawnApprover
        ? {
            approver: {
              state: () => approverProcess?.state ?? "stopped",
              restart: async () => {
                if (!approverProcess) throw new Error("the Approver has not started yet")
                await approverProcess.stop()
                await approverProcess.start()
                await kill.syncApprover()
                opts.onHealthChanged?.()
              },
            },
          }
        : {}),
    },
    phone,
    listHistory: (d, account) => history.list(d, account),
    history,
    // N35 (R-450): the founder's 15-minute unlock of an HQ-managed session.
    hqUnlock: (id) => hqUnlocks.unlock(id),
    log,
  }

  // N38 (Everworld FI-208): the live stream of HQ-managed sessions, for Everworld's relay on 127.0.0.1.
  const hqStream = new HqStream({
    sources: {
      on: ((event: string, f: (x: never) => void) => manager.on(event as never, f as never)) as HqSources["on"],
      sessions: () => manager.list(),
    },
    approvals: broker as unknown as HqApprovals,
    scope: (s) => hqKind({ cwd: s.cwd, unattended: s.unattended === true }, hqManaged),
    redact: (t) => redactString(t, { terms: config.redactTerms }),
  })
  // N39: the CEO's messages from HQ, through the same relay, each delivered once.
  const hqInbox = new HqInbox({
    dataDir: gatehouseDataDir(env),
    get: (id) => manager.get(id),
    scope: (s) => hqKind({ cwd: s.cwd, unattended: s.unattended === true }, hqManaged),
    killed: () => kill.isEngaged(),
    audit: (m) =>
      audit.record({
        session: m.sessionId,
        event: "hq_input",
        // The audit's channels and deciders are a fixed set: the Host took it in, by its own rule, from HQ's relay.
        channel: "host",
        tool: "hq-input",
        input: { inputId: m.inputId, chars: m.chars, from: "ceo", via: "hq", ...(m.at ? { at: m.at } : {}) },
        verdict: { outcome: "allow", ruleId: "hq-input", reason: "A message from the CEO, sent from HQ, was delivered to this session.", risk: 0, decidedBy: "rules", policyHash: "" },
        latencyMs: 0,
      }),
  })

  return {
    hqStream,
    hqInbox,
    app,
    updates,
    cnw,
    power,
    presence,
    config,
    get approverProcess() {
      return approverProcess
    },
    store,
    pwsh,
    async start() {
      const step = opts.onProgress ?? (() => undefined)
      fs.mkdirSync(gatehouseDataDir(env), { recursive: true })
      // E-096: this start written down (a start before it that never stopped cleanly was a crash); safe mode when
      // asked for at start (the tray) or after three crash restarts in ten minutes.
      await safeMode.noteStart()
      if (env.GATEHOUSE_SAFE_MODE === "1") await safeMode.enter("start-flag")
      plan = safeModePlan(safeMode.on)
      if (safeMode.on) {
        log(`safe mode: ${REASON_TEXT[safeMode.state().reason ?? "doctor"]}; nothing is brought back or started with Codehouse`)
        // Every plugin off in each session started while it lasts (Claude Code lists them; none listed, none off).
        void marketplace
          .installedIds()
          .then((ids) => (safePluginsOff = ids))
          .catch((e: Error) => log(`safe mode: the plugins could not be listed (${e.message})`))
      }
      step("Loading your rules")
      // The shipped rules, put back in place when an update carried an older copy over them (seed-rules.ts).
      const seeded = await refreshSeedRules({ appRoot: REPO_ROOT, rulesPath }).catch((e: Error) => {
        log(`rules: the shipped rules could not be put in place (${e.message}); the rules on disk are used`)
        return { refreshed: false } as SeedResult
      })
      store.load()
      if (seeded.refreshed) {
        log(`rules: put the shipped rules in place${seeded.kept ? `; the file they replaced is kept as ${path.basename(seeded.kept)}` : ""}`)
        void audit.record({
          session: "host",
          event: "seed_rules_refreshed",
          channel: "host",
          tool: "policy",
          input: { file: "rules.yaml", ...(seeded.kept ? { kept: path.basename(seeded.kept) } : {}) },
          verdict: {
            outcome: "allow",
            ruleId: "seed-rules",
            reason: "The rules this version ships were put in place of an older copy an update had carried over them.",
            risk: 0,
            decidedBy: "rules",
            policyHash: store.current?.hash ?? "",
          },
          latencyMs: 0,
        })
      }
      try {
        phoneStore.load()
        phone.start()
        digest.start()
        retro.start()
      } catch (e) {
        log(`phone settings did not load (${(e as Error).message}), the phone channel is off`)
      }
      if (store.status().errors.length > 0)
        log(`policy did not load: ${store.status().errors.join("; ")}`)
      store.watch()
      step("Starting the PowerShell checker")
      await pwsh
        .start()
        .catch((e) =>
          log(
            `PowerShell parser did not start (${(e as Error).message}), PowerShell calls will escalate`,
          ),
        )
      if (spawnApprover) {
        step("Starting the Approver, which decides requests")
        const port = await approverPortPromise
        approverProcess = new ApproverProcess({
          command: process.execPath,
          args: childArgs("approver"),
          cwd: REPO_ROOT,
          env: {
            GATEHOUSE_RULES_PATH: rulesPath,
            GATEHOUSE_LOCAL_RULES: localRules,
            GATEHOUSE_OVERLAY_DIR: loadOptions.overlayDir,
            GATEHOUSE_LIBRARY_DIR: loadOptions.libraryDir,
            GATEHOUSE_USER_RULES: loadOptions.userRulesPath,
            GATEHOUSE_AUDIT_DIR: dir,
          },
          token: approverToken,
          port,
          onLog: (l) => log(`approver: ${l}`),
        })
        await approverProcess.start()
        approverUrl = approverProcess.url
        approverClient = new ApproverClient({
          url: approverUrl,
          token: approverToken,
          timeoutMs: approverTimeout,
          onRetry: approverRetry,
          fallback: approverFallback,
        })
      }
      await kill.syncApprover()
      // E-100: the invariant canaries, now (so after every update, which restarts the Host) and once a day, with the
      // running Approver. A failure refuses new sessions until a later run passes; each run is in the audit log.
      const runCanaryCheck = async (): Promise<void> => {
        const run = await runCanaries({
          policy: () => store.current,
          pwsh,
          rulesPath,
          ...(approverUrl ? { approverUrl } : {}),
          psVerifier: path.join(REPO_ROOT, "scripts", "verify-audit.ps1"),
        })
        lastCanaries = run
        const failing = run.results.filter((r) => !r.ok).map((r) => r.id)
        if (failing.length) {
          log(`canaries: ${failing.length} failed (${failing.join(", ")})`)
          // E-096: a failing canary puts Codehouse in safe mode, from the next start, and says so now.
          await safeMode.enter("canary", { failing })
        }
        await audit.record({
          session: "host",
          event: "canary_run",
          channel: "host",
          tool: "canaries",
          input: { passed: run.passed, failed: run.failed, ms: run.ms, failing },
          verdict: {
            outcome: failing.length ? "deny" : "allow",
            ruleId: "invariant-canaries",
            reason: failing.length ? "A safety canary failed, so new sessions are refused until it passes." : "Every safety canary passed.",
            risk: 0,
            decidedBy: "rules",
            policyHash: store.current?.hash ?? "",
          },
          latencyMs: run.ms,
        })
        opts.onHealthChanged?.()
      }
      void runCanaryCheck().catch((e: Error) => log(`canaries could not run: ${e.message}`))
      setInterval(() => void runCanaryCheck().catch(() => undefined), 24 * 60 * 60_000).unref()
      step("Connecting notifications and updates")
      // E-096: the push channels stay paused in safe mode.
      if (plan.pushChannels) ntfy.start()
      await updateToken.load()
      updates.start()
      if (plan.pushChannels) void slack.start()
      // The Relay inside Codehouse starts with it when you turned it on. A failure only shows on Devices.
      if (config.localRelay?.enabled)
        void localRelay
          .start(config.localRelay.publicUrl, config.localRelay.port)
          .then((st) =>
            st.state === "failed"
              ? log(`relay inside Codehouse did not start: ${st.message ?? ""}`)
              : undefined,
          )
      // Each added account's sign-in is checked in the background, as the main one's is.
      for (const a of accounts.all().slice(1))
        void accounts
          .monitor(a.id)
          .refresh()
          .then(() => opts.onHealthChanged?.())
          .catch(() => undefined)
      limitPauser.start()
      // Owner, 4 Dec: a routine that did not start says so where you look (Settings, Routines) and on the paired phone,
      // not only in the Host's log.
      const routineFailed = async (r: Routine, message: string): Promise<void> => {
        await routines.failed(r.id, message).catch(() => undefined)
        void phoneHolder.svc
          ?.notify("notify", { title: "A routine did not start", body: `${r.name}: ${message}`.slice(0, 300), project: path.basename(r.folder) })
          .catch(() => undefined)
      }
      // B34: each routine through the same path as any session: kill switch, sign-in, organisation, limits.
      const runRoutine = async (r: Routine, byYou = false, payload?: unknown): Promise<string> => {
        const why = byYou
          ? "your request from the desktop"
          : payload !== undefined
            ? "a call to its address from a program on this computer"
          : r.trigger?.kind === "commit"
            ? "a new commit in its folder"
            : r.trigger?.kind === "files"
              ? "files in its folder changing"
              : "its time"
        const recorded = await audit.record({
          session: "desktop",
          event: "routine_run",
          channel: "host",
          tool: "routines",
          cwd: r.folder,
          input: { id: r.id, name: r.name, ...(r.trigger ? { trigger: r.trigger.kind } : {}), ...(payload !== undefined ? { via: "webhook" } : {}) },
          verdict: {
            outcome: "allow",
            ruleId: "routine-run",
            reason: `The routine ${r.name} started at ${why}.`,
            risk: 0,
            decidedBy: "rules",
            policyHash: store.current?.hash ?? "",
          },
          latencyMs: 0,
        })
        if (!recorded) throw new Error("it could not be recorded, so it did not start")
        // T-120: the request's values go in below the prompt, marked as untrusted, and count as read from outside.
        const filled = payload !== undefined ? fillPrompt(r.prompt, payload) : { text: r.prompt, untrusted: "", injection: false }
        const outside = "the request that started this routine"
        // T-119: carried on in the last run's conversation when you chose that and it is open and idle; else a new one.
        const lastRun = r.into === "continue" ? routines.runs().filter((x) => x.routineId === r.id).at(-1) : undefined
        const open = lastRun ? manager.get(lastRun.sessionId) : undefined
        if (open && open.info().state === "idle") {
          open.readFromOutside(filled.untrusted, outside, filled.injection)
          open.prompt(filled.text)
          await routines.noteRun({ routineId: r.id, name: r.name, sessionId: open.id, at: new Date().toISOString() }).catch((e: Error) => log(`routine run not noted: ${e.message}`))
          return open.id
        }
        const session = await manager.start(routineSessionOptions(r, latestAccount()))
        // R-337: an interval routine's quiet run is archived when its turn ends, unless the routine says not.
        if (r.every && r.archiveQuiet !== false) quietRuns.watch(session.id, r.id)
        // N3: every routine run is watched for being stuck or too long.
        runWatchdog.watch(session.id, r.id, r.every ? INTERVAL_RUN_MAX_MS : undefined)
        await routines.started(r.id).catch(() => undefined)
        session.readFromOutside(filled.untrusted, outside, filled.injection)
        session.prompt(filled.text)
        // G23: kept for the review inbox in Settings; a run that cannot be noted still runs.
        const branch = session.info().worktree?.branch
        await routines
          .noteRun({
            routineId: r.id,
            name: r.name,
            sessionId: session.id,
            at: new Date().toISOString(),
            ...(branch ? { branch } : {}),
          })
          .catch((e: Error) => log(`routine run not noted: ${e.message}`))
        return session.id
      }
      // T-119: Run now from the desktop: the same run, recorded as yours, whatever its schedule.
      routineRunner.run = async (id: string) => {
        const r = routines.list().find((x) => x.id === id)
        if (!r) throw new Error("There is no such routine.")
        return await runRoutine(r, true)
      }
      // E-089: on battery a routine that is due waits, one of each, and runs when mains power is back.
      const heavyRoutine = async (r: Routine, payload?: unknown): Promise<void> => {
        const run = () =>
          void runRoutine(r, false, payload).catch((e: Error) => {
            log(`routine ${r.name} did not start: ${e.message}`)
            void routineFailed(r, e.message)
          })
        if (power.heavy(`routine ${r.id}`, run) === "deferred") log(`routine ${r.name} waits for mains power`)
      }
      // E-096: no routines, and none started by triggers, in safe mode.
      if (plan.routines)
        new RoutineScheduler({
          store: routines,
          log,
          start: heavyRoutine,
          // R-314: an interval routine is not started again while its last session is still going.
          stillRunning: (r) => {
            const last = routines.runs().find((x) => x.routineId === r.id)
            const st = last ? manager.get(last.sessionId)?.info().state : undefined
            return st === "starting" || st === "running" || st === "waiting"
          },
        }).start()
      // And those started by a new commit or by files changing, never by their own session's work.
      routineTriggers = new TriggerWatcher({
        list: () => routines.list(),
        start: heavyRoutine,
        working: (id) => {
          const st = manager.get(id)?.info().state
          return st === "running" || st === "waiting"
        },
        log,
      })
      if (plan.routines) routineTriggers.start()
      // In the background: the window opens at once and each session appears as it comes back. In safe mode, none
      // comes back (E-096); they are kept for when it is left.
      if (openSessions && plan.restoreSessions)
        void restoreOpenSessions(openSessions, {
          start: (o) => manager.start(o),
          expect: (o) => manager.expect(o),
          killed: () => kill.isEngaged(),
          log,
          // R-398: the folders whose sessions come back first (Settings: restorePriority).
          priority: () => config.restorePriority ?? [],
          // N35 clean-up: a finished routine run is archived (kept), not brought back.
          archive: async (o) => {
            if (o.sdkSessionId) await sessionMeta.set(o.sdkSessionId, { archived: true })
          },
          // N35 one-off (Everworld R-447): entries saved before runs were marked, in HQ's worker folder.
          legacyWorker: (o) => Boolean(hqManaged.hqFolder && within(o.cwd, path.join(hqManaged.hqFolder, "work"))),
          audit: (o) =>
            audit.record({
              session: o.id,
              event: "session_restored",
              channel: "host",
              tool: "session",
              cwd: o.cwd,
              input: {
                mode: o.mode,
                extreme: o.extreme,
                resumed: o.sdkSessionId !== undefined,
                wasRunning: o.running,
              },
              verdict: {
                outcome: "allow",
                ruleId: "session-restored",
                reason:
                  "Codehouse brought this session back after it restarted, with the settings it had.",
                risk: 0,
                decidedBy: "rules",
                policyHash: store.current?.hash ?? "",
              },
              latencyMs: 0,
            }),
        }).then((n) => (n ? log(`brought back ${n} open session(s)`) : undefined))
      // O39: the servers you built that start with Codehouse; one that fails says why in MCP, and the rest go on.
      if (plan.autostartMcp) void mcpRunner.startAutostart().catch((e: Error) => log(`mcp builder: ${e.message}`))
      // O42: the ten-minute summaries for each session's timeline.
      timeline.start()
      settler.start()
      power.start(process.platform === "win32" ? powerReader.everyMs : undefined)
      // E-040: only when switched on; one that cannot start (its port taken) says so and the rest go on.
      if (config.traceReceiver?.enabled)
        void startReceiver(config.traceReceiver.port ?? 4318, { tokens: traceTokens, store: traces, redact: (t) => redactString(t, { terms: config.redactTerms }), log })
          .then((srv) => {
            traceServer = srv
            log(`trace receiver: on 127.0.0.1:${(srv.address() as { port: number }).port}`)
          })
          .catch((e: Error) => log(`trace receiver: not started (${e.message})`))
    },
    async stop() {
      accountReader.close()
      await claudeTs?.close()
      // E-096: an orderly stop, so this start is not counted as a crash.
      safeMode.noteCleanStop()
      // First, so the sessions closed below come back next time.
      await openSessions?.freeze()
      limitPauser.stop()
      scheduler.stop()
      power.stop()
      traceServer?.close()
      cnw.stop()
      sync.stop()
      timeline.stop()
      settler.stop()
      // O39: the servers you built stop with Codehouse.
      await mcpRunner.stopAll()
      for (const t of cleanupTimers) clearTimeout(t)
      routineTriggers?.stop()
      ntfy.stop()
      updates.stop()
      slack.stop()
      await localRelay.stop()
      digest.stop()
      retro.stop()
      // D-087: what is held goes before Codehouse closes.
      notices.stop()
      await notices.flush(true).catch(() => undefined)
      phone.stop()
      await manager.closeAll()
      // A checkpoint taken while you were asked can outlast the request; git is not stopped half-way through.
      await checkpoints.idle()
      await egressProxy.stop()
      debuggerSvc.close()
      await usage.flush()
      // ADR 0091: the runtime for local models stops with Codehouse (and starts again with it if it was on).
      await localModels.close()
      await approverProcess?.stop()
      store.close()
      pwsh.close()
    },
  }
}

/** The version shown when Codehouse runs from its source folder: major.minor from package.json, the commit count, -source. */
function sourceVersion(): string {
  let mm = "1.0"
  try {
    const v = (
      JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")) as {
        version?: string
      }
    ).version
    const m = /^(\d+)\.(\d+)\./.exec(v ?? "")
    if (m) mm = `${m[1]}.${m[2]}`
  } catch {
    // keep 1.0
  }
  let count = "0"
  try {
    count = execFileSync("git", ["rev-list", "--count", "HEAD"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      windowsHide: true,
      timeout: 5000,
    }).trim()
  } catch {
    // not a git folder
  }
  return `${mm}.${/^\d+$/.test(count) ? count : "0"}-source`
}
