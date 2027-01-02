import { z } from "zod"
import { EscalationRequest } from "./contracts.js"

/**
 * The WebSocket API between the Host and the desktop UI. Commands are what the UI may ask for, events are
 * what the Host tells the UI. Every command is validated here at the edge: a mode other than default or plan
 * cannot even be expressed (invariant 3), and the phone's limited powers are enforced in the broker.
 */

const Id = z.string().min(1).max(200)
const Mode = z.enum(["default", "acceptEdits", "plan", "auto"])
export const Effort = z.enum(["low", "medium", "high", "xhigh", "max"])
export type Effort = z.infer<typeof Effort>
/** The one effort scale, least first (B18). Every provider's own setting is mapped onto it, or it has none. */
export const EFFORT_ORDER = Effort.options
/** The effort to use: the one asked for, no higher than the cap (when there is one). */
export function capEffort(e: Effort | undefined, cap: Effort | undefined): Effort | undefined {
  if (!cap) return e
  if (!e) return undefined
  return EFFORT_ORDER.indexOf(e) > EFFORT_ORDER.indexOf(cap) ? cap : e
}
/** Whether an effort is above the cap. */
export const aboveCap = (e: Effort, cap: Effort | undefined): boolean =>
  cap !== undefined && EFFORT_ORDER.indexOf(e) > EFFORT_ORDER.indexOf(cap)
/**
 * How much of this computer a session may use, least first (owner: five levels). Low, Medium and High keep the
 * meaning they had when there were three, so a level saved by an older version means the same.
 */
export const RESOURCE_LEVELS = ["lowest", "low", "medium", "higher", "high"] as const
export const ResourceLevel = z.enum(RESOURCE_LEVELS)
export type ResourceLevel = z.infer<typeof ResourceLevel>
const Message = z.string().max(500)

/**
 * C-013: a remembered rule's limits, chosen on the card. days: how long it lasts (null: until you remove it);
 * anywhere: every folder rather than this session's; maxUses: how many calls it may allow.
 */
export const RememberFor = z.object({
  /** D-015: the site typed to confirm remembering a whole site. */
  confirmScope: z.string().max(260).optional(),
  days: z.number().int().min(1).max(365).nullable().optional(),
  anywhere: z.boolean().optional(),
  maxUses: z.number().int().min(1).max(10_000).optional(),
})
export type RememberFor = z.infer<typeof RememberFor>

export const ClientCommand = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("create_session"),
    cwd: z.string().min(1).max(4096),
    /** The account to run it on; the main one when absent. */
    account: z.string().max(20).optional(),
    model: z.string().min(1).max(200).optional(),
    mode: Mode.optional(),
    effort: Effort.optional(),
    /** Extreme approval for this session: what would ask you is approved, audited and told to the phone. */
    extreme: z.boolean().optional(),
    /** O36: Extreme max approval rather than Rules-based. Older Hosts ignore it. */
    extremeMax: z.boolean().optional(),
    resume: Id.optional(),
    fork: z.boolean().optional(),
    /** A new project: cwd is a folder in the projects folder that must be new, so a number is added if it is taken. */
    freshFolder: z.boolean().optional(),
    /** A chat rather than a coding session: the Host gives it a folder of its own and ignores cwd. */
    kind: z.enum(["code", "chat"]).optional(),
    /** The first thing said in a chat, which names its folder. */
    title: z.string().max(2000).optional(),
    /** A chat project: its instructions and knowledge files go with this chat. */
    chatProject: z.string().max(60).optional(),
    /** Instructions for this one session, added to the global and project ones. */
    instructions: z.string().max(8000).optional(),
    /** A research chat (W1-10): Claude plans its questions, searches, reads the best sources and cites each claim. */
    research: z.boolean().optional(),
    /** Ask about code (owner, 6 Nov): the code session this chat is about, by its id. Chats only. */
    about: z.string().max(100).optional(),
    /** A chat with a model on this computer instead of Claude (ADR 0011), by the name you allowed. */
    localModel: z
      .string()
      .regex(/^[\w.:/-]{1,100}$/)
      .optional(),
    /** With resume and fork: carry on from this message of the conversation (Retry and Edit). */
    resumeAt: z.string().max(100).optional(),
    /** The session this one replaces in its pane (Retry and Edit), so Chat keeps both as branches. */
    replaces: Id.optional(),
    /** Start in a new git worktree of the repository cwd is in (B10), from a branch, tag or commit. */
    worktree: z
      .object({
        base: z.string().max(100).optional(),
        /** T-086: what the work is, to name the branch. Older Hosts ignore it. */
        about: z.string().max(300).optional(),
      })
      .optional(),
  }),
  z.object({ type: z.literal("close_session"), sessionId: Id }),
  /** C-004: how committed this computer's memory is, the point in Settings, and the idle sessions that could be suspended. */
  z.object({ type: z.literal("memory_status") }),
  /** D-002: the session's project's sealed held-out checks: how many, the names (desktop only), and changes to them. */
  z.object({ type: z.literal("heldout_list"), sessionId: Id }),
  /** D-007: the session's project's locked tests; locking and unlocking one; accepting ones changed outside Codehouse. */
  z.object({ type: z.literal("locks_state"), sessionId: Id }),
  /** D-025: a dead-man timer for an Extreme session, in minutes, or off. */
  z.object({ type: z.literal("set_deadman"), sessionId: Id, minutes: z.number().int().min(1).max(240).nullable() }),
  /** D-008: pins a counterexample as a locked regression test, or puts it away. */
  z.object({ type: z.literal("pin_counterexample"), sessionId: Id, id: z.string().max(40) }),
  z.object({ type: z.literal("dismiss_counterexample"), sessionId: Id, id: z.string().max(40) }),
  z.object({ type: z.literal("lock_test"), sessionId: Id, path: z.string().min(1).max(1000) }),
  z.object({ type: z.literal("unlock_test"), sessionId: Id, path: z.string().min(1).max(1000) }),
  z.object({ type: z.literal("locks_accept"), cwd: z.string().min(1).max(1000) }),
  z.object({ type: z.literal("instructions_state"), cwd: z.string().min(1).max(1000) }),
  z.object({ type: z.literal("instructions_approve"), cwd: z.string().min(1).max(1000) }),
  z.object({ type: z.literal("lessons_list"), cwd: z.string().min(1).max(1000) }),
  z.object({ type: z.literal("lesson_add"), cwd: z.string().min(1).max(1000), key: z.string().min(1).max(200) }),
  z.object({
    type: z.literal("heldout_add"),
    sessionId: Id,
    name: z.string().min(1).max(120),
    content: z.string().max(1_000_000),
  }),
  z.object({ type: z.literal("heldout_remove"), sessionId: Id, name: z.string().min(1).max(120) }),
  z.object({ type: z.literal("heldout_command"), sessionId: Id, command: z.string().min(1).max(500) }),
  /** D-002: runs them now; the counts reach the session, the detail only this desktop. */
  z.object({ type: z.literal("heldout_run"), sessionId: Id }),
  /** C-004: suspends an idle session to free memory; Start again brings it back. */
  z.object({ type: z.literal("suspend_session"), sessionId: Id }),
  /** New chat or the quick prompt is open: have a chat ready for the first message (the warm chat). */
  z.object({ type: z.literal("warm_chat") }),
  z.object({ type: z.literal("prompt"), sessionId: Id, text: z.string().min(1).max(100_000) }),
  /** G18: a message you send to another session from this one's prompt box (/tell), recorded by who sent it where. */
  z.object({
    type: z.literal("tell"),
    from: Id,
    to: Id,
    text: z.string().min(1).max(100_000),
  }),
  /** G16: you dismissed a finding on a review card; recorded before it goes from the card. */
  z.object({
    type: z.literal("review_dismiss"),
    sessionId: Id,
    file: z.string().min(1).max(300),
    summary: z.string().min(1).max(500),
  }),
  z.object({ type: z.literal("interrupt"), sessionId: Id }),
  // E-048: tell me once when this session's turn ends.
  z.object({ type: z.literal("watch_session"), sessionId: Id, on: z.boolean() }),
  /** Stops the turn and every background task now. */
  z.object({ type: z.literal("stop_session"), sessionId: Id }),
  /** Ends the Claude process at once and starts it again on the same conversation, under the same id. */
  z.object({ type: z.literal("force_stop"), sessionId: Id }),
  /** Starts a session again that Codehouse paused at the plan limit, before the limit resets. */
  z.object({ type: z.literal("resume_session"), sessionId: Id }),
  /** Owner, 17 Dec: starts a closed (ended) session again on the same conversation, under the same id. */
  z.object({ type: z.literal("reopen_session"), sessionId: Id }),
  /** Owner, 5 Nov: limit protection off for this session for so many minutes (at most a day), or null for on again. */
  z.object({
    type: z.literal("set_limit_protection"),
    sessionId: Id,
    offMinutes: z.number().int().min(1).max(1440).nullable(),
  }),
  /**
   * Owner, 9 Nov: bypass the limits in Settings for this session for so many minutes, up to so much spending, or both
   * (whichever runs out first), or end the bypass with neither. Desktop only.
   */
  z.object({
    type: z.literal("set_limit_bypass"),
    sessionId: Id,
    minutes: z.number().int().min(1).max(1440).optional(),
    maxUsd: z.number().positive().max(1000).optional(),
    end: z.boolean().optional(),
  }),
  /** How much of this computer a session may use: Low, Medium or High. */
  z.object({
    type: z.literal("set_resources"),
    sessionId: Id,
    level: ResourceLevel,
  }),
  z.object({ type: z.literal("set_mode"), sessionId: Id, mode: Mode }),
  z.object({ type: z.literal("set_effort"), sessionId: Id, effort: Effort }),
  /** /add-dir: a folder for this coding session, from the desktop; it starts again on the same conversation with it. */
  z.object({ type: z.literal("add_dir"), sessionId: Id, dir: z.string().min(1).max(4096) }),
  /** /loop: repeat a prompt in this session every so often, up to max times; without a prompt, stop repeating. */
  z.object({
    type: z.literal("set_repeat"),
    sessionId: Id,
    prompt: z.string().min(1).max(8000).optional(),
    everySeconds: z.number().int().min(60).max(86_400).optional(),
    max: z.number().int().min(1).max(100).optional(),
  }),
  /** Fast mode for this session (/fast). Older Hosts refuse it as an unknown command. */
  z.object({ type: z.literal("set_fast"), sessionId: Id, on: z.boolean() }),
  z.object({ type: z.literal("set_extreme"), sessionId: Id, on: z.boolean(), max: z.boolean().optional() }),
  z.object({
    type: z.literal("set_model"),
    sessionId: Id,
    model: z.string().min(1).max(200).optional(),
  }),
  /**
   * Owner, 13 Nov: allow every call of a tool for the rest of the session (WebFetch, WebSearch), from the desktop card,
   * and the ones of it waiting now. The desktop only: never the phone or a push channel (invariant 11).
   */
  z.object({ type: z.literal("grant_tool"), sessionId: Id, tool: z.enum(["WebFetch", "WebSearch"]) }),
  /**
   * O59: what secret-in-commit held in each repository (never a value); allowing one held finding once there (the next
   * commit or push that finds exactly it, audited); and clearing a repository's. The desktop only, as a grant is.
   */
  z.object({ type: z.literal("secret_holds") }),
  z.object({
    type: z.literal("secret_allow_once"),
    repo: z.string().min(1).max(1000),
    kind: z.string().min(1).max(120),
    file: z.string().max(1000),
    line: z.number().int().positive().optional(),
  }),
  z.object({ type: z.literal("secret_holds_clear"), repo: z.string().min(1).max(1000) }),
  z.object({
    type: z.literal("approve"),
    requestId: Id,
    message: Message.optional(),
    updatedInput: z.record(z.string(), z.unknown()).optional(),
    remember: z.boolean().optional(),
    /** C-013: how the remembered rule is limited. Absent: 30 days, in the session's folder, any number of uses. */
    rememberFor: RememberFor.optional(),
    /** D-021: how long the card had been on the screen, and whether the full card was open (not a row of the queue). */
    shownMs: z.number().int().min(0).max(86_400_000).optional(),
    opened: z.boolean().optional(),
    /** D-021: the second, deliberate approval the friction asked for. */
    deliberate: z.boolean().optional(),
    /**
     * Owner, 13 Nov ("Typing allow once still doesnt allow it"): a Severe request confirmed by typing allow on the
     * desktop card. That is a deliberate approval already, so the rubber-stamp friction does not ask again.
     */
    typed: z.boolean().optional(),
  }),
  z.object({ type: z.literal("deny"), requestId: Id, message: Message.optional() }),
  z.object({
    type: z.literal("answer"),
    requestId: Id,
    answers: z.record(z.string(), z.string().min(1).max(4000)),
  }),
  z.object({ type: z.literal("remember_preview"), requestId: Id }),
  /** Your own command in the session's folder, from the terminal pane. Desktop only; not checked by the Approver. */
  z.object({
    type: z.literal("term_run"),
    sessionId: Id,
    command: z.string().min(1).max(8000),
  }),
  z.object({ type: z.literal("term_stop"), sessionId: Id }),
  z.object({ type: z.literal("term_history"), sessionId: Id }),
  z.object({ type: z.literal("term_clear"), sessionId: Id }),
  /** Restart Codehouse, after a setting that needs it. The window app does it; elsewhere the reply says it cannot. */
  z.object({ type: z.literal("restart") }),
  z.object({ type: z.literal("kill") }),
  z.object({ type: z.literal("rearm") }),
  z.object({
    type: z.literal("checkpoint_list"),
    cwd: z.string().min(1).max(4096),
    sessionId: Id.optional(),
  }),
  z.object({
    type: z.literal("checkpoint_preview"),
    cwd: z.string().min(1).max(4096),
    ref: z.string().min(1).max(500),
  }),
  /** T-042: Edit from here puts the session's files back as they were at one of its own checkpoints, recorded first. */
  z.object({ type: z.literal("edit_revert"), sessionId: Id, ref: z.string().min(1).max(500) }),
  z.object({
    type: z.literal("checkpoint_restore"),
    cwd: z.string().min(1).max(4096),
    ref: z.string().min(1).max(500),
    sessionId: Id,
    confirm: z.boolean(),
  }),
  /** What changed since a checkpoint of this session (its first, unless one is named), file by file. */
  z.object({
    type: z.literal("changes"),
    sessionId: Id,
    ref: z.string().min(1).max(500).optional(),
  }),
  /** D-039: for each requirement the change edits, the code, tests and ADRs linked to it. Read only. */
  z.object({ type: z.literal("requirement_impact"), sessionId: Id, ref: z.string().min(1).max(500).optional() }),
  /** D-038: the session's decisions (questions answered, plans approved) drafted as ADRs in MADR format. Read only. */
  z.object({ type: z.literal("adr_drafts"), sessionId: Id }),
  /** D-038: you accepted an ADR draft (as you edited it): the Host writes it into the project's docs/adr. */
  z.object({ type: z.literal("adr_write"), sessionId: Id, file: z.string().min(1).max(300), text: z.string().min(1).max(100_000) }),
  /** D-050: draft STRIDE entries for what the change adds (routes, data stores, connections, listeners, dependencies). */
  z.object({ type: z.literal("threat_delta"), sessionId: Id, ref: z.string().min(1).max(500).optional() }),
  /** D-042, D-043: the project's architecture as it is, its C4 diagrams in Mermaid, and drift since you approved it. */
  z.object({ type: z.literal("architecture"), sessionId: Id }),
  /** D-048: the project's architecture review pack, arc42 in Markdown, with its gaps. Read only. */
  z.object({ type: z.literal("arc42"), sessionId: Id }),
  /** D-043: you approve the architecture as it is now; drift is measured from here. */
  z.object({ type: z.literal("architecture_approve"), sessionId: Id }),
  /** D-036: tests first: Claude writes tests for these criteria; only test files change until you approve them. */
  z.object({ type: z.literal("tests_first"), sessionId: Id, criteria: z.string().max(8000) }),
  /** D-036: you approve the tests the session wrote: they are locked and the implementation may start. */
  z.object({ type: z.literal("tests_first_approve"), sessionId: Id }),
  /** D-037: you checked an assumption Claude declared, and it holds. */
  z.object({ type: z.literal("assumption_verify"), sessionId: Id, id: z.string().min(1).max(100) }),
  /** D-033: the project's requirements, traced to commits, tests and evidence, with the gaps. Read only. */
  z.object({ type: z.literal("requirements"), sessionId: Id }),
  /** D-034, D-035: the change against the approved plan and the requirements: files outside the plan, untraced hunks. */
  z.object({ type: z.literal("scope"), sessionId: Id, ref: z.string().min(1).max(500).optional() }),
  /** D-028: where a changed file's hunks came from: the edit that made each and what was read before it. Read only. */
  z.object({ type: z.literal("provenance_graph"), sessionId: Id, file: z.string().min(1).max(4096).optional(), ref: z.string().min(1).max(500).optional() }),
  /** D-066: captures what a changed file did before the change, from the checkpoint, in a sandbox. */
  z.object({ type: z.literal("characterise"), sessionId: Id, file: z.string().min(1).max(4096), ref: z.string().min(1).max(500).optional() }),
  /** D-006: replays a file's captured inputs against it as it is now and lists what changed. */
  z.object({ type: z.literal("behaviour_diff"), sessionId: Id, file: z.string().min(1).max(4096) }),
  /** D-005: starts a task to write a test that kills a surviving mutant, scoped to test files. */
  z.object({
    type: z.literal("mutant_task"),
    sessionId: Id,
    survivor: z.object({ file: z.string().min(1).max(4096), line: z.number().int().min(1), original: z.string().max(4000), mutated: z.string().max(4000) }),
  }),
  /** D-004: tests the tests: the change's new lines mutated one at a time in a sandbox copy, the project's tests run on each. */
  z.object({
    type: z.literal("mutation_run"),
    sessionId: Id,
    ref: z.string().min(1).max(500).optional(),
  }),
  /** E-029: what this session left running, with its ports; and stopping one, only when you confirm. */
  z.object({ type: z.literal("session_processes"), sessionId: Id }),
  /** E-049: Codehouse's own jobs waiting for memory or CPU, and why. */
  z.object({ type: z.literal("scheduler_status") }),
  /** E-050: the files, ports and named resources each session holds. */
  z.object({ type: z.literal("locks_list") }),
  /** E-055: ask the session for a handover note now. */
  z.object({ type: z.literal("handover_ask"), sessionId: Id }),
  /** E-053: the project's playbooks: list them, start one, or verify its checklist against the change. */
  /** E-048: an evidence gate checked now for a session. */
  /** E-046: the project's roles, or a role's session started in its own worktree with a task (and a result schema). */
  /** E-047: the project's workflows (validated), a dry run, a start, an approval, or the runs. */
  /** E-054: queue the night's tasks (now or at a time), or read the morning report. */
  z.object({
    type: z.literal("night"),
    step: z.enum(["start", "report"]),
    budgetUsd: z.number().min(0.5).max(500).optional(),
    at: z.string().regex(/^\d\d:\d\d$/).optional(),
    tasks: z.array(z.object({ id: z.string().regex(/^[\w-]{1,40}$/), prompt: z.string().min(1).max(20_000), folder: z.string().min(1).max(500), dependsOn: z.array(z.string().max(40)).max(20).optional(), budgetUsd: z.number().min(0.1).max(500).optional(), extreme: z.boolean().optional() })).max(30).optional(),
  }),
  /** E-062: ask the session to break an epic into stories, or write its stories into the requirement ledger. */
  /** E-056: work item ids linked to this session, its commits, evidence packs and stories; or their export. */
  /** E-057: the definition of done for this session, or an item ticked or unticked by hand. */
  /** E-058: the release readiness report for the project's change. */
  /** E-070: the project's third-party notices; written to THIRD-PARTY-NOTICES.txt at its root when asked. */
  z.object({ type: z.literal("third_party_notices"), sessionId: Id, write: z.boolean().optional() }),
  /** E-088: this morning's plan, by urgency. */
  z.object({ type: z.literal("daily_plan") }),
  /** E-079: who should review the session's change, from the history of the files it touches. */
  z.object({ type: z.literal("reviewers"), sessionId: Id }),
  /** E-078: every grant and exception, with reminders before a grant ends. */
  z.object({ type: z.literal("exceptions_register") }),
  /** E-077: a signed handover pack across your projects, and checking one you were given. */
  z.object({ type: z.literal("handover_pack"), by: z.string().min(1).max(120), note: z.string().max(4000) }),
  z.object({ type: z.literal("handover_open"), signed: z.unknown() }),
  /** E-076: the project's pattern cards; saved to .codehouse/patterns.md when asked. */
  z.object({ type: z.literal("pattern_cards"), sessionId: Id, save: z.boolean().optional() }),
  /** E-072: a tutor session on this one's project, about what you want to learn. */
  z.object({ type: z.literal("tutor_start"), sessionId: Id, topic: z.string().max(500) }),
  /** E-071: your explanation of the change, compared with the change. */
  z.object({ type: z.literal("teach_back"), sessionId: Id, explanation: z.string().min(1).max(4000) }),
  /** E-073: the skill growth record and its suggested topics; deleting it is yours. */
  z.object({ type: z.literal("skills") }),
  z.object({ type: z.literal("skills_delete") }),
  /** E-092: the industry packs; signing after your review and installing happen on the desktop only. */
  z.object({ type: z.literal("industry_packs") }),
  z.object({ type: z.literal("industry_pack_sign"), id: z.string().regex(/^ind-[a-z0-9-]+$/), by: z.string().min(1).max(120), note: z.string().min(1).max(2000) }),
  z.object({ type: z.literal("industry_pack_install"), id: z.string().regex(/^ind-[a-z0-9-]+$/) }),
  /** E-084: the calls from an entry point (file#function or file#Class.method), as a sequence diagram. */
  z.object({ type: z.literal("sequence_diagram"), sessionId: Id, entry: z.string().min(3).max(400), depth: z.number().int().min(1).max(8).optional() }),
  /** E-082: a meeting transcript in the project, read into decisions, actions and stories; written to the backlog when asked. */
  z.object({ type: z.literal("meeting_notes"), sessionId: Id, file: z.string().min(1).max(400), write: z.boolean().optional() }),
  /** E-066: how long the project's things are kept, and the legal holds; a hold is placed and released on the desktop only. */
  z.object({ type: z.literal("retention_status"), sessionId: Id }),
  z.object({ type: z.literal("legal_hold_place"), sessionId: Id, reason: z.string().min(1).max(500), all: z.boolean().optional() }),
  z.object({ type: z.literal("legal_hold_release"), sessionId: Id, holdId: z.string().min(1).max(40) }),
  /** E-068: the data residency statement of the session's project, for a period (YYYY-MM-DD, both included). */
  z.object({ type: z.literal("residency_statement"), sessionId: Id, from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
  /** E-069: the AI system register, of the session's project or of all of them. */
  z.object({ type: z.literal("ai_register"), sessionId: Id, all: z.boolean().optional() }),
  /** E-090: the energy and carbon estimate of the session's project (or all), and its figures. */
  z.object({ type: z.literal("energy_estimate"), sessionId: Id, all: z.boolean().optional() }),
  z.object({ type: z.literal("energy_figures"), deviceWatts: z.number().positive().max(2000).nullable(), modelWhPer1kTokens: z.number().min(0).max(1000).nullable(), gridGramsPerKwh: z.number().min(0).max(2000).nullable() }),
  /** E-063: you are working in this session now (the window sends it at most every half minute). */
  z.object({ type: z.literal("effort_active"), sessionId: Id }),
  /** E-063: the effort and billing log as CSV, of the session's project or of all of them. */
  z.object({ type: z.literal("effort_export"), sessionId: Id, all: z.boolean().optional() }),
  z.object({ type: z.literal("effort_delete"), sessionId: Id, all: z.boolean().optional() }),
  /** E-060: prove the project's change can be backed out, in a scratch worktree. */
  z.object({ type: z.literal("backout_check"), sessionId: Id }),
  /** E-059: an ITIL change record and CAB pack drafted from the evidence. */
  z.object({ type: z.literal("change_record"), sessionId: Id, candidate: z.string().max(120).optional(), schedule: z.string().max(300).optional() }),
  z.object({ type: z.literal("release_readiness"), sessionId: Id, candidate: z.string().max(120).optional() }),
  z.object({ type: z.literal("dod"), sessionId: Id, step: z.enum(["status", "tick", "untick"]), item: z.string().max(300).optional() }),
  z.object({ type: z.literal("work_items"), sessionId: Id, step: z.enum(["scan", "export"]), format: z.enum(["csv", "json"]).optional() }),
  z.object({ type: z.literal("epic"), sessionId: Id, step: z.enum(["ask", "write"]), epic: z.string().min(1).max(200), brief: z.string().max(40_000).optional() }),
  z.object({ type: z.literal("workflow"), sessionId: Id, step: z.enum(["list", "dry", "start", "approve", "runs"]), id: z.string().max(120).optional(), task: z.string().max(20_000).optional(), runId: z.string().max(40).optional() }),
  z.object({ type: z.literal("team"), sessionId: Id, step: z.enum(["list", "start"]), role: z.string().max(40).optional(), task: z.string().max(20_000).optional(), resultSchema: z.string().max(20_000).optional() }),
  z.object({ type: z.literal("gate_check"), sessionId: Id, gate: z.unknown() }),
  z.object({ type: z.literal("playbooks"), sessionId: Id, step: z.enum(["list", "start", "verify"]), id: z.string().max(120).optional() }),
  z.object({ type: z.literal("stop_process"), sessionId: Id, pid: z.number().int().min(1), confirm: z.boolean() }),
  /** D-084: a second model tries to break this session's change, in a worktree of its own. */
  z.object({ type: z.literal("adversary_start"), sessionId: Id }),
  /** D-079: ask Claude to write a codebase tour of a topic, in the format the tours read. */
  z.object({ type: z.literal("tour_ask"), sessionId: Id, topic: z.string().min(1).max(200) }),
  /** D-094: the remote endpoints this session's processes reached, signed with this computer's key. */
  z.object({ type: z.literal("egress_report"), sessionId: Id }),
  /** E-012: the database schema at the last commit against the working folder, as an ER diff in the session's artifacts. */
  z.object({ type: z.literal("schema_diff"), sessionId: Id }),
  /** E-013: the project's migrations up, down and up again against a throwaway database. */
  z.object({ type: z.literal("migration_rehearse"), sessionId: Id }),
  /** E-014: the queries the change adds, explained in a throwaway database built from the migrations. */
  z.object({ type: z.literal("query_plan"), sessionId: Id }),
  /** E-015: real-looking personal data in the project's fixtures, and seed rows made from its schema when asked. */
  /** E-019: a price sheet and its signature, kept only when they verify against the key in the managed folder. */
  z.object({ type: z.literal("price_sheet_import"), sheet: z.string().max(20_000_000), signature: z.string().max(2000) }),
  /** E-022: the project's Terraform, Bicep, ARM and CloudFormation checked for misconfigurations, in process. */
  z.object({ type: z.literal("iac_check"), sessionId: Id }),
  /** E-031: each operation of an OpenAPI spec in the project sent to the app on this computer, and its answers checked. */
  /** E-032: MSW handlers, WireMock mappings and a Prism command made from an OpenAPI spec in the project, to copy. */
  /** E-035: an OpenAPI spec in the project checked for API security gaps. */
  /** E-036: each generated API client made again with the project's own tool, and compared with the committed one. */
  z.object({ type: z.literal("client_drift"), sessionId: Id }),
  /** E-038: the project's log lines (Codehouse's commands and the files in .codehouse/logs.yml), searched. */
  /** E-039: the errors in the project's log lines, grouped by signature, each with a fix task. */
  z.object({ type: z.literal("log_errors"), sessionId: Id }),
  /** E-040: the project's traces, one trace's span tree, or a new token for the project (shown once). */
  z.object({ type: z.literal("traces_list"), sessionId: Id }),
  /** E-041: a command run once with Node's CPU profiler, its top functions and a flame graph. */
  z.object({ type: z.literal("profile_run"), sessionId: Id, command: z.string().min(1).max(2000) }),
  /** E-042: a command run once with heap snapshots taken while it works, and what kept growing. */
  /** E-043: ask Claude for a reproduction test, confirm it fails before the fix, then that it passes after (it is locked). */
  z.object({ type: z.literal("repro"), sessionId: Id, step: z.enum(["ask", "before", "after", "list"]), bug: z.string().max(4000).optional(), file: z.string().max(500).optional(), command: z.string().max(2000).optional() }),
  /** E-044: git bisect between two commits with a check command, in a scratch worktree. */
  z.object({ type: z.literal("bisect"), sessionId: Id, good: z.string().min(1).max(200), bad: z.string().min(1).max(200), check: z.string().min(1).max(2000) }),
  z.object({ type: z.literal("leak_check"), sessionId: Id, command: z.string().min(1).max(2000) }),
  /** E-045: the crashes the project left (reports, .NET output, crash codes), or one run with crash reports on. */
  z.object({ type: z.literal("crash_summary"), sessionId: Id, command: z.string().min(1).max(2000).optional(), dump: z.string().max(500).optional() }),
  z.object({ type: z.literal("trace_tree"), sessionId: Id, traceId: z.string().regex(/^[0-9a-f]{32}$/) }),
  z.object({ type: z.literal("trace_token"), sessionId: Id }),
  z.object({
    type: z.literal("logs_query"),
    sessionId: Id,
    text: z.string().max(200).optional(),
    level: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).optional(),
    since: z.string().max(40).optional(),
    limit: z.number().int().min(1).max(2000).optional(),
  }),
  z.object({ type: z.literal("api_lint"), sessionId: Id, spec: z.string().max(500) }),
  z.object({ type: z.literal("mock_defs"), sessionId: Id, spec: z.string().max(500) }),
  z.object({ type: z.literal("contract_probe"), sessionId: Id, spec: z.string().max(500), base: z.string().max(300).optional() }),
  z.object({ type: z.literal("test_data"), sessionId: Id, generate: z.boolean().optional(), rows: z.number().int().min(1).max(500).optional() }),
  /** D-080: the project's ADRs, glossary and instructions as a signed pack, and importing one signed by a trusted key. */
  z.object({ type: z.literal("knowledge_export"), sessionId: Id }),
  z.object({ type: z.literal("knowledge_import"), sessionId: Id, pack: z.object({ pack: z.string().max(20_000_000), signature: z.string().max(400), publicKey: z.string().max(2000) }) }),
  /** D-071: one pack for a change's dependency upgrades: tests after it, the SBOM delta, and the admission checks. */
  z.object({ type: z.literal("upgrade_pack"), sessionId: Id, ref: z.string().min(1).max(500).optional() }),
  /** D-070: what in the project's PowerShell scripts will not run, or runs differently, in PowerShell 7. */
  z.object({ type: z.literal("pwsh_modernise"), sessionId: Id }),
  /** D-067: a migration planned in waves from a folder's imports, and each wave's evidence (capture before, compare after). */
  z.object({ type: z.literal("migration_plan"), sessionId: Id, folder: z.string().max(300), goal: z.string().min(1).max(300) }),
  z.object({
    type: z.literal("migration_wave"),
    sessionId: Id,
    planId: z.string().regex(/^[0-9a-f]{12}$/),
    wave: z.number().int().min(1).max(300),
    step: z.enum(["capture", "compare", "ask"]),
  }),
  /** D-012: a time-boxed fuzz pass of the changed files' parsing functions; findings are offered to pin. */
  z.object({
    type: z.literal("fuzz_run"),
    sessionId: Id,
    ref: z.string().min(1).max(500).optional(),
    seed: z.number().int().min(0).max(2 ** 31).optional(),
  }),
  /** D-003: gathers the change since the checkpoint (the first, by default) into an evidence pack, kept and recorded. */
  z.object({
    type: z.literal("evidence_build"),
    sessionId: Id,
    ref: z.string().min(1).max(500).optional(),
  }),
  /** D-062: what the local analysis finds on the lines changed since the checkpoint. Read only. */
  z.object({
    type: z.literal("change_findings"),
    sessionId: Id,
    ref: z.string().min(1).max(500).optional(),
  }),
  /** D-056: what the changes since the checkpoint do to the dependencies, as a CycloneDX 1.6 document. Read only. */
  z.object({
    type: z.literal("change_sbom"),
    sessionId: Id,
    ref: z.string().min(1).max(500).optional(),
  }),
  /** One changed file as it was at the checkpoint and as it is now, for the side-by-side diff (B11). Read only. */
  z.object({
    type: z.literal("change_versions"),
    sessionId: Id,
    ref: z.string().min(1).max(500),
    path: z.string().min(1).max(4096),
  }),
  /** E-038: a changed image before and after, as data addresses for <img>. */
  z.object({
    type: z.literal("change_images"),
    sessionId: Id,
    ref: z.string().min(1).max(500),
    path: z.string().min(1).max(4096),
  }),
  /** Puts these files back as they were at the checkpoint, after a safety checkpoint. */
  z.object({
    type: z.literal("undo_files"),
    sessionId: Id,
    ref: z.string().min(1).max(500),
    paths: z.array(z.string().min(1).max(4096)).min(1).max(500),
    confirm: z.boolean(),
  }),
  /** Puts back one change in a file (B12), against the version shown, after a safety checkpoint. */
  z.object({
    type: z.literal("undo_change"),
    sessionId: Id,
    ref: z.string().min(1).max(500),
    path: z.string().min(1).max(4096),
    hunk: z.number().int().min(0).max(100_000),
    afterHash: z.string().regex(/^[0-9a-f]{64}$/),
    confirm: z.boolean(),
  }),
  /** account: an added account's sessions, not the main one's. Older Hosts ignore it. */
  z.object({ type: z.literal("list_history"), dir: z.string().min(1).max(4096).optional(), account: z.string().max(20).optional() }),
  /** Your title (null removes it), pin or archive for a session, by its Claude Code id. */
  z.object({
    type: z.literal("session_meta"),
    sdkSessionId: z.string().min(1).max(200),
    title: z.string().max(120).nullable().optional(),
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
    /** The project to group it under in the sidebar; null takes it out of one. */
    group: z.string().min(1).max(60).nullable().optional(),
    /** Its folder, for a past session, so the title can be written into its transcript. */
    cwd: z.string().min(1).max(4096).optional(),
  }),
  /** B21: a chat carried on with another model you allow; recorded before the new chat starts. */
  z.object({
    type: z.literal("fallback_used"),
    from: Id,
    model: z.string().min(1).max(100),
  }),
  /** B25: the check to carry on until it passes, or null for none. */
  z.object({
    type: z.literal("set_goal"),
    sessionId: Id,
    check: z.string().min(1).max(300).nullable(),
  }),
  /** D-023: the scope lease (paths and command families used by itself in Auto and Accept edits), or null paths for none. */
  z.object({
    type: z.literal("set_lease"),
    sessionId: Id,
    paths: z.array(z.string().max(200)).max(50).nullable(),
    commands: z.array(z.string().max(40)).max(50).nullable().optional(),
  }),
  /** B22: of chats started side by side with the same message, the one you kept; recorded, the rest are closed. */
  z.object({
    type: z.literal("compare_chosen"),
    kept: Id,
    others: z.array(Id).min(1).max(3),
  }),
  /** What was said in a past session, for export. */
  z.object({
    type: z.literal("history_messages"),
    sdkSessionId: z.string().min(1).max(200),
    cwd: z.string().min(1).max(4096).optional(),
    /** The whole conversation from its start, for an export (W1-13), not the first page. */
    all: z.boolean().optional(),
    /**
     * Owner, 27 Dec: "Frequently when I open CNW it doesn't show any conversation history. And it can take 1-2 mins."
     * Through Neighbourhood Watch: only the latest messages, and each tool's output cut to this many characters. A Host
     * from before reads them as it did and sends the whole.
     */
    recent: z.number().int().min(1).max(5000).optional(),
    trim: z.number().int().min(200).max(100_000).optional(),
    /**
     * N33 (owner FI-108): a page from the end, with a cursor for the page before. The reply is { messages, cursor? }
     * rather than the array; a Host from before reads the rest of the command as it did and sends the array.
     */
    page: z.object({ limit: z.number().int().min(1).max(500), cursor: z.string().min(1).max(2000).optional() }).optional(),
  }),
  /**
   * N35 (Everworld R-450): the founder's break-glass: typing into an HQ-managed session for 15 minutes, from the
   * desktop only, with the word UNLOCK typed to confirm; audited, and it locks again by itself.
   */
  z.object({ type: z.literal("hq_unlock"), sessionId: z.string().min(1).max(200), confirm: z.literal("UNLOCK") }),
  /** Past sessions whose words contain the query. */
  z.object({ type: z.literal("search_history"), query: z.string().min(2).max(200), account: z.string().max(20).optional() }),
  /** How full a session's context is. */
  z.object({ type: z.literal("context_usage"), sessionId: Id }),
  z.object({ type: z.literal("stop_task"), sessionId: Id, taskId: z.string().min(1).max(200) }),
  /** #: a note into the project's CLAUDE.md, under Notes from you, through D-059. Recorded first. */
  z.object({ type: z.literal("memory_note_add"), sessionId: Id, note: z.string().min(1).max(600) }),
  /** /memory: the project's CLAUDE.md and Claude Code's own memory for it, redacted. Read only. */
  z.object({ type: z.literal("memory_read"), sessionId: Id }),
  /** /agents: the subagents this session's project and account have, read from their files. Read only. */
  z.object({ type: z.literal("agents_list"), sessionId: Id }),
  /** /agents: a new subagent for the project, from the desktop; it never carries a permission mode. Recorded first. */
  z.object({
    type: z.literal("agent_create"),
    sessionId: Id,
    name: z.string().min(1).max(41),
    description: z.string().min(1).max(500),
    prompt: z.string().min(1).max(20_000),
    tools: z.array(z.string().min(1).max(80)).max(50).optional(),
    model: z.string().min(1).max(80).optional(),
  }),
  /** /tasks: the end of a finished shell or Monitor task's output, redacted. Read only. */
  z.object({ type: z.literal("task_output"), sessionId: Id, taskId: z.string().min(1).max(200) }),
  /** O21: the computer, repository and branch, and the connectors of a session, for its details panel. */
  z.object({ type: z.literal("session_details"), sessionId: Id }),
  /** Summarise the older conversation: now between turns, or straight after the running one. */
  z.object({ type: z.literal("compact"), sessionId: Id }),
  z.object({ type: z.literal("refresh_account"), account: z.string().max(20).optional() }),
  z.object({
    type: z.literal("signin_start"),
    method: z.enum(["claudeai", "sso"]),
    account: z.string().max(20).optional(),
  }),
  z.object({ type: z.literal("signin_status"), account: z.string().max(20).optional() }),
  z.object({ type: z.literal("signin_cancel"), account: z.string().max(20).optional() }),
  /** Several accounts at once: add one, confirm the organisation it reports, remove it, sign it in privately. */
  z.object({ type: z.literal("account_add"), label: z.string().max(60) }),
  z.object({ type: z.literal("account_confirm_org"), account: z.string().max(20) }),
  z.object({ type: z.literal("account_remove"), account: z.string().max(20) }),
  z.object({ type: z.literal("account_private_window"), account: z.string().max(20) }),
])
export type ClientCommand = z.infer<typeof ClientCommand>

/** A command may carry a correlation id, echoed in the reply. */
export const ClientMessage = z.object({ cmdId: Id.optional(), command: ClientCommand })
export type ClientMessage = z.infer<typeof ClientMessage>

export const SessionInfo = z.object({
  /**
   * N35 (Everworld R-442): how Everworld HQ manages it, from hq-managed.json and how it started: the programme session
   * (one row in the main list), and every other (workers, HQ's other sessions, acquired businesses) only in its panel.
   */
  hq: z.enum(["programme", "worker", "hq", "acquired"]).optional(),
  /** N35 (R-450): human input is locked for an HQ-managed session; set while the founder's 15-minute unlock lasts. */
  hqUnlockedUntil: z.string().optional(),
  /** E-048: you asked to be told once when its turn next ends. */
  watched: z.boolean().optional(),
  /** ADR 0088: how many sessions it is linked to, and the messages on those links you have not seen. */
  linked: z.object({ links: z.number(), unread: z.number() }).optional(),
  id: z.string(),
  cwd: z.string(),
  project: z.string(),
  /** Absent for a coding session. */
  kind: z.enum(["code", "chat"]).optional(),
  model: z.string().optional(),
  mode: Mode,
  effort: Effort.optional(),
  /** Fast mode is switched on for this session. Absent: off. */
  fast: z.boolean().optional(),
  /** /loop: the prompt you set to repeat in this session. Absent: none. */
  repeat: z.object({ prompt: z.string(), everySeconds: z.number().int(), done: z.number().int(), max: z.number().int(), nextAt: z.string() }).optional(),
  /** What Claude Code last said of fast mode. */
  fastState: z.enum(["off", "cooldown", "on"]).optional(),
  /** Why fast mode cannot serve now, in Claude Code's words (such as extra_usage_disabled). */
  fastUnavailable: z.string().max(40).optional(),
  extreme: z.boolean().optional(),
  /** O36: Extreme max approval: every request a rule makes is answered. Absent: Rules-based. */
  extremeMax: z.boolean().optional(),
  state: z.enum(["starting", "idle", "running", "waiting", "error", "ended"]),
  sdkSessionId: z.string().optional(),
  pendingApprovals: z.number().int(),
  createdAt: z.string(),
  /** O35: when its state last changed (a turn began, waited on you or ended). Absent from older Hosts: use createdAt. */
  activeAt: z.string().optional(),
  error: z.string().optional(),
  /**
   * Owner, 17 Dec: its Claude Code was closed by Windows (restarting, shutting down or signing out; exit 0x40010004),
   * not failed. It stays among the sessions to bring back, and carries on if it was working.
   */
  closedByWindows: z.object({ wasRunning: z.boolean() }).optional(),
  /** Yours: a title, a pin, archived. */
  title: z.string().optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  /** The project it is grouped under in the sidebar (owner, 2 Nov). Older versions ignore it. */
  group: z.string().optional(),
  /** The Claude Code conversation this one carries on from (Resume, Fork, or after a restart): the screen shows what was said there. */
  historyFrom: z.string().optional(),
  /**
   * Brought back after Codehouse restarted or updated, after you force-stopped it, or after its Claude Code crashed, and
   * whether a turn was cut off.
   */
  restarted: z
    .object({
      wasRunning: z.boolean(),
      forced: z.boolean().optional(),
      crashed: z.boolean().optional(),
      /** /add-dir: started again to add this folder. */
      addedDir: z.string().optional(),
    })
    .optional(),
  /** /add-dir: the folders you added to this session. Absent from older Hosts. */
  extraDirs: z.array(z.string()).max(5).optional(),
  /** What is still working in the background after the turn ended (subagents, shell commands), by description. */
  background: z.array(z.string()).optional(),
  /** O21: the same work with when each began, for how long it has run. Absent from older Hosts. */
  backgroundTasks: z
    .array(
      z.object({
        id: z.string(),
        description: z.string(),
        startedAt: z.string(),
        /** /tasks: shell, subagent, monitor, workflow or MCP task. Absent from older Hosts. */
        type: z.string().optional(),
        /** /tasks: what it did last. */
        progress: z.string().optional(),
      }),
    )
    .optional(),
  /** /tasks: background tasks that ended, newest last; output: the end of what it printed can be read (task_output). */
  finishedTasks: z
    .array(
      z.object({
        id: z.string(),
        description: z.string(),
        status: z.enum(["completed", "failed", "stopped"]),
        endedAt: z.string(),
        type: z.string().optional(),
        summary: z.string().optional(),
        output: z.literal(true).optional(),
      }),
    )
    .max(10)
    .optional(),
  /** C-004: suspended to free memory; Start again brings it back on the same conversation. Absent from older Hosts. */
  suspended: z.boolean().optional(),
  /** D-008: counterexamples the session's test runs found, to pin as locked regression tests. Absent from older Hosts. */
  counterexamples: z
    .array(
      z.object({
        id: z.string(),
        framework: z.string(),
        example: z.string(),
        writesItself: z.boolean(),
        test: z.string().optional(),
      }),
    )
    .optional(),
  /** D-025: the dead-man timer, when on. Absent from older Hosts. */
  deadman: z.object({ minutes: z.number().int(), lastHeardFrom: z.string() }).optional(),
  /** D-018: what is left of the session's risk budget; absent when it has none. Absent from older Hosts. */
  riskBudget: z.number().int().min(0).optional(),
  /** D-009: claims that the work is done, as Codehouse checked them, newest last. Absent from older Hosts. */
  claims: z
    .array(
      z.object({
        kind: z.string(),
        quote: z.string(),
        outcome: z.enum(["verified", "contradicted", "unverified"]),
        why: z.string(),
        command: z.string().optional(),
        /** D-010: the seed the check ran with. */
        seed: z.number().int().optional(),
        /** D-011: a failing run's reruns, each with its seed, and whether the mix of passes and failures made it flaky. */
        runs: z.array(z.object({ seed: z.number().int(), passed: z.boolean() })).max(5).optional(),
        flaky: z.boolean().optional(),
        /** E-057: the project's definition of done when the claim was checked. */
        dod: z.object({ met: z.number().int(), total: z.number().int(), unmet: z.array(z.string()) }).optional(),
      }),
    )
    .optional(),
  /** D-001: how many weakenings of the tests Extreme approval approved in this session. Absent from older Hosts. */
  testsWeakened: z.number().int().min(0).optional(),
  /** How much of this computer the session may use. Absent where Codehouse cannot limit it. */
  resources: ResourceLevel.optional(),
  /** Which signed-in account it runs on. Absent for the main one. */
  account: z.string().optional(),
  /** You asked to compact while a turn ran: it compacts when the turn ends. */
  compactPending: z.boolean().optional(),
  /** The chat project this chat belongs to. */
  chatProject: z.string().optional(),
  /** The instructions given for this session alone. */
  instructions: z.string().optional(),
  /** A research chat (W1-10). */
  research: z.boolean().optional(),
  /** Ask about code (owner, 6 Nov): the code session this chat is about. */
  about: z
    .object({
      id: z.string(),
      title: z.string(),
      cwd: z.string(),
      sdkSessionId: z.string().optional(),
    })
    .optional(),
  /** B39: one run of a plugin's evaluation, with the plugin on or off. Not brought back after a restart. */
  evaluation: z.object({ plugin: z.string(), with: z.boolean() }).optional(),
  /** Runs on a model on this computer, not Claude (ADR 0011). `model` names it. */
  local: z.boolean().optional(),
  /** The most effort Settings allows (B18). Absent: no cap. */
  effortCap: Effort.optional(),
  /** B25: the check Extreme approval carries on until it passes. */
  goal: z.string().max(300).optional(),
  /** D-040: a model on this computer found the work may have drifted from the goal. */
  intentDrift: z.object({ at: z.string(), reason: z.string() }).optional(),
  /** D-036: the session is writing its tests first, and they are not approved yet. */
  testsFirst: z.boolean().optional(),
  /** D-023: the scope lease: paths and command families used by itself in Auto and Accept edits; outside it asks. */
  lease: z.object({ paths: z.array(z.string()), commands: z.array(z.string()), from: z.enum(["plan", "you"]), at: z.string() }).optional(),
  /** C-015: the most this project's record allows a session here (Extreme approval, the most, is never sent). */
  autonomyCap: z.enum(["plan", "default", "acceptEdits", "auto"]).optional(),
  /** D-037: the assumptions Claude declared, until you verify them. Absent from older Hosts. */
  assumptions: z
    .array(z.object({ id: z.string(), text: z.string(), check: z.string().optional(), at: z.string(), verified: z.boolean().optional() }))
    .optional(),
  /** Where a local chat's words go: "On this computer", or a provider through your gateway (ADR 0010). */
  localLabel: z.string().max(120).optional(),
  /** D-059: what the project tells Claude changed outside Codehouse and waits for your review. */
  instructionsChanged: z.boolean().optional(),
  /** D-061: results that looked like prompt injection, newest last, with what was found. */
  flagged: z
    .array(
      z.object({
        tool: z.string(),
        at: z.string(),
        findings: z.array(z.object({ kind: z.string(), sample: z.string() })).max(10),
      }),
    )
    .max(20)
    .optional(),
  /** A fork from a point in a conversation: its earlier conversation is shown up to this message only. */
  historyUntil: z.string().max(100).optional(),
  /** Works in a git worktree Codehouse made for it (B10). Absent from older Hosts. */
  worktree: z.object({ branch: z.string(), repo: z.string() }).optional(),
  /** O56: how full its context was when last read (each turn's end), 0 to 100, for Neighbourhood Watch's fleet view. */
  contextPct: z.number().min(0).max(100).optional(),
  /** O56: pull requests it opened (gh pr create that succeeded), newest last, for the fleet view. */
  prs: z.array(z.object({ url: z.string().max(300), number: z.number().int() })).max(10).optional(),
  /**
   * Owner, 9 Nov: your bypass of the limits in Settings for this session, while it lasts: until when, the most it may
   * spend, and what it has spent so far. When either runs out the limits apply again.
   */
  bypass: z
    .object({
      since: z.string(),
      until: z.string().optional(),
      maxUsd: z.number().optional(),
      spentUsd: z.number(),
      /** FI-197: how many other sessions it covers (the sessions it manages or started), with one shared spend. */
      covers: z.number().int().optional(),
    })
    .optional(),
  /** FI-197: the session whose bypass of the limits covers this one, while it lasts. */
  bypassFrom: z.string().optional(),
  /** FI-197: the session that started this one (start_session), so a bypass there covers it too. */
  startedBy: z.string().optional(),
  /** CH-07: carried on here from an imported claude.ai chat, at this message of it. Not synced back. */
  forkOf: z.object({ conversation: z.string(), message: z.string() }).optional(),
  /**
   * Paused because the plan's 5-hour limit reached its pause point. It starts again by itself when the limit resets
   * (`until`, when known), or when you start it.
   */
  paused: z
    .object({
      until: z.string().optional(),
      /** The percentage of the limit used when it paused. */
      percent: z.number(),
      /** A turn was running when it paused, so starting it again carries on where it stopped. */
      wasRunning: z.boolean(),
      /**
       * B20: why. Absent: the plan's 5-hour limit. "spend": today's spending reached the cap in Settings. D-018 "risk":
       * the session's risk budget is spent; it waits for you, and no limit starts it again by itself.
       */
      reason: z.enum(["spend", "risk", "heartbeat", "phone", "battery", "storm", "tripwire"]).optional(),
      /**
       * FI-197: paused at a limit while its background subagents ran, so they were let finish rather than stopped:
       * nothing new starts, and what they spent past the limit is recorded. Absent: stopped at once.
       */
      soft: z.boolean().optional(),
    })
    .optional(),
  /** Extreme approval carrying on by itself: turns and spend since your last message, and why it stopped. */
  carryOn: z
    .object({
      turns: z.number(),
      /** Absent: no limit. */
      maxTurns: z.number().optional(),
      spentUsd: z.number(),
      /** Absent: no limit. */
      maxUsd: z.number().optional(),
      // D-045: fitness, when a run said it was done but a fitness check fails.
      ended: z.enum(["done", "goal", "turns", "spend", "stopped", "error", "stalled", "fitness", "repeating"]).optional(),
    })
    .optional(),
})
export type SessionInfo = z.infer<typeof SessionInfo>

export const PendingView = z.object({
  request: EscalationRequest,
  /** The real, unredacted input. The desktop shows it, the phone never gets it in the clear. */
  rawInput: z.record(z.string(), z.unknown()),
  defaultToNo: z.boolean(),
  /** E-036: "desk" when you chose on the phone to decide it at your desk. */
  phone: z.enum(["none", "held", "delivered", "expired", "desk"]),
  hardDeadline: z.string(),
})
export type PendingView = z.infer<typeof PendingView>

export const Resolution = z.object({
  outcome: z.enum(["allow", "deny", "timeout", "cancelled"]),
  // "cnw" (O41): decided from Codehouse Neighbourhood Watch.
  channel: z.enum(["desktop", "phone", "push", "timeout", "host", "cnw"]),
  message: z.string().optional(),
  at: z.string(),
  waitedMs: z.number(),
  /** A plain sentence for the UI, for example "Approved on desktop at 14:02". */
  summary: z.string(),
})
export type Resolution = z.infer<typeof Resolution>

export const Health = z.object({
  /** E-096: Codehouse is in safe mode: why, and since when. Absent when it is not. */
  safeMode: z
    .object({
      on: z.boolean(),
      reason: z.enum(["doctor", "start-flag", "crash-restarts", "canary"]).optional(),
      since: z.string().optional(),
    })
    .optional(),
  approver: z.object({
    state: z.enum(["stopped", "starting", "up", "down"]),
    policyHash: z.string().optional(),
    errors: z.array(z.string()).default([]),
  }),
  relay: z.object({
    state: z.enum(["not-configured", "connected", "unreachable"]),
    devices: z.number().int().default(0),
  }),
  /**
   * The push channels that are switched on, and whether each one works now: ntfy listening for your answers, Slack
   * connected. Absent from older Hosts.
   */
  push: z.array(z.object({ channel: z.enum(["ntfy", "slack"]), ok: z.boolean() })).optional(),
  /** Every signed-in account, the main one first. Absent from older Hosts. */
  accounts: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        signedIn: z.boolean(),
        email: z.string().optional(),
        organization: z.string().optional(),
        expectedOrg: z.string().optional(),
        orgOk: z.boolean(),
      }),
    )
    .optional(),
  signin: z.object({
    signedIn: z.boolean(),
    email: z.string().optional(),
    organization: z.string().optional(),
    managedPolicy: z.enum(["detected", "not-detected", "unknown"]),
    orgOk: z.boolean(),
    orgMessage: z.string().optional(),
    /**
     * False while the first sign-in check since Codehouse started is still running (about 20 seconds: it starts Claude
     * Code to ask). signedIn and orgOk mean nothing until it is true. Absent from older Hosts.
     */
    checked: z.boolean().optional(),
  }),
  killSwitch: z.object({
    engaged: z.boolean(),
    since: z.string().optional(),
    by: z.string().optional(),
    approverConfirmed: z.boolean(),
  }),
  pwsh: z.object({ running: z.boolean(), languageMode: z.string().optional() }),
  /** O57: "Slow down fast approvals" is on, so a High card's Allow waits a second (U4). Absent: off. */
  slowFastApprovals: z.boolean().optional(),
  /** O58: a prompt-injection flag holds network commands (Settings, Safety). Absent: off. */
  holdNetworkAfterInjection: z.boolean().optional(),
  /** E-026: how this computer is doing, numbers only, for the CNW board (read every 30 seconds). */
  machine: z
    .object({
      at: z.string(),
      commitPercent: z.number().optional(),
      memoryPoint: z.number().optional(),
      physAvailMb: z.number().optional(),
      physTotalMb: z.number().optional(),
      power: z.enum(["battery", "mains", "unknown"]).optional(),
      diskFreeMb: z.number().optional(),
      approverP90Ms: z.number().optional(),
      approverTimeouts: z.number().optional(),
      suspended: z.number().optional(),
    })
    .optional(),
})
export type Health = z.infer<typeof Health>

export const ServerEvent = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("hello"),
    sessions: z.array(SessionInfo),
    pending: z.array(PendingView),
    health: Health,
    usage: z.unknown(),
    expectedOrg: z.string().optional(),
  }),
  z.object({ type: z.literal("session"), info: SessionInfo }),
  z.object({ type: z.literal("sdk_message"), sessionId: z.string(), message: z.unknown() }),
  z.object({
    type: z.literal("session_event"),
    sessionId: z.string(),
    event: z.string(),
    data: z.record(z.string(), z.unknown()),
  }),
  z.object({ type: z.literal("approval_request"), view: PendingView }),
  z.object({
    type: z.literal("approval_resolved"),
    id: z.string(),
    sessionId: z.string(),
    resolution: Resolution,
  }),
  z.object({
    type: z.literal("phone_status"),
    id: z.string(),
    status: z.enum(["none", "held", "delivered", "expired", "desk"]),
  }),
  z.object({
    type: z.literal("term_output"),
    sessionId: z.string(),
    runId: z.string(),
    stream: z.enum(["out", "err"]),
    text: z.string(),
  }),
  z.object({
    type: z.literal("term_exit"),
    sessionId: z.string(),
    runId: z.string(),
    code: z.number().int().nullable(),
    signal: z.string().optional(),
  }),
  z.object({ type: z.literal("audit"), record: z.unknown() }),
  z.object({ type: z.literal("usage"), usage: z.unknown() }),
  z.object({ type: z.literal("health"), health: Health }),
  /** Updates to Codehouse itself: what is installed, what is newer, and how far a download has got. */
  z.object({ type: z.literal("update"), update: z.unknown() }),
  /** ADR 0091: the runtime for local models: installed or not, how far a download has got, running or not. */
  z.object({ type: z.literal("local_runtime"), status: z.unknown() }),
  z.object({
    type: z.literal("reply"),
    cmdId: z.string().optional(),
    ok: z.boolean(),
    data: z.unknown().optional(),
    error: z.object({ code: z.string(), message: z.string() }).optional(),
  }),
  z.object({ type: z.literal("error"), message: z.string() }),
])
export type ServerEvent = z.infer<typeof ServerEvent>

export const WS_SUBPROTOCOL = "gatehouse.v1"
export const WS_TOKEN_PREFIX = "token."

/**
 * Owner FI-157, through Everworld R-497 (1 Jan): "I only want that sort of things to happen once Everworld has been fully
 * establish and running for a few months". Only HQ's worker runs (unattended) and an acquired business's sessions are
 * kept out of the main list and take no typed prompts. The programme session and every attended session in Everworld's
 * folder are the founder's own: fully shown and usable. The Host's prompt lock and the window use this one rule.
 */
export function hqManagedAway(hq: string | undefined): boolean {
  return hq === "worker" || hq === "acquired"
}
