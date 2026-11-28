import { execFile, spawn } from "node:child_process"
import type { SpawnedProcess, SpawnOptions } from "@anthropic-ai/claude-agent-sdk"
import type { ResourceLevel } from "@gatehouse/shared/ws-protocol"
import { findLimitsMac } from "./limits-mac.js" // Mac fork
import { findWindowsHelper, type HelperPlace } from "./win-helper.js"

/**
 * How much of this computer a session may use (owner, 30 Oct): Low, Medium or High, applied by Codehouse-Limits.exe, which
 * runs the session's Claude Code inside a Windows job object with these caps. They cover everything it starts too,
 * shell commands included, so a build or test run counts against them.
 */
export type { ResourceLevel }

export const LEVELS: Record<
  ResourceLevel,
  { cpu: number; memoryMb: number; priority: "below" | "normal" }
> = {
  // No caps: the session runs as it always has.
  high: { cpu: 0, memoryMb: 0, priority: "normal" },
  // Half the processor and 4 GB, and it gives way to what you are doing.
  medium: { cpu: 50, memoryMb: 4096, priority: "below" },
  // A fifth of the processor and 2 GB.
  low: { cpu: 20, memoryMb: 2048, priority: "below" },
  // A tenth of the processor and 1 GB, for work left to run in the background.
  lowest: { cpu: 10, memoryMb: 1024, priority: "below" },
  // Three quarters of the processor and 8 GB, at the usual priority.
  higher: { cpu: 75, memoryMb: 8192, priority: "normal" },
}

/** O60: the levels from least to most, to tell a raise from a lowering. */
export const LEVEL_RANK: readonly ResourceLevel[] = ["lowest", "low", "medium", "higher", "high"]

export const levelArgs = (l: ResourceLevel) => [
  "--cpu",
  String(LEVELS[l].cpu),
  "--memory-mb",
  String(LEVELS[l].memoryMb),
  "--priority",
  LEVELS[l].priority,
]

/** What a session's job uses now: its share of the whole processor, the memory of its processes, how many there are. */
export interface JobUsage {
  cpu: number
  memoryMb: number
  processes: number
}

/** How often the helper says what the job uses, in seconds. */
export const REPORT_SECONDS = 5
const USAGE = "[codeh-usage] "

/** A usage line from the helper, or undefined for anything else (or a line it cannot read). */
export function usageOf(line: string): JobUsage | undefined {
  if (!line.startsWith(USAGE)) return undefined
  try {
    const o = JSON.parse(line.slice(USAGE.length)) as Record<string, unknown>
    const n = (v: unknown, max: number) =>
      typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(v, max) : undefined
    const cpu = n(o.cpu, 100)
    const memoryMb = n(o.memoryMb, 1 << 30)
    const processes = n(o.processes, 1 << 20)
    return cpu === undefined || memoryMb === undefined || processes === undefined
      ? undefined
      : { cpu, memoryMb, processes }
  } catch {
    return undefined
  }
}

/**
 * Splits the helper's error stream into lines: usage lines go to onUsage, the rest on to onStderr as they came. A line
 * cut between two chunks is kept until the rest arrives.
 */
export function splitStderr(
  onStderr: (text: string) => void,
  onUsage?: (u: JobUsage) => void,
): (chunk: string) => void {
  let rest = ""
  return (chunk) => {
    const lines = (rest + chunk).split(/\r?\n/)
    rest = lines.pop() ?? ""
    // A piece with no line end yet is held only while it could still be a usage line; anything else goes on now.
    if (rest && !USAGE.startsWith(rest) && !rest.startsWith(USAGE)) {
      onStderr(
        lines
          .filter((l) => !usageOf(l))
          .map((l) => l + "\n")
          .join("") + rest,
      )
      for (const l of lines) {
        const u = usageOf(l)
        if (u) onUsage?.(u)
      }
      rest = ""
      return
    }
    let other = ""
    for (const line of lines) {
      const u = usageOf(line)
      if (u) onUsage?.(u)
      else other += line + "\n"
    }
    if (other) onStderr(other)
  }
}

export interface Limiter {
  /** For the SDK's spawnClaudeCodeProcess: Claude Code inside its own job, at the session's level when it starts. */
  spawn(
    job: string,
    level: () => ResourceLevel,
    onStderr: (text: string) => void,
    /** What the job uses, every few seconds. */
    onUsage?: (u: JobUsage) => void,
    /** T-113: the helper's process id, the root of everything the session runs. */
    onPid?: (pid: number) => void,
  ): (o: SpawnOptions) => SpawnedProcess
  /** Changes the level of a running session's job. */
  set(job: string, level: ResourceLevel): Promise<void>
}

/** The helper at `exe`. The SDK reads only stdin and stdout from a custom spawn, so stderr is passed on here. */
export function limiter(exe: string): Limiter {
  return {
    spawn: (job, level, onStderr, onUsage, onPid) => (o) => {
      const args = ["--name", job, ...levelArgs(level()), "--report", String(REPORT_SECONDS)]
      const child = spawn(exe, [...args, "--", o.command, ...o.args], {
        cwd: o.cwd,
        // O60: the job's name, so a release run in the session can read its own job's cap (scripts/job-headroom.mjs).
        env: { ...o.env, GATEHOUSE_JOB: job },
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
        signal: o.signal,
      })
      if (child.pid !== undefined) onPid?.(child.pid)
      const pass = splitStderr(onStderr, onUsage)
      child.stderr.on("data", (d: Buffer) => pass(d.toString("utf8")))
      return child as unknown as SpawnedProcess
    },
    set: (job, level) =>
      new Promise((resolve, reject) =>
        execFile(exe, ["--set", job, ...levelArgs(level)], { windowsHide: true }, (e, _out, err) =>
          e ? reject(new Error(String(err).trim() || e.message)) : resolve(),
        ),
      ),
  }
}

/** Codehouse-Limits.exe (packaging/Limits.cs), found or built as every helper is (win-helper.ts). */
export function findLimitsExe(o: HelperPlace): string | undefined {
  if (process.platform === "darwin") return findLimitsMac() // Mac fork: codehouse-limits in Codehouse.app
  return findWindowsHelper({
    ...o,
    exe: "Codehouse-Limits.exe",
    source: "Limits.cs",
    cscArgs: ["/target:exe"],
    what: "the resource limits helper, so sessions run without limits,",
  })
}
