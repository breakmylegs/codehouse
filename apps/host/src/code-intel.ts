import fs from "node:fs"
import path from "node:path"
import type { PolicyEngine } from "@gatehouse/policy"
import { insideRoot } from "./files-api.js"
import type { LspOp } from "./lsp-client.js"
import type { TsOp } from "./ts-service.js"

/**
 * Code intelligence for Claude (the Companion's code_intel): where a name is defined, where it is used, and what is
 * wrong in a file, from TypeScript's own language service for TypeScript and JavaScript, and from a language server you
 * named in Settings for other files (G34). Read only, with the same checks as the file view's: the file must be in the
 * session's folder, not one the floor keeps from being read, and not too big; answers outside the folder are left
 * out, and paths are given from it. Nothing runs that the session could not run itself, and no IT is needed.
 */
export type CodeIntelOp = "definition" | "references" | "diagnostics" | "info"

export interface CodeIntelDeps {
  engine: Pick<PolicyEngine, "evaluate">
  ts: { ask: (op: TsOp, root: string, file: string, pos: number) => Promise<unknown> }
  lsp?: { has: (file: string) => boolean; ask: (op: LspOp, root: string, file: string, pos: number) => Promise<unknown> }
}

const MAX_TEXT = 1024 * 1024
const MAX_SHOWN = 50
const TS_FILE = /\.(m|c)?(t|j)sx?$/i

interface Place {
  file?: string
  line?: number
  column?: number
  text?: string
  message?: string
  severity?: string
}

/** A path as the system knows it (long names, links followed), or as given when it cannot be resolved. */
function realOf(p: string): string {
  try {
    return fs.realpathSync.native(p)
  } catch {
    return path.resolve(p)
  }
}

/** The offset of a 1-based line and column in the text, clamped to the line. */
export function offsetOf(text: string, line: number, column: number): number {
  let at = 0
  for (let n = 1; n < line; n++) {
    const next = text.indexOf("\n", at)
    if (next < 0) return text.length
    at = next + 1
  }
  const end = text.indexOf("\n", at)
  return Math.min(at + Math.max(0, column - 1), end < 0 ? text.length : end)
}

export async function codeIntel(
  d: CodeIntelDeps,
  root: string,
  op: CodeIntelOp,
  file: string,
  line = 1,
  column = 1,
): Promise<{ text: string; isError?: boolean }> {
  const where = insideRoot(root, file)
  if (!where.abs) return { text: where.error ?? "That file is not in this session's folder.", isError: true }
  const abs = where.abs
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return { text: `${file} is not there.`, isError: true }
  if (fs.statSync(abs).size > MAX_TEXT) return { text: `${file} is over 1 MB, so it is not read here.`, isError: true }
  const v = await d.engine.evaluate({ toolName: "Read", input: { file_path: abs } }, { cwd: root })
  if (v.outcome === "deny") return { text: `Not read: ${v.reason}`, isError: true }
  const useTs = TS_FILE.test(abs)
  if (!useTs && !d.lsp?.has(abs))
    return { text: `There is no language service for ${path.extname(abs) || "this kind of"} file here: TypeScript and JavaScript always, other languages when a language server is named for them in Settings. Use Grep instead.`, isError: true }
  const pos = op === "diagnostics" ? 0 : offsetOf(fs.readFileSync(abs, "utf8"), line, column)
  let result: unknown
  try {
    result = useTs ? await d.ts.ask(op, path.resolve(root), path.resolve(abs), pos) : await d.lsp!.ask(op, path.resolve(root), path.resolve(abs), pos)
  } catch (e) {
    return { text: `The language service could not answer: ${(e as Error).message}`, isError: true }
  }
  // The folder and each answer compared as real paths: a folder reached by another spelling of its path (a Windows
  // short 8.3 name, other letter case, a link) still keeps its own answers. path.relative ignores case on Windows.
  const realRoot = realOf(root)
  const fromRoot = (f: string) => path.relative(realRoot, realOf(f))
  const rel = (f: string) => fromRoot(f).split(path.sep).join("/")
  const inside = (p: Place) => {
    if (!p.file) return true
    const r = fromRoot(p.file)
    return r !== "" && !r.startsWith("..") && !path.isAbsolute(r)
  }
  if (op === "info") {
    const r = (result ?? {}) as { text?: string; docs?: string }
    return { text: r.text ? `${r.text}${r.docs ? `\n${r.docs}` : ""}` : `Nothing is known about the name at ${file}:${line}:${column}.` }
  }
  const places = (Array.isArray(result) ? (result as Place[]) : []).filter(inside)
  if (!places.length)
    return {
      text:
        op === "diagnostics"
          ? `No problems in ${file}.`
          : `No ${op === "definition" ? "definition" : "use"} found for the name at ${file}:${line}:${column} inside this folder. Check the line and column point at the name.`,
    }
  const shown = places.slice(0, MAX_SHOWN).map((p) => {
    const at = `${p.file ? rel(p.file) : file}:${p.line ?? "?"}${p.column ? `:${p.column}` : ""}`
    const words = p.message ?? p.text
    return `- ${at}${p.severity ? ` ${p.severity}` : ""}${words ? `: ${String(words).replace(/\s+/g, " ").trim().slice(0, 200)}` : ""}`
  })
  const head =
    op === "diagnostics"
      ? `${places.length} problem(s) in ${file}:`
      : op === "definition"
        ? `Defined at:`
        : `${places.length} use(s):`
  return { text: [head, ...shown, ...(places.length > MAX_SHOWN ? [`and ${places.length - MAX_SHOWN} more`] : [])].join("\n") }
}
