/**
 * E-001 (enhancements, 30 Nov; research: deferred execution): a session's change that makes code run later, outside
 * the Approver, waits for a person. A file that something else runs by itself (a Husky hook before a commit, direnv's
 * .envrc when a shell enters the folder, a VS Code task set to run when the folder opens, a dev container's start-up
 * commands, a package's install-time scripts on the next npm install) is a command no rule ever sees. Git's own hooks
 * folder, and pointing git at another one, are refused outright by the floor (config-tamper.ts); these ask.
 */
import path from "node:path"
import { COPIERS, redirectTargets, SHELL_EDITORS } from "./config-tamper.js"
import type { Segment } from "./segments.js"

export const DEFERRED_RULE = "deferred-execution"
export const DEFERRED_RISK = 60

const slash = (p: string) => p.replace(/\\/g, "/").toLowerCase()

/** Files that something runs by itself later: the reason each one runs. */
const RUN_LATER: Array<[RegExp, string]> = [
  [/(^|\/)\.husky\/[^/]+$|(^|\/)\.husky\/_\//, "Husky runs it on a git commit or push"],
  [/(^|\/)\.envrc$/, "direnv runs it when a shell enters the folder"],
  [/(^|\/)\.vscode\/tasks\.json$/, "VS Code can run its tasks when the folder opens"],
  [/(^|\/)\.devcontainer\//, "a dev container runs its start-up commands"],
]

/** npm's scripts that run by themselves: on install, on publish, on pack, on git dependency install. */
export const LIFECYCLE = /^(pre|post)?(install|uninstall|prepare|publish|pack|version|shrinkwrap)$|^prepublishOnly$|^dependencies$/

interface Candidate {
  ruleId: string
  reason: string
  risk: number
}

const ask = (why: string): Candidate => ({ ruleId: DEFERRED_RULE, reason: `This makes code run later, outside what Codehouse checks: ${why}. Look at it before it is allowed.`, risk: DEFERRED_RISK })

/** The lifecycle scripts of a package.json text, as one comparable string; undefined when it cannot be read. */
function lifecycleOf(text: string): string | undefined {
  try {
    const scripts = (JSON.parse(text) as { scripts?: Record<string, unknown> }).scripts ?? {}
    return JSON.stringify(
      Object.entries(scripts)
        .filter(([k]) => LIFECYCLE.test(k))
        .sort(([a], [b]) => a.localeCompare(b)),
    )
  } catch {
    return undefined
  }
}

/** A file tool's change that makes code run later, or undefined. `current` reads a file as it is now. */
export function deferredExecFile(toolName: string, input: Record<string, unknown>, cwd: string, current: (f: string) => string | undefined): Candidate | undefined {
  if (!["Write", "Edit", "MultiEdit"].includes(toolName)) return undefined
  const raw = typeof input.file_path === "string" ? input.file_path : undefined
  if (!raw) return undefined
  const abs = path.resolve(cwd, raw)
  const p = slash(abs)
  for (const [re, why] of RUN_LATER) if (re.test(p)) return ask(`${why} (${raw})`)
  if (!/(^|\/)package\.json$/.test(p) || /(^|\/)node_modules\//.test(p)) return undefined
  if (toolName === "Write") {
    const after = lifecycleOf(typeof input.content === "string" ? input.content : "")
    const before = lifecycleOf(current(abs) ?? "{}") ?? "[]"
    // A package.json that cannot be read cannot be shown to leave its install scripts alone.
    return after === undefined || after !== before ? ask(`npm runs a package's install scripts by itself (${raw})`) : undefined
  }
  const parts =
    toolName === "MultiEdit" && Array.isArray(input.edits)
      ? (input.edits as Array<{ old_string?: unknown; new_string?: unknown }>).flatMap((e) => [String(e.old_string ?? ""), String(e.new_string ?? "")])
      : [String(input.old_string ?? ""), String(input.new_string ?? "")]
  const touches = parts.some((s) => [...s.matchAll(/"([^"]+)"\s*:/g)].some((m) => LIFECYCLE.test(m[1]!)))
  return touches ? ask(`npm runs a package's install scripts by itself (${raw})`) : undefined
}

/** A shell command that writes one of those files, or sets a lifecycle script with npm pkg, or undefined. */
export function deferredExecShell(segments: Segment[], cwd: string, command: string): Candidate | undefined {
  const later = (a: string) => {
    const p = slash(path.resolve(cwd, a.replace(/^\d?>>?/, "")))
    return RUN_LATER.find(([re]) => re.test(p))
  }
  for (const t of redirectTargets(command)) {
    const r = later(t)
    if (r) return ask(`${r[1]} (${t}, from the shell)`)
  }
  for (const s of segments) {
    if (s.name === "npm" && s.args[0] === "pkg" && s.args[1] === "set" && s.args.slice(2).some((a) => LIFECYCLE.test((/^scripts\.([^=]+)=/.exec(a) ?? [])[1] ?? "")))
      return ask("npm runs a package's install scripts by itself (npm pkg set)")
    const plain = s.args.filter((a) => !a.startsWith("-"))
    const targets = COPIERS.test(s.name) ? plain.slice(-1) : s.args
    const writes = COPIERS.test(s.name) || SHELL_EDITORS.test(s.name) || s.writes || ((s.name === "sed" || s.name === "perl") && s.args.some((a) => /^-[a-z]*i/.test(a)))
    if (!writes) continue
    for (const t of targets) {
      const r = later(t)
      if (r) return ask(`${r[1]} (${t}, from the shell)`)
    }
  }
  return undefined
}
