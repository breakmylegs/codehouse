/**
 * Frontier build, section 6: a command Codehouse runs itself (a claim's rerun, the held-out checks, and later mutation
 * runs, fuzzing and the like). Each one:
 *   - is judged by the policy engine exactly as the same shell command from the session would be: a deny is refused,
 *     an escalation asks a person (or Extreme approval approves it, by the same rules as for the session's own calls),
 *   - runs with no credential in its environment,
 *   - runs inside a job at the session's resource level (Codehouse-Limits.exe, where it can be had),
 *   - stops on the kill switch, and is not started while it is on,
 *   - is recorded in the audit log with its outcome.
 */
import { spawn, type ChildProcess } from "node:child_process"
import crypto from "node:crypto"
import fs from "node:fs"
import type { ResourceLevel } from "@gatehouse/shared/ws-protocol"
import type { ApproverClient } from "./approver-client.js"
import type { Broker } from "./broker.js"
import type { HostAudit } from "./hostaudit.js"
import { levelArgs } from "./limits.js"
import { macActionShell } from "./limits-mac.js" // Mac fork

/** Names in the environment that hold, or may hold, a credential. None reaches a Codehouse action. */
const CREDENTIAL = /TOKEN|SECRET|PASSW(OR)?D|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|CREDENTIAL|^ANTHROPIC_|^CLAUDE_CODE_OAUTH|^AWS_SESSION|^AZURE_CLIENT|^NPM_CONFIG__AUTH|_AUTH$/i

/** The environment with every credential taken out. */
export function withoutCredentials(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !CREDENTIAL.test(k)))
}

export interface ActionRequest {
  sessionId: string
  cwd: string
  project: string
  command: string
  /** What it is for, in a few words: "checking Claude's claim that the tests pass". */
  why: string
  level: ResourceLevel
  timeoutMs?: number
  /** D-010: more for its environment (a check's seed); credentials are taken out of these too. */
  env?: Record<string, string>
}

export interface ActionResult {
  ran: boolean
  /** Why it did not run: refused by the rules, by a person, or the kill switch. */
  refused?: string
  exitCode: number | null
  output: string
  timedOut: boolean
  killed: boolean
  ms: number
}

export interface ActionDeps {
  /** R-506 S2a: no longer asked; S2b removes it with the Approver. */
  approver?: Pick<ApproverClient, "evaluate">
  /** R-506 S2a: no longer asked (there is no rule to escalate). */
  broker?: Pick<Broker, "request">
  audit: Pick<HostAudit, "record">
  kill: { isEngaged(): boolean }
  /** R-506 S2a: no longer read (Max approval is removed). */
  extreme?: () => boolean
  /** Codehouse-Limits.exe, for the job object; absent: a plain child process (tests, or no helper). */
  limitsExe?: string
  env?: NodeJS.ProcessEnv
  /** Tests only: stands in for starting the command. */
  start?: (command: string, cwd: string, env: NodeJS.ProcessEnv, level: ResourceLevel) => ChildProcess
  /** E-038: told what a command printed once it ends, for the project's log store. */
  onFinished?: (r: ActionRequest, output: string) => void
  /** E-026: run it in a container instead, when Podman is here and Settings allow it. */
  container?: () => ContainerRun | undefined
}

/**
 * E-026, container runs (the safe variant): a Codehouse action run in a Podman container with no network, the project
 * mounted read-only at /work and a scratch volume at /scratch (also its home and its temporary folder). The command is
 * judged by the policy as written before it runs, and the container only confines it further.
 */
export interface ContainerRun {
  /** Podman, or a stand-in in tests. */
  exe: string
  /** Arguments before Podman's own (a stand-in's script). */
  prefix?: string[]
  image: string
  scratch: string
}

/** The arguments that run a command in the container: no network, the project read-only, a scratch volume. */
export function containerArgs(c: ContainerRun, command: string, cwd: string): string[] {
  return [
    ...(c.prefix ?? []),
    "run",
    "--rm",
    "--network=none",
    "--read-only",
    "--tmpfs",
    "/tmp",
    "-v",
    `${cwd}:/work:ro`,
    "-v",
    `${c.scratch}:/scratch`,
    "-w",
    "/work",
    "-e",
    "HOME=/scratch",
    c.image,
    "sh",
    "-c",
    command,
  ]
}

function startCommand(
  d: ActionDeps,
  command: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  level: ResourceLevel,
): ChildProcess {
  if (d.start) return d.start(command, cwd, env, level)
  const box = d.container?.()
  if (box) {
    fs.mkdirSync(box.scratch, { recursive: true })
    const argv = [box.exe, ...containerArgs(box, command, cwd)]
    return d.limitsExe
      ? spawn(d.limitsExe, ["--name", `codeh-action-${crypto.randomBytes(4).toString("hex")}`, ...levelArgs(level), "--", ...argv], { cwd, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] })
      : spawn(argv[0]!, argv.slice(1), { cwd, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] })
  }
  if (d.limitsExe)
    return spawn(
      d.limitsExe,
      // Mac fork: through sh on a Mac (macActionShell).
      ["--name", `codeh-action-${crypto.randomBytes(4).toString("hex")}`, ...levelArgs(level), "--", ...(macActionShell(command) ?? ["cmd.exe", "/d", "/s", "/c", command])],
      { cwd, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    )
  return spawn(command, { cwd, env, shell: true, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] })
}

export async function runCodehouseAction(r: ActionRequest, d: ActionDeps): Promise<ActionResult> {
  const began = Date.now()
  const done = async (res: Omit<ActionResult, "ms">, decidedBy: string): Promise<ActionResult> => {
    const out = { ...res, ms: Date.now() - began }
    await d.audit
      .record({
        session: r.sessionId,
        event: "codehouse_action",
        channel: "host",
        tool: "Bash",
        cwd: r.cwd,
        project: r.project,
        input: {
          command: r.command,
          why: r.why,
          ran: out.ran,
          ...(out.refused ? { refused: out.refused } : {}),
          exitCode: out.exitCode,
          timedOut: out.timedOut,
          killed: out.killed,
          ms: out.ms,
          level: r.level,
        },
        verdict: {
          outcome: out.ran ? "allow" : "deny",
          ruleId: "codehouse-action",
          reason: out.ran ? `Codehouse ran this for ${r.why}.` : `Codehouse did not run this: ${out.refused}`,
          risk: 0,
          decidedBy: decidedBy as never,
          policyHash: "",
        },
        latencyMs: out.ms,
      })
      .catch(() => undefined)
    return out
  }
  const notRun = (refused: string, by = "rules") =>
    done({ ran: false, refused, exitCode: null, output: "", timedOut: false, killed: false }, by)

  if (d.kill.isEngaged()) return await notRun("the kill switch is engaged")
  // R-506 (owner, 1 Jan 2027): there are no Codehouse rules to judge this by, so Codehouse's own action runs as it was
  // asked for, recorded as before; the kill switch still stops it, before and while it runs.
  const decidedBy = "codehouse"

  const child = startCommand(d, r.command, r.cwd, withoutCredentials({ ...(d.env ?? process.env), ...(r.env ?? {}) }), r.level)
  let output = ""
  const keep = (b: Buffer) => {
    if (output.length < 400_000) output += b.toString("utf8")
  }
  child.stdout?.on("data", keep)
  child.stderr?.on("data", keep)
  let timedOut = false
  let killed = false
  const timer = setTimeout(() => {
    timedOut = true
    child.kill()
  }, r.timeoutMs ?? 10 * 60_000)
  // The kill switch stops it at once.
  const watch = setInterval(() => {
    if (d.kill.isEngaged() && !killed) {
      killed = true
      child.kill()
    }
  }, 250)
  const exitCode = await new Promise<number | null>((resolve) => {
    child.on("close", (code) => resolve(code))
    child.on("error", () => resolve(null))
  })
  clearTimeout(timer)
  clearInterval(watch)
  // E-038: what it printed, for the project's log store (redacted there).
  try {
    d.onFinished?.(r, output)
  } catch {
    // The log store's trouble never changes the action's outcome.
  }
  return await done({ ran: true, exitCode, output, timedOut, killed }, decidedBy)
}
