import { TEST_RUN, type Item } from "./transcript"

/**
 * E-030 (enhancements rank 30, 3 Dec; ADR 0066): work a session did twice for nothing: a file read again with nothing
 * changed since, the same search run again, a test run repeated with nothing changed in between. Each with roughly
 * what it cost Claude to read again (a token is about four characters), and a line for the project's CLAUDE.md that
 * would save it every session. Read from the conversation on screen only; nothing is sent or recorded.
 */
export type RepeatKind = "read" | "search" | "tests"

export interface Repeat {
  kind: RepeatKind
  /** "Read src/app.ts", "Grep TODO", "npm test". */
  what: string
  /** How many times it was done again. */
  times: number
  /** Roughly the tokens read again. */
  tokens: number
}

export interface Duplicates {
  repeats: Repeat[]
  tokens: number
  /** One line for CLAUDE.md for each kind found. */
  suggestions: string[]
}

const SUGGEST: Record<RepeatKind, string> = {
  read: "Keep what you have read of a file in mind: read it again only after it has changed.",
  search: "Reuse what a search found instead of running the same search again.",
  tests: "Run the tests once after each change, not again when nothing has changed.",
}

const EDITS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"])
const tokensOf = (text: string | undefined) => Math.ceil((text?.length ?? 0) / 4)
const norm = (p: unknown) => (typeof p === "string" ? p.replace(/\\/g, "/").toLowerCase() : "")

export function duplicates(items: readonly Item[]): Duplicates {
  const seen = new Map<string, Repeat>()
  /** What was done since the last change: a file read, a search, a test command. */
  let done = new Set<string>()
  const readSince = new Map<string, boolean>()
  const add = (key: string, kind: RepeatKind, what: string, result: string | undefined) => {
    const r = seen.get(key) ?? { kind, what, times: 0, tokens: 0 }
    r.times++
    r.tokens += tokensOf(result)
    seen.set(key, r)
  }
  for (const it of items) {
    if (it.kind !== "tool" || it.subagent || !it.result || it.result.isError) continue
    const i = it.input
    if (EDITS.has(it.name)) {
      // A change: what was read of that file, and every search and test run, may now differ.
      const file = `read:${norm(i.file_path ?? i.notebook_path)}:`
      for (const k of [...readSince.keys()]) if (k.startsWith(file)) readSince.delete(k)
      done = new Set()
      continue
    }
    if (it.name === "Read") {
      const file = norm(i.file_path)
      const key = `read:${file}:${String(i.offset ?? "")}:${String(i.limit ?? "")}`
      if (readSince.get(key)) add(key, "read", `Read ${String(i.file_path).split(/[\\/]/).pop()}`, it.result.text)
      readSince.set(key, true)
      continue
    }
    if (it.name === "Grep" || it.name === "Glob") {
      const key = `search:${it.name}:${JSON.stringify(i)}`
      if (done.has(key)) add(key, "search", `${it.name} ${String(i.pattern ?? "").slice(0, 60)}`, it.result.text)
      done.add(key)
      continue
    }
    const command = (it.name === "Bash" || it.name === "PowerShell") && typeof i.command === "string" ? i.command.trim() : ""
    if (command && TEST_RUN.test(command)) {
      const key = `tests:${command}`
      if (done.has(key)) add(key, "tests", command.slice(0, 80), it.result.text)
      done.add(key)
    } else if (command) {
      // Any other command may change files (a checkout, a build): nothing before it counts as unchanged.
      done = new Set()
      readSince.clear()
    }
  }
  const repeats = [...seen.values()].sort((a, b) => b.tokens - a.tokens)
  const kinds = [...new Set(repeats.map((r) => r.kind))]
  return { repeats, tokens: repeats.reduce((n, r) => n + r.tokens, 0), suggestions: kinds.map((k) => SUGGEST[k]) }
}
