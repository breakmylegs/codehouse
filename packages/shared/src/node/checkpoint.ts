import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { structuredPatch } from "diff"
import { execFileOffThreadAsync } from "./off-thread-exec.js"
import { quietStart } from "./quiet-start.js"

// N36, FI-163: started by a worker thread on Windows, so git's CreateProcess does not hold the Host's event loop.
const run = execFileOffThreadAsync

export interface CheckpointOptions {
  cwd: string
  sessionId: string
  label: string
  /** Globs (git pathspec glob syntax, case-insensitive) that are never captured, such as secrets files. */
  excludeGlobs?: readonly string[]
  now?: () => Date
}

export interface Checkpoint {
  ref: string
  commit: string
  label: string
  createdAt: string
  /** HEAD when the checkpoint was taken. Undefined in a repository with no commits yet. */
  base?: string
}

export class CheckpointError extends Error {}

const GIT_IDENTITY = {
  GIT_AUTHOR_NAME: "Gatehouse",
  GIT_AUTHOR_EMAIL: "gatehouse@localhost",
  GIT_COMMITTER_NAME: "Gatehouse",
  GIT_COMMITTER_EMAIL: "gatehouse@localhost",
}

const REF_PREFIX = "refs/gatehouse/checkpoints/"

export function safeSegment(text: string): string {
  const cleaned = text.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "")
  return cleaned === "" ? "session" : cleaned.slice(0, 64)
}

function cleanLabel(label: string): string {
  const printable = [...label]
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c))
    .join("")
  return printable.replace(/\s+/g, " ").trim().slice(0, 200) || "checkpoint"
}

/**
 * G27: undo points for a folder that is not in git. Codehouse keeps a git store of its own for it, in its data folder
 * (never in the folder itself), and every git call on that folder goes there through GIT_DIR and GIT_WORK_TREE. Off
 * until the Host names the place (`useShadowCheckpoints`).
 */
let shadowRoot: string | undefined
const shadowEnv = new Map<string, NodeJS.ProcessEnv>()
const keyOf = (dir: string) => path.resolve(dir).toLowerCase()
const envFor = (cwd: string): NodeJS.ProcessEnv => shadowEnv.get(keyOf(cwd)) ?? {}

export function useShadowCheckpoints(dir: string | undefined): void {
  shadowRoot = dir
  shadowEnv.clear()
}

/** The most files a folder outside git may hold for Codehouse to keep undo points for it. */
export const SHADOW_MAX_FILES = 20_000
/** Never kept: what is rebuilt from elsewhere, and is often huge. */
const SHADOW_IGNORES = [
  "node_modules/",
  ".venv/",
  "venv/",
  "__pycache__/",
  ".next/",
  ".turbo/",
  "dist/",
  "build/",
  "out/",
  "target/",
  "bin/",
  "obj/",
  "coverage/",
  ".git/",
]

/** The links and junctions under a folder (never followed), and how many files it holds, stopping past the cap. */
function scanFolder(top: string): { links: string[]; files: number } {
  const links: string[] = []
  let files = 0
  const skip = new Set(SHADOW_IGNORES.map((s) => s.replace(/\/$/, "")))
  const walk = (dir: string) => {
    if (files > SHADOW_MAX_FILES) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.isSymbolicLink()) {
        links.push(path.relative(top, full).split(path.sep).join("/"))
        continue
      }
      if (e.isDirectory()) {
        if (!skip.has(e.name)) walk(full)
      } else if (++files > SHADOW_MAX_FILES) return
    }
  }
  walk(top)
  return { links, files }
}

/** A folder too broad to keep undo points for: a drive's root, your profile folder or above it, or Windows itself. */
function tooBroad(top: string): boolean {
  const t = keyOf(top)
  const home = keyOf(os.homedir())
  return (
    path.parse(top).root.toLowerCase() === t ||
    home === t ||
    home.startsWith(t.endsWith(path.sep) ? t : t + path.sep) ||
    t.startsWith(keyOf(process.env.SystemRoot ?? "C:\\Windows"))
  )
}

/**
 * The folder's own store, opened (and, to write, made) in the data folder. Reading never makes one: a folder with no
 * undo points yet has none. Making one refuses a folder too broad or too big, sets the store to keep bytes as they
 * are (no line-ending changes), and leaves out the heavy folders and every link or junction.
 */
async function shadowTop(cwd: string, forWrite: boolean): Promise<string> {
  if (!shadowRoot) throw new CheckpointError("Not a git repository")
  let top: string
  try {
    top = fs.realpathSync.native(cwd)
  } catch {
    throw new CheckpointError("The folder is not there")
  }
  const dir = path.join(
    shadowRoot,
    crypto.createHash("sha256").update(keyOf(top)).digest("hex").slice(0, 16),
  )
  const env = { GIT_DIR: dir, GIT_WORK_TREE: top }
  const made = fs.existsSync(path.join(dir, "HEAD"))
  if (!made && !forWrite) throw new CheckpointError("This folder has no undo points yet")
  if (forWrite) {
    if (tooBroad(top))
      throw new CheckpointError("This folder is too broad for Codehouse to keep undo points for it")
    const { links, files } = scanFolder(top)
    if (files > SHADOW_MAX_FILES)
      throw new CheckpointError(
        `This folder holds over ${SHADOW_MAX_FILES.toLocaleString("en-GB")} files, too many to keep undo points for outside git`,
      )
    if (!made) {
      fs.mkdirSync(dir, { recursive: true })
      await git(top, ["init", "--quiet"], env)
      await git(top, ["config", "core.autocrlf", "false"], env)
      await git(top, ["config", "core.safecrlf", "false"], env)
      fs.writeFileSync(path.join(dir, "codehouse-folder.txt"), `${top}\n`)
    }
    fs.mkdirSync(path.join(dir, "info"), { recursive: true })
    fs.writeFileSync(
      path.join(dir, "info", "exclude"),
      [...SHADOW_IGNORES, ...links.map((l) => `/${l}`)].join("\n") + "\n",
    )
  }
  shadowEnv.set(keyOf(top), env)
  return top
}

/**
 * Why a git call failed, in one line. Audit, 18 Dec: git can fail with nothing on stderr (killed, or a code and no
 * words), which logged "git init failed: " and nothing more; then it is the error's own message, with the exit code.
 */
export function gitFailure(e: unknown): string {
  const err = e as { stderr?: string; message?: string; code?: number | string; signal?: string | null }
  const said = (err.stderr ?? "").trim().split("\n")[0]
  if (said) return said
  const how = err.signal ? `stopped by ${err.signal}` : err.code !== undefined ? `exit code ${err.code}` : ""
  const msg = (err.message ?? "").trim().split("\n")[0] ?? ""
  return [msg, how].filter(Boolean).join(", ") || "no reason given"
}

// N36: every checkpoint (one per edit, in the floor hook) starts git several times; with no console, not a hidden one.
// core.fsmonitor off, so git starts no program of its own.
const QUIET = ["-c", "core.fsmonitor=false"]

async function git(cwd: string, args: string[], env: NodeJS.ProcessEnv = {}): Promise<string> {
  try {
    const { stdout } = await run("git", [...QUIET, ...args], {
      cwd,
      env: { ...process.env, ...GIT_IDENTITY, ...envFor(cwd), ...env },
      maxBuffer: 64 * 1024 * 1024,
      ...quietStart(),
    })
    return stdout.trim()
  } catch (e) {
    throw new CheckpointError(`git ${args[0]} failed: ${gitFailure(e)}`)
  }
}

/** Like git(), but returns stdout exactly as git wrote it (needed for -z output). */
async function gitRaw(cwd: string, args: string[], env: NodeJS.ProcessEnv = {}): Promise<string> {
  try {
    const { stdout } = await run("git", [...QUIET, ...args], {
      cwd,
      env: { ...process.env, ...GIT_IDENTITY, ...envFor(cwd), ...env },
      maxBuffer: 64 * 1024 * 1024,
      ...quietStart(),
    })
    return stdout
  } catch (e) {
    throw new CheckpointError(`git ${args[0]} failed: ${gitFailure(e)}`)
  }
}

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(".", "")
}

/**
 * The top of the repository the folder is in, or (G27) the folder itself when it is in no repository and Codehouse
 * keeps undo points for it. `forWrite` is set only when a checkpoint is being made.
 */
async function repoTop(cwd: string, forWrite = false): Promise<string> {
  if (shadowEnv.has(keyOf(cwd)) && !forWrite) return path.resolve(cwd)
  try {
    if (!shadowEnv.has(keyOf(cwd))) return await git(cwd, ["rev-parse", "--show-toplevel"])
  } catch (e) {
    if (!shadowRoot) throw e
  }
  return shadowTop(cwd, forWrite)
}

async function headOf(top: string): Promise<string | undefined> {
  try {
    return await git(top, ["rev-parse", "--verify", "HEAD"])
  } catch {
    return undefined
  }
}

/**
 * Builds a tree of the working tree (tracked changes, untracked files, no ignored files, none of
 * excludeGlobs) in a throw-away index, so the real index and working tree are never touched.
 */
async function snapshotTree(
  top: string,
  base: string | undefined,
  excludeGlobs: readonly string[] | undefined,
): Promise<string> {
  const indexFile = path.join(
    os.tmpdir(),
    `gh-index-${process.pid}-${Math.random().toString(36).slice(2)}`,
  )
  const env = { GIT_INDEX_FILE: indexFile }
  try {
    if (base) await git(top, ["read-tree", base], env)
    // A glob from a root (//wsl$/..., C:/...) names nothing in a repository, and git refuses it as outside one.
    const pathspecs = (excludeGlobs ?? []).filter((g) => !/^(?:\/|[A-Za-z]:)/.test(g)).map((g) => `:(exclude,glob,icase)${g}`)
    await git(top, ["add", "-A", "--", ".", ...pathspecs], env)
    return await git(top, ["write-tree"], env)
  } finally {
    fs.rmSync(indexFile, { force: true })
  }
}

/**
 * Records the working tree as a commit under refs/gatehouse/checkpoints/<session>/<timestamp>
 * without touching the working tree, the real index or HEAD. It uses a throw-away index, so it
 * also captures untracked files, and honours .gitignore.
 */
export async function createCheckpoint(opts: CheckpointOptions): Promise<Checkpoint> {
  const now = (opts.now ?? (() => new Date()))()
  const label = cleanLabel(opts.label)
  const top = await repoTop(opts.cwd, true)
  const base = await headOf(top)
  const tree = await snapshotTree(top, base, opts.excludeGlobs)
  const commit = await git(top, [
    "commit-tree",
    tree,
    ...(base ? ["-p", base] : []),
    "-m",
    `gatehouse checkpoint: ${label}`,
  ])
  const prefix = `${REF_PREFIX}${safeSegment(opts.sessionId)}/${stamp(now)}`
  let ref = prefix
  for (let n = 2; n < 100; n++) {
    try {
      await git(top, ["rev-parse", "--verify", "--quiet", ref])
      ref = `${prefix}-${n}`
    } catch {
      break
    }
  }
  await git(top, ["update-ref", "--create-reflog", "-m", label, ref, commit])
  return { ref, commit, label, createdAt: now.toISOString(), ...(base ? { base } : {}) }
}

/** Checkpoints for a session, newest first. */
export async function listCheckpoints(cwd: string, sessionId?: string): Promise<Checkpoint[]> {
  const top = await repoTop(cwd)
  const scope = sessionId ? `${REF_PREFIX}${safeSegment(sessionId)}/` : REF_PREFIX
  const out = await git(top, [
    "for-each-ref",
    "--sort=-creatordate",
    "--format=%(refname)%09%(objectname)%09%(creatordate:iso-strict)%09%(contents:subject)",
    scope,
  ])
  if (out === "") return []
  return out
    .split("\n")
    .map((line) => {
      const [ref = "", commit = "", createdAt = "", subject = ""] = line.split("\t")
      return { ref, commit, createdAt: stampedAt(ref) ?? createdAt, label: subject.replace(/^gatehouse checkpoint: /, "") }
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/**
 * When a checkpoint was made, to the millisecond, from its ref's name (`stamp`). Git's own date is to the second, so
 * a checkpoint made just after some edits, in the same second, read as made before them, and a rebuild started from it.
 */
function stampedAt(ref: string): string | undefined {
  const m = /\/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z(?:-\d+)?$/.exec(ref)
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.${m[7]}Z` : undefined
}

export type FileChange = "added" | "modified" | "deleted"

export interface RestorePreview {
  ref: string
  commit: string
  /** What restoring would do: "added" means the file comes back, "deleted" means a file made since is removed. */
  changes: { path: string; change: FileChange }[]
  /** Unified diff from the current state to the checkpoint, cut at 200 KB. */
  diff: string
  truncated: boolean
}

const MAX_DIFF_CHARS = 200_000

function assertOurRef(ref: string): void {
  if (!ref.startsWith(REF_PREFIX) || ref.includes("..") || /[\s~^:?*[\\]/.test(ref)) {
    throw new CheckpointError("Not a Gatehouse checkpoint reference")
  }
}

interface RawChange {
  path: string
  change: FileChange
}

/** Name and status of every file that differs between the current working tree and a checkpoint. */
async function changesToCheckpoint(
  top: string,
  commit: string,
  excludeGlobs: readonly string[] | undefined,
): Promise<{ currentTree: string; changes: RawChange[] }> {
  const base = await headOf(top)
  const currentTree = await snapshotTree(top, base, excludeGlobs)
  // Direction: current -> checkpoint. "A" exists only in the checkpoint, "D" only in the working tree.
  const out = await gitRaw(top, [
    "diff-tree",
    "-r",
    "--name-status",
    "-z",
    "--no-renames",
    currentTree,
    commit,
  ])
  const parts = out.split("\0").filter((p) => p !== "")
  const changes: RawChange[] = []
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const status = parts[i]
    const file = parts[i + 1] as string
    const change: FileChange | undefined =
      status === "A"
        ? "added"
        : status === "D"
          ? "deleted"
          : status === "M" || status === "T"
            ? "modified"
            : undefined
    if (change) changes.push({ path: file, change })
  }
  return { currentTree, changes }
}

/** Shows what restoring a checkpoint would change, without changing anything. */
export async function previewRestore(
  cwd: string,
  ref: string,
  excludeGlobs?: readonly string[],
): Promise<RestorePreview> {
  assertOurRef(ref)
  const top = await repoTop(cwd)
  const commit = await git(top, ["rev-parse", "--verify", `${ref}^{commit}`])
  const { currentTree, changes } = await changesToCheckpoint(top, commit, excludeGlobs)
  let diff = await gitRaw(top, ["diff", "--no-color", "--no-ext-diff", currentTree, commit])
  const truncated = diff.length > MAX_DIFF_CHARS
  if (truncated) diff = diff.slice(0, MAX_DIFF_CHARS)
  return { ref, commit, changes, diff, truncated }
}

export interface RestoreResult {
  restored: string[]
  deleted: string[]
  /** A checkpoint of the state just before the restore, so the restore can itself be undone. */
  safety: Checkpoint
}

/**
 * Puts the working tree back as it was at a checkpoint. It first saves a safety checkpoint, then
 * rewrites the files that differ and deletes the files made since. Files that checkpoints never hold
 * (ignored files and the exclude globs, such as secrets) are not touched. The real index is not changed.
 * Needs `confirm: true`, which the caller sets only after showing the preview to the user.
 */
export async function restoreCheckpoint(opts: {
  cwd: string
  ref: string
  sessionId: string
  confirm: boolean
  excludeGlobs?: readonly string[]
}): Promise<RestoreResult> {
  if (opts.confirm !== true) throw new CheckpointError("Restoring needs explicit confirmation")
  assertOurRef(opts.ref)
  const top = await repoTop(opts.cwd)
  const commit = await git(top, ["rev-parse", "--verify", `${opts.ref}^{commit}`])
  const safety = await createCheckpoint({
    cwd: top,
    sessionId: opts.sessionId,
    label: `before restoring ${opts.ref.slice(REF_PREFIX.length)}`,
    excludeGlobs: opts.excludeGlobs,
  })
  const { changes } = await changesToCheckpoint(top, commit, opts.excludeGlobs)
  const toWrite = changes.filter((c) => c.change !== "deleted").map((c) => c.path)
  for (let i = 0; i < toWrite.length; i += 100) {
    const chunk = toWrite.slice(i, i + 100)
    await git(top, ["restore", `--source=${commit}`, "--worktree", "--", ...chunk])
  }
  const deleted: string[] = []
  // git prints the top folder with forward slashes. Compare like with like before deleting anything.
  const topDir = path.resolve(top)
  for (const c of changes.filter((x) => x.change === "deleted")) {
    const target = path.resolve(topDir, c.path)
    if (target !== topDir && target.startsWith(topDir + path.sep)) {
      fs.rmSync(target, { force: true })
      deleted.push(c.path)
    }
  }
  return { restored: toWrite, deleted, safety }
}

export interface ChangeSince {
  path: string
  /** From the checkpoint to now: "added" was made since, "deleted" was removed since. */
  change: FileChange
  added: number
  removed: number
  binary: boolean
  /** This file's unified diff from the checkpoint to now, cut at 40 KB. */
  diff: string
}

const MAX_FILE_DIFF = 40_000

/**
 * What changed in the working tree since a checkpoint, file by file with its diff: the Changes pane. Nothing is
 * changed. Files that checkpoints never hold (ignored files and excludeGlobs, such as secrets) are not listed.
 */
export async function changesSince(
  cwd: string,
  ref: string,
  excludeGlobs?: readonly string[],
): Promise<{ ref: string; commit: string; files: ChangeSince[]; truncated: boolean }> {
  assertOurRef(ref)
  const top = await repoTop(cwd)
  const commit = await git(top, ["rev-parse", "--verify", `${ref}^{commit}`])
  const currentTree = await snapshotTree(top, await headOf(top), excludeGlobs)
  // Direction: checkpoint -> now.
  const status = (
    await gitRaw(top, [
      "diff-tree",
      "-r",
      "--name-status",
      "-z",
      "--no-renames",
      commit,
      currentTree,
    ])
  )
    .split("\0")
    .filter((p) => p !== "")
  const files: ChangeSince[] = []
  for (let i = 0; i + 1 < status.length; i += 2) {
    const s = status[i]
    const change: FileChange | undefined =
      s === "A" ? "added" : s === "D" ? "deleted" : s === "M" || s === "T" ? "modified" : undefined
    if (change)
      files.push({
        path: status[i + 1] as string,
        change,
        added: 0,
        removed: 0,
        binary: false,
        diff: "",
      })
  }
  const byPath = new Map(files.map((f) => [f.path, f]))
  const numstat = await gitRaw(top, [
    "diff-tree",
    "-r",
    "--numstat",
    "-z",
    "--no-renames",
    commit,
    currentTree,
  ])
  for (const entry of numstat.split("\0").filter((p) => p !== "")) {
    const [a = "", r = "", ...rest] = entry.split("\t")
    const f = byPath.get(rest.join("\t"))
    if (!f) continue
    f.binary = a === "-"
    f.added = Number(a) || 0
    f.removed = Number(r) || 0
  }
  const full = await gitRaw(top, [
    "-c",
    "core.quotePath=false",
    "diff",
    "--no-color",
    "--no-ext-diff",
    "--no-renames",
    commit,
    currentTree,
  ])
  let total = 0
  let truncated = false
  const head = "diff --git a/"
  const sections = full.split(/^(?=diff --git )/m).filter((x) => x.startsWith("diff --git "))
  sections.forEach((section, i) => {
    const first = section.slice(0, section.indexOf("\n"))
    // "diff --git a/<p> b/<p>": the same path twice, as nothing is renamed.
    const p = first.slice(head.length, head.length + (first.length - head.length - 3) / 2)
    const f = byPath.get(p) ?? files[i]
    if (!f) return
    let text = section
    if (text.length > MAX_FILE_DIFF) {
      text = text.slice(0, MAX_FILE_DIFF)
      truncated = true
    }
    if (total + text.length > MAX_DIFF_CHARS) {
      truncated = true
      return
    }
    total += text.length
    f.diff = text
  })
  return { ref, commit, files, truncated }
}

/**
 * Puts some files back as they were at a checkpoint: the Changes pane's Undo for one file. Only files that differ
 * from the checkpoint can be named. A safety checkpoint is taken first, so the undo can itself be undone. A file
 * made since the checkpoint is deleted; one changed or removed since is written back.
 */
export async function restoreFiles(opts: {
  cwd: string
  ref: string
  paths: readonly string[]
  sessionId: string
  confirm: boolean
  excludeGlobs?: readonly string[]
}): Promise<RestoreResult> {
  if (opts.confirm !== true) throw new CheckpointError("Undoing needs explicit confirmation")
  assertOurRef(opts.ref)
  const top = await repoTop(opts.cwd)
  const commit = await git(top, ["rev-parse", "--verify", `${opts.ref}^{commit}`])
  const { changes } = await changesToCheckpoint(top, commit, opts.excludeGlobs)
  const wanted = new Set(opts.paths)
  const chosen = changes.filter((c) => wanted.has(c.path))
  if (chosen.length !== wanted.size)
    throw new CheckpointError("Only files that changed since the checkpoint can be undone")
  const safety = await createCheckpoint({
    cwd: top,
    sessionId: opts.sessionId,
    label: `before undoing ${chosen.length} file${chosen.length === 1 ? "" : "s"}`,
    excludeGlobs: opts.excludeGlobs,
  })
  const toWrite = chosen.filter((c) => c.change !== "deleted").map((c) => c.path)
  if (toWrite.length)
    await git(top, ["restore", `--source=${commit}`, "--worktree", "--", ...toWrite])
  const deleted: string[] = []
  const topDir = path.resolve(top)
  for (const c of chosen.filter((x) => x.change === "deleted")) {
    const target = path.resolve(topDir, c.path)
    if (target !== topDir && target.startsWith(topDir + path.sep)) {
      fs.rmSync(target, { force: true })
      deleted.push(c.path)
    }
  }
  return { restored: toWrite, deleted, safety }
}

/** The largest text either side of a file's diff may be: the diff view opens files up to this size. */
export const MAX_VERSION_BYTES = 5 * 1024 * 1024

/**
 * One changed file's text as it was at a checkpoint and as it is now, for the side-by-side diff (B11). Only a file
 * the Changes pane lists (so never an ignored or excluded file such as a secret), only text, and only up to
 * MAX_VERSION_BYTES on each side. Nothing is changed.
 */
export async function fileVersions(
  cwd: string,
  ref: string,
  file: string,
  excludeGlobs?: readonly string[],
): Promise<{ path: string; change: FileChange; before?: string; after?: string }> {
  const { commit, files } = await changesSince(cwd, ref, excludeGlobs)
  const f = files.find((x) => x.path === file)
  if (!f)
    throw new CheckpointError("That file is not one this session changed since the checkpoint.")
  if (f.binary) throw new CheckpointError("That file is not text, so there is nothing to compare.")
  const top = await repoTop(cwd)
  let before: string | undefined
  if (f.change !== "added") {
    const size = Number(await git(top, ["cat-file", "-s", `${commit}:${f.path}`]))
    if (!(size <= MAX_VERSION_BYTES))
      throw new CheckpointError("That file is too large to compare here.")
    before = await gitRaw(top, ["cat-file", "blob", `${commit}:${f.path}`])
  }
  let after: string | undefined
  if (f.change !== "deleted") {
    const full = path.join(top, ...f.path.split("/"))
    if (fs.statSync(full).size > MAX_VERSION_BYTES)
      throw new CheckpointError("That file is too large to compare here.")
    after = fs.readFileSync(full, "utf8")
  }
  return {
    path: f.path,
    change: f.change,
    ...(before !== undefined ? { before } : {}),
    ...(after !== undefined ? { after } : {}),
  }
}

/** One change in a file between a checkpoint and now: where it is in each, and the lines on each side. */
export interface Hunk {
  /** First line in the file as it was (1-based) and how many lines there; 0 lines for an addition. */
  beforeStart: number
  beforeLines: number
  /** The same for the file as it is now; 0 lines for a removal. */
  afterStart: number
  afterLines: number
}

/** The changes between two texts, each on its own (no context lines), in order. */
export function hunksOf(before: string, after: string): Hunk[] {
  const patch = structuredPatch("a", "b", before, after, "", "", { context: 0 })
  return patch.hunks.map((h) => ({
    beforeStart: h.oldStart,
    beforeLines: h.oldLines,
    afterStart: h.newStart,
    afterLines: h.newLines,
  }))
}

/** sha256 of a text, so a change can be undone only against the version that was shown. */
export const textHash = (text: string): string =>
  crypto.createHash("sha256").update(text, "utf8").digest("hex")

/**
 * Puts back one change in a file as it was at a checkpoint, leaving its other changes (B12). Only a file the Changes
 * pane lists, only text, only against the very version that was shown (`afterHash`), and after a safety checkpoint,
 * so the undo can itself be undone. Needs `confirm: true`.
 */
export async function revertHunk(opts: {
  cwd: string
  ref: string
  path: string
  hunk: number
  afterHash: string
  sessionId: string
  confirm: boolean
  excludeGlobs?: readonly string[]
}): Promise<{ path: string; safety: Checkpoint; left: number }> {
  if (opts.confirm !== true) throw new CheckpointError("Undoing needs explicit confirmation")
  const v = await fileVersions(opts.cwd, opts.ref, opts.path, opts.excludeGlobs)
  if (v.change !== "modified" || v.before === undefined || v.after === undefined)
    throw new CheckpointError(
      "Only a file that was changed, not made or removed, has changes to undo one by one.",
    )
  if (textHash(v.after) !== opts.afterHash)
    throw new CheckpointError(
      "The file changed since it was shown. Look again, then choose the change.",
    )
  const hunks = hunksOf(v.before, v.after)
  const h = hunks[opts.hunk]
  if (!Number.isInteger(opts.hunk) || !h)
    throw new CheckpointError("There is no such change in that file.")
  const split = (t: string) => t.split(/(?<=\n)/)
  const beforeLines = split(v.before)
  const afterLines = split(v.after)
  // A start is the 1-based line where the change sits on that side, even when it has no lines there (the diff
  // package numbers an empty side by where its lines would go).
  const from = Math.max(0, h.afterStart - 1)
  const at = Math.max(0, h.beforeStart - 1)
  const restored = beforeLines.slice(at, at + h.beforeLines)
  const next = [
    ...afterLines.slice(0, from),
    ...restored,
    ...afterLines.slice(from + h.afterLines),
  ].join("")
  const top = await repoTop(opts.cwd)
  const safety = await createCheckpoint({
    cwd: top,
    sessionId: opts.sessionId,
    label: `before undoing a change in ${v.path}`,
    excludeGlobs: opts.excludeGlobs,
  })
  const full = path.join(top, ...v.path.split("/"))
  const tmp = `${full}.codehouse-undo-${process.pid}`
  fs.writeFileSync(tmp, next)
  fs.renameSync(tmp, full)
  return { path: v.path, safety, left: hunks.length - 1 }
}
