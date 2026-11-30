/**
 * /init and /security-review. A session whose Claude Code offers the command gets it as typed; otherwise Claude is asked
 * in words to do the same. Either way what Claude then writes or runs goes through your rules like any call: a new or
 * changed CLAUDE.md is shown to you before it is written (D-059).
 */

/** What D-062's local analysis found on the lines the session changed. */
export interface LocalFinding {
  file: string
  line: number
  severity: string
  title: string
}

export type BuiltinCommand = "init" | "security-review"

const INIT = [
  "Look through this project and write a CLAUDE.md at its root for future sessions: how to build, test and lint it, how the code is laid out,",
  "and the conventions it follows. Keep it short and specific to this project, and do not repeat what any file makes obvious.",
  "If a CLAUDE.md is already there, suggest improvements to it rather than starting again.",
].join(" ")

const REVIEW = [
  "Do a security review of the changes on the current branch that are not on its base branch yet (use git to find them).",
  "Look for injection, broken authentication or authorisation, secrets in code, unsafe deserialisation, path traversal,",
  "weak cryptography and data that leaks. Report only what you are confident is a real, exploitable problem, each with",
  "the file and line, why it matters and how to fix it, most severe first. Do not change any file.",
].join(" ")

/** The prompt to send for the command, with what you typed after it. */
export function builtinPrompt(
  name: BuiltinCommand,
  offered: boolean,
  arg: string,
  local: readonly LocalFinding[] = [],
): string {
  if (offered) return arg ? `/${name} ${arg}` : `/${name}`
  const base = name === "init" ? INIT : REVIEW
  const findings = name === "security-review" && local.length ? `\n\nCodehouse's own check of the lines this session changed found these; confirm or rule out each one:\n${findingLines(local)}` : ""
  return `${base}${arg ? `\n\n${arg}` : ""}${findings}`
}

/** The local findings, one to a line, at most 20. */
export function findingLines(local: readonly LocalFinding[]): string {
  const lines = local.slice(0, 20).map((f) => `- ${f.severity}: ${f.title}, ${f.file} line ${f.line}`)
  return local.length > 20 ? `${lines.join("\n")}\n- and ${local.length - 20} more` : lines.join("\n")
}
