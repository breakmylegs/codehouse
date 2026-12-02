/**
 * E-029 (enhancements rank 29, 2 Dec; ADR 0065): which lines of a commit came from an agent session, in the open Agent
 * Trace format (agent-trace.dev, schema v1: version, id, timestamp, files, vcs, tool), so "did a person or an agent
 * write this?" can be answered a year later by any tool that reads it. Kept as a git note on the commit under
 * refs/notes/agent-trace, beside D-030's lineage note, made the same way: Codehouse's own bookkeeping, no credentials,
 * never pushed.
 *
 *  - The record holds paths, line ranges, a hash of each range's text, the model's name, the tool and the session's id;
 *    never a prompt, a transcript or the text itself (invariant 12).
 *  - Lines are the commit's added and changed lines (1-based, inclusive), as git's diff of the commit says. A file the
 *    session wrote or edited with its own tools is "ai" with the model; a file the commit has that the session did not
 *    write (a person's change in the same commit) is "unknown", never claimed.
 */
import crypto from "node:crypto"
import { execFile } from "node:child_process"
import { withoutCredentials } from "./codehouse-action.js"

export const TRACE_REF = "agent-trace"
/** The schema's own form for its version (major.minor). */
export const TRACE_VERSION = "1.0"

export interface TraceRange {
  start_line: number
  end_line: number
  content_hash: string
}

export interface TraceRecord {
  version: string
  id: string
  timestamp: string
  vcs: { type: "git"; revision: string }
  tool: { name: string; version: string }
  files: Array<{
    path: string
    conversations: Array<{
      contributor: { type: "ai" | "unknown"; model_id?: string }
      ranges: TraceRange[]
      related?: Array<{ type: string; url: string }>
    }>
  }>
  metadata?: Record<string, unknown>
}

const hash = (lines: string[]) => `sha256:${crypto.createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16)}`

/** The added and changed lines of each file in a zero-context diff (git show --unified=0), with their text. */
export function addedRanges(diff: string): Array<{ path: string; ranges: Array<{ start: number; end: number; lines: string[] }> }> {
  const out: Array<{ path: string; ranges: Array<{ start: number; end: number; lines: string[] }> }> = []
  let file: (typeof out)[number] | undefined
  let range: { start: number; end: number; lines: string[] } | undefined
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) {
      const p = line.slice(4).trim()
      // A deleted file (+++ /dev/null) adds no lines, so it has no ranges and is dropped below.
      file = { path: p.replace(/^b\//, ""), ranges: [] }
      out.push(file)
      range = undefined
    } else if (line.startsWith("@@")) {
      const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line)
      const count = m ? Number(m[2] ?? "1") : 0
      range = file && m && count > 0 ? { start: Number(m[1]), end: Number(m[1]) + count - 1, lines: [] } : undefined
      if (range) file!.ranges.push(range)
    } else if (range && line.startsWith("+")) range.lines.push(line.slice(1))
  }
  return out.filter((f) => f.ranges.length)
}

/** The model as Agent Trace names one ("provider/model"), at most 250 characters. */
export const modelId = (model: string | undefined) =>
  !model ? undefined : (model.includes("/") ? model : model.startsWith("claude") ? `anthropic/${model}` : model).slice(0, 250)

export function traceRecord(o: {
  commit: string
  diff: string
  /** Whether the session wrote or edited this file (relative to the repository's top). */
  wrote: (path: string) => boolean
  model?: string
  sessionId: string
  toolVersion?: string
  now?: Date
  id?: string
}): TraceRecord {
  const model = modelId(o.model)
  return {
    version: TRACE_VERSION,
    id: o.id ?? crypto.randomUUID(),
    timestamp: (o.now ?? new Date()).toISOString(),
    vcs: { type: "git", revision: o.commit },
    tool: { name: "Codehouse", version: o.toolVersion ?? "unknown" },
    files: addedRanges(o.diff).map((f) => ({
      path: f.path,
      conversations: [
        {
          contributor: o.wrote(f.path) ? { type: "ai" as const, ...(model ? { model_id: model } : {}) } : { type: "unknown" as const },
          ranges: f.ranges.map((r) => ({ start_line: r.start, end_line: r.end, content_hash: hash(r.lines) })),
          related: [{ type: "session", url: `codehouse:session/${encodeURIComponent(o.sessionId)}` }],
        },
      ],
    })),
    metadata: { "dev.codehouse": { session: o.sessionId } },
  }
}

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile(
      "git",
      ["-c", "user.name=Codehouse", "-c", "user.email=codehouse@localhost", ...args],
      { cwd, windowsHide: true, timeout: 15_000, maxBuffer: 32 * 1024 * 1024, env: withoutCredentials(process.env) },
      (e, out) => (e ? reject(e) : resolve(String(out))),
    ),
  )
}

/** Writes the record for the commit at HEAD as its note; returns it, or nothing when it could not be made. */
export async function noteTrace(o: {
  cwd: string
  sessionId: string
  model?: string
  /** Whether the session wrote this file, given its full path. */
  wroteFile: (absPath: string) => boolean
  log: (line: string) => void
}): Promise<TraceRecord | undefined> {
  try {
    const commit = (await git(o.cwd, ["rev-parse", "HEAD"])).trim()
    if (!/^[0-9a-f]{40,64}$/.test(commit)) return undefined
    const top = (await git(o.cwd, ["rev-parse", "--show-toplevel"])).trim()
    const diff = await git(o.cwd, ["show", "--format=", "--unified=0", "--no-color", "--no-renames", "--no-ext-diff", commit])
    const rec = traceRecord({ commit, diff, wrote: (p) => o.wroteFile(`${top}/${p}`), ...(o.model ? { model: o.model } : {}), sessionId: o.sessionId })
    if (!rec.files.length) return undefined
    await git(o.cwd, ["notes", `--ref=${TRACE_REF}`, "add", "-f", "-m", JSON.stringify(rec), commit])
    return rec
  } catch (e) {
    o.log(`agent trace: no note (${(e as Error).message.split("\n")[0]?.slice(0, 160)})`)
    return undefined
  }
}

/** The record on a commit, or nothing. */
export async function readTrace(cwd: string, commit = "HEAD"): Promise<TraceRecord | undefined> {
  try {
    const r = JSON.parse(await git(cwd, ["notes", `--ref=${TRACE_REF}`, "show", commit])) as TraceRecord
    return r.version === TRACE_VERSION && Array.isArray(r.files) ? r : undefined
  } catch {
    return undefined
  }
}
