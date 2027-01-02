import { pullRequestsOpened } from "./pr-links.js"
import { makesCommit } from "./commit-scan.js"
import type { HookCallback, HookJSONOutput } from "@anthropic-ai/claude-agent-sdk"
import type { Policy } from "@gatehouse/policy"
import type { Verdict } from "@gatehouse/shared"
import type { CheckpointManager } from "./checkpoints.js"
import type { HostAudit } from "./hostaudit.js"

/**
 * The PreToolUse hook's timeout, in seconds as the SDK takes it. With onFailure "block", a hook that fails or times out
 * blocks the call. Kept at the floor hook's 120 s (REV-015 M1) so an undo checkpoint on a slow disk is not cut short.
 */
export const HOLD_HOOK_TIMEOUT_S = 120

/**
 * The only output the hold hook can produce besides "no decision". There is no function here that returns an allow,
 * so the hook cannot grant anything.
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

const NO_DECISION: HookJSONOutput = {}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {}
}

export interface SessionHookDeps {
  sessionId: string
  cwd: string
  /** Only for the policy hash on a record; R-506 leaves no Codehouse rules to decide by. */
  policy: () => Policy | undefined
  audit: HostAudit
  kill: () => boolean
  /** N34: while Codehouse waits to restart for an update, the reason a new tool call is refused; otherwise undefined. */
  updateHold?: () => string | undefined
  checkpoints?: CheckpointManager
  /** toolUseIDs that went through canUseTool, so PostToolUse can tell which calls Claude Code approved itself. */
  decided: Set<string>
  /** Session events for the UI: notification, stop, subagent start and stop. */
  onEvent: (
    type: "notification" | "stop" | "subagent_start" | "subagent_stop",
    data: Record<string, unknown>,
  ) => void
  /** A file the session wrote or edited, by its path, so its pane can open it even outside the folder (owner, 4 Nov). */
  onWritten?: (filePath: string) => void
  /** D-030: the session made a commit, in this folder. */
  onCommitted?: (cwd: string) => void
  /** D-008: what a shell command printed, read for counterexamples. */
  onToolOutput?: (tool: string, output: string) => void
  /** O56: the pull requests a command opened (gh pr create), for the fleet view. */
  onPullRequests?: (urls: string[]) => void
  /** D-003: how a shell command ended (the error when it failed), for the change's evidence. */
  onCommandEnded?: (toolUseId: string, error: string | undefined) => void
  /** E-018: what a Bash or PowerShell call printed, when it succeeded (an infrastructure plan is kept). */
  onCommandOutput?: (output: unknown) => void
  /** E-050: a Bash or PowerShell call ran (successfully or not), with its input, so the session takes its port. */
  onCommandStarted?: (input: Record<string, unknown>) => void
  /** G19, D-075: how each call ended; words returned go to Claude with the call's result (a warning it is repeating). */
  onToolOutcome?: (tool: string, input: unknown, error: string | undefined) => string | undefined
  log: (line: string) => void
  /** R-506 redirect guard: on for a session HQ runs (programme, hq, worker) or no one watches. */
  guardRedirects?: () => boolean
  /** Told each time it refuses one, for the counts-only log. */
  onRedirectRefused?: () => void
}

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
    // R-506 redirect guard (Everworld, probe 24b): in a session HQ runs or no one watches, a shell command may not write a
    // file by redirection, tee or a writing cmdlet, which Claude Code's own rules cannot see. Files are written with the
    // file tools, which its settings do govern.
    if (deps.guardRedirects?.() && (input.tool_name === "Bash" || input.tool_name === "PowerShell")) {
      const command = asRecord(input.tool_input).command
      const w = typeof command === "string" ? shellWrite(command, input.tool_name) : undefined
      if (w) {
        deps.onRedirectRefused?.()
        return denyOutput(`Codehouse refused this command: it writes a file with ${w}. In this session, write files with the Write or Edit tool, or send output to the null device.`)
      }
    }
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

/** The null devices a redirect may still go to. */
const NULL_TARGETS = /^(\/dev\/null|nul|\$null|nul:)$/i

/**
 * R-506 redirect guard: how a shell command writes a file, or undefined when it does not. Quoted text is left out first,
 * so `echo "a > b"` is not a write; a redirect to a descriptor (`2>&1`) or the null device is not one either. Reading
 * more commands as writes than strictly do is safe; fewer is not.
 */
export function shellWrite(command: string, tool: "Bash" | "PowerShell" | string): string | undefined {
  // Quoted strings out (single, double and PowerShell's backtick escapes), keeping their place.
  const bare = command.replace(/'[^']*'/g, "''").replace(/"(?:[^"\\`]|[\\`].)*"/g, '""')
  for (const m of bare.matchAll(/(?<![<>&|-])(\d|&)?>>?\|?\s*([^\s;|)]+)?/g)) {
    const target = (m[2] ?? "").replace(/^['"]|['"]$/g, "")
    if (target.startsWith("&")) continue // 2>&1, >&2
    if (!target || target === '""' || target === "''") return "a redirect (>)"
    if (NULL_TARGETS.test(target)) continue
    return "a redirect (>)"
  }
  if (/(^|[\s;|&(])tee(\s|$)/.test(bare)) return "tee"
  if (tool === "PowerShell" || /(^|[\s;|&(])(pwsh|powershell)(\.exe)?\s/i.test(bare)) {
    const cmdlet = /(^|[\s;|&({])(Out-File|Set-Content|Add-Content|Tee-Object|New-Item\b[^;|]*-Value|Export-Csv|Export-Clixml|\[System\.IO\.File\]::Write\w*)/i.exec(bare)
    if (cmdlet) return (cmdlet[2] ?? "a writing cmdlet").replace(/\s.*/, "")
  }
  return undefined
}

const SELF_APPROVED: Omit<Verdict, "policyHash"> = {
  outcome: "allow",
  ruleId: "claude-code-auto",
  reason: "Claude Code approved this itself, under its own settings and permission mode.",
  risk: 0,
  decidedBy: "rules",
}

/** The tools that write a file Claude made or changed. */
const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"])

/** Audits calls that ran without ever reaching canUseTool (invariant 13), from PostToolUse, and tells the session how each call ended. */
export function createPostToolHook(deps: SessionHookDeps): HookCallback {
  // D-075: words for Claude about the call just ended (it is repeating itself), by tool use id, for the hook's answer.
  const notes = new Map<string, string>()
  const inner: HookCallback = async (input) => {
    if (input.hook_event_name !== "PostToolUse" && input.hook_event_name !== "PostToolUseFailure")
      return NO_DECISION
    try {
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
    if (!note) return out
    notes.delete(id)
    // It decides nothing: it only adds to what Claude reads with the call's result.
    return {
      hookSpecificOutput: {
        hookEventName: input.hook_event_name as "PostToolUse" | "PostToolUseFailure",
        additionalContext: note,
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
