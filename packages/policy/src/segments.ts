/** A simple command found by a parser, normalised for rule matching. */
export interface Segment {
  kind: "bash" | "pwsh"
  /** Full normalised text: assignments, name and arguments, unquoted, single-spaced. */
  text: string
  /** Name and arguments only. */
  coreText: string
  /** Command name, canonical (PowerShell aliases resolved). Empty for assignment-only commands. */
  name: string
  args: string[]
  /** True when the name, an argument or an assignment value contains an expansion. */
  dynamic: boolean
  /** True when the segment redirects output to a file other than the null device. */
  writes: boolean
  /** True when the segment receives a pipe (it is not first in its pipeline). */
  piped?: boolean
  /** Owner, 6 Dec (secret exceptions): its output goes into a pipe (it is not last in its pipeline). */
  pipesOut?: boolean
  /** Owner, 6 Dec: files read as its input (`< file`), static values only; one with an expansion is not listed. */
  inputs?: string[]
  /** Owner, 6 Dec: where its output is redirected (`> file`, `>> file`), static values only. */
  outputs?: string[]
}

/** A word that may name a path. `value` has expansions replaced by a placeholder. */
export interface Token {
  value: string
  dynamic: boolean
}

export interface ShellFlags {
  heredoc: boolean
  evalStatic: boolean
  evalDynamic: boolean
  pipeToShell: boolean
  encodedCommand: boolean
  invokeExpression: boolean
  dynamicInvocation: boolean
  startProcess: boolean
  scriptBlockCreate: boolean
  addType: boolean
  downloadString: boolean
  registryWrite: boolean
  executionPolicy: boolean
}

export function emptyFlags(): ShellFlags {
  return {
    heredoc: false,
    evalStatic: false,
    evalDynamic: false,
    pipeToShell: false,
    encodedCommand: false,
    invokeExpression: false,
    dynamicInvocation: false,
    startProcess: false,
    scriptBlockCreate: false,
    addType: false,
    downloadString: false,
    registryWrite: false,
    executionPolicy: false,
  }
}

export function mergeFlags(into: ShellFlags, from: ShellFlags): void {
  for (const key of Object.keys(into) as (keyof ShellFlags)[]) {
    if (from[key]) into[key] = true
  }
}

export interface ShellAnalysis {
  segments: Segment[]
  tokens: Token[]
  flags: ShellFlags
  parseError: boolean
  /** Payloads of nested `pwsh -Command` style invocations still to be analysed. */
  pwshPayloads: { text: string; dynamic: boolean }[]
}

export function emptyAnalysis(): ShellAnalysis {
  return { segments: [], tokens: [], flags: emptyFlags(), parseError: false, pwshPayloads: [] }
}

export function mergeAnalysis(into: ShellAnalysis, from: ShellAnalysis): void {
  into.segments.push(...from.segments)
  into.tokens.push(...from.tokens)
  mergeFlags(into.flags, from.flags)
  into.parseError ||= from.parseError
  into.pwshPayloads.push(...from.pwshPayloads)
}

export const SHELL_NAMES = new Set([
  "sh",
  "bash",
  "zsh",
  "dash",
  "ksh",
  "ash",
  "csh",
  "tcsh",
  "fish",
  "pwsh",
  "powershell",
  "cmd",
])

export function baseCommandName(name: string): string {
  const slash = Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\"))
  const base = slash >= 0 ? name.slice(slash + 1) : name
  return base.replace(/\.(exe|cmd|bat|com|ps1)$/i, "").toLowerCase()
}

export const WRAPPER_NAMES = new Set([
  "env",
  "command",
  "builtin",
  "nohup",
  "time",
  "exec",
  "sudo",
  "doas",
  "nice",
  "stdbuf",
  "timeout",
])

/** Flags that take a separate value, per wrapper, so the value is not mistaken for the command. */
const WRAPPER_VALUE_FLAGS: Record<string, readonly string[]> = {
  sudo: ["-u", "-g", "-h", "-p", "-C", "-D", "-R", "-T"],
  doas: ["-u", "-C"],
  env: ["-u", "-C", "-S"],
  timeout: ["-s", "-k"],
  nice: ["-n"],
  stdbuf: ["-i", "-o", "-e"],
}

/** Positional arguments a wrapper takes before the command (timeout takes a duration). */
const WRAPPER_POSITIONALS: Record<string, number> = { timeout: 1 }

/** Text variants of a segment with leading wrappers removed, for deny and floor matching. */
export function unwrapVariants(seg: Segment): string[] {
  const out: string[] = [seg.coreText]
  let name = seg.name
  let args = seg.args
  for (let hop = 0; hop < 4; hop++) {
    const wrapper = baseCommandName(name)
    if (!WRAPPER_NAMES.has(wrapper)) break
    const valueFlags = WRAPPER_VALUE_FLAGS[wrapper] ?? []
    let positionals = WRAPPER_POSITIONALS[wrapper] ?? 0
    let i = 0
    while (i < args.length) {
      const a = args[i] ?? ""
      if (valueFlags.includes(a)) {
        i += 2
      } else if (a.startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(a)) {
        i++
      } else if (positionals > 0) {
        positionals--
        i++
      } else {
        break
      }
    }
    if (i >= args.length) break
    name = args[i] ?? ""
    args = args.slice(i + 1)
    out.push([name, ...args].join(" "))
  }
  return out
}

/** ssh's options that take a value, so the value is not taken for the host. */
const SSH_VALUES = new Set(["-b", "-c", "-D", "-E", "-e", "-F", "-I", "-i", "-J", "-L", "-l", "-m", "-O", "-o", "-p", "-Q", "-R", "-S", "-W", "-w", "-B"])

/**
 * An ssh command's host (lower case, without the user or port) and the command it runs there (ssh joins its remaining
 * words with spaces). Undefined for any other command, or an ssh with no remote command.
 */
export function sshRemote(seg: Pick<Segment, "name" | "args">): { host: string; remote: string; remoteArgs: string[] } | undefined {
  if (baseCommandName(seg.name) !== "ssh") return undefined
  let i = 0
  while (i < seg.args.length) {
    const a = seg.args[i] ?? ""
    if (SSH_VALUES.has(a)) i += 2
    else if (a.startsWith("-")) i++
    else break
  }
  const dest = seg.args[i]
  if (!dest) return undefined
  const remoteArgs = seg.args.slice(i + 1)
  const remote = remoteArgs.join(" ")
  if (!remote) return undefined
  const host = dest.replace(/^ssh:\/\//, "").replace(/^[^@]*@/, "").replace(/:\d+$/, "").toLowerCase()
  return { host, remote, remoteArgs }
}
