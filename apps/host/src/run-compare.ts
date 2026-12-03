/**
 * E-033 (enhancements rank 33, 3 Dec; ADR 0069): two runs of one prompt (C-044, each in its own worktree) compared file
 * by file, and a file taken from one into the run you keep. Two runs are often each right in different places; until
 * now you kept one whole run.
 *
 *  - Compared: every file either run changed since its branch left the base (committed or not) and the files it added,
 *    read from the two worktrees as they are now. Read only.
 *  - Taking a file is Codehouse's own write, at the computer only, recorded first: the file as it is in the other run
 *    replaces this run's (or is added). A path outside the worktree, or through a link out of it, is refused. It
 *    changes nothing in the other run and commits nothing.
 */
import fs from "node:fs"
import path from "node:path"
import { runGit, type RunGit } from "./conflict-check.js"
import { safeBranch } from "./branch-current.js"

export type FileState = "same" | "different" | "only-a" | "only-b"

export interface RunFile {
  path: string
  state: FileState
}

const MAX_BYTES = 1024 * 1024

/** The files a run changed since its branch left the base, committed or not, and those it added. */
export async function changedSince(worktree: string, base: string, run: RunGit = runGit): Promise<string[]> {
  if (!safeBranch(base)) return []
  const mb = (await run(worktree, ["merge-base", "HEAD", `refs/heads/${base}`])).stdout.trim()
  if (!/^[0-9a-f]{40,64}$/.test(mb)) return []
  const tracked = (await run(worktree, ["diff", "--name-only", "--no-renames", mb])).stdout
  const added = (await run(worktree, ["ls-files", "--others", "--exclude-standard"])).stdout
  return [...new Set(`${tracked}\n${added}`.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))]
}

/** A path inside a folder, as a full path, or nothing when it would lead out of it (by its name or a link). */
export function inside(root: string, rel: string): string | undefined {
  if (!rel || path.isAbsolute(rel) || /^[a-z]:/i.test(rel) || rel.split(/[\\/]/).some((s) => s === ".." || s === "")) return undefined
  const full = path.resolve(root, rel)
  const top = fs.realpathSync(root)
  let real: string
  try {
    real = fs.realpathSync(full)
  } catch {
    // Not there yet: its folder must be inside.
    try {
      real = path.join(fs.realpathSync(path.dirname(full)), path.basename(full))
    } catch {
      return full.toLowerCase().startsWith(path.resolve(root).toLowerCase() + path.sep) ? full : undefined
    }
  }
  const rel2 = path.relative(top.toLowerCase(), real.toLowerCase())
  return rel2.startsWith("..") || path.isAbsolute(rel2) ? undefined : full
}

const read = (root: string, rel: string): string | undefined => {
  const p = inside(root, rel)
  if (!p) return undefined
  try {
    const st = fs.statSync(p)
    return st.isFile() && st.size <= MAX_BYTES ? fs.readFileSync(p, "utf8") : undefined
  } catch {
    return undefined
  }
}

/** Each file either run changed, and how the two compare now. */
export async function compareRuns(a: { worktree: string; base: string }, b: { worktree: string; base: string }, run: RunGit = runGit): Promise<RunFile[]> {
  const files = [...new Set([...(await changedSince(a.worktree, a.base, run)), ...(await changedSince(b.worktree, b.base, run))])].sort()
  return files.map((p) => {
    const x = read(a.worktree, p)
    const y = read(b.worktree, p)
    const state: FileState = x === undefined ? "only-b" : y === undefined ? "only-a" : x === y ? "same" : "different"
    return { path: p, state }
  })
}

/** The two versions of one file, for the diff. */
export function runFile(a: string, b: string, rel: string): { a?: string; b?: string } {
  const x = read(a, rel)
  const y = read(b, rel)
  return { ...(x !== undefined ? { a: x } : {}), ...(y !== undefined ? { b: y } : {}) }
}

/** Copies a file as it is in the other run into this one (replacing or adding it). */
export function takeFile(from: string, to: string, rel: string): { ok: true } | { ok: false; error: string } {
  const src = inside(from, rel)
  const dst = inside(to, rel)
  if (!src || !dst) return { ok: false, error: "That file is not inside both runs' worktrees." }
  let text: Buffer
  try {
    const st = fs.statSync(src)
    if (!st.isFile() || st.size > MAX_BYTES) return { ok: false, error: "That file is not one Codehouse copies (a folder, or larger than 1 MB)." }
    text = fs.readFileSync(src)
  } catch {
    return { ok: false, error: "That file is not in the other run." }
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true })
  const tmp = `${dst}.codehouse-take`
  fs.writeFileSync(tmp, text)
  fs.renameSync(tmp, dst)
  return { ok: true }
}
