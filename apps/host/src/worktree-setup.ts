/**
 * E-012 (enhancements rank 12, 1 Dec; ADR 0048): a new worktree set up the way you set it up by hand. Kept by project in
 * Codehouse's settings (`worktreeSetup`, yours, never the repository's): whether to run your own Setup actions (T-091)
 * in it, which untracked files to copy into it (`.env.local`, say), and a command to run before it is removed.
 *
 *  - Copied by Codehouse itself, never read by a session, so a copied secret stays out of every transcript; only a
 *    relative path inside the repository, a file that exists there, at most 5 MB, never over a file already there.
 *  - Each command runs as a Codehouse action (codehouse-action.ts): judged by the rules as the same command from the
 *    session would be, on the card when it asks, without credentials, recorded with its outcome.
 *  - A repository's own actions (.codehouse/actions.json) are someone else's words and never run by themselves (T-091).
 */
import fs from "node:fs"
import path from "node:path"
import type { ActionRequest, ActionResult } from "./codehouse-action.js"
import type { ProjectAction } from "./project-actions.js"

export interface WorktreeSetup {
  /** Run your Setup actions for the project in each new worktree. */
  run?: boolean
  /** Untracked files to copy from the repository into each new worktree, relative to its top. */
  copy?: string[]
  /** A command run in a worktree before it is removed. */
  teardown?: string
}

const MAX_COPY = 20
const MAX_BYTES = 5 * 1024 * 1024

/** A stored setting, checked; anything else is left out. */
export function checkWorktreeSetup(v: unknown): WorktreeSetup {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {}
  const copy = Array.isArray(o.copy)
    ? o.copy.filter((f): f is string => typeof f === "string" && safeRelative(f)).slice(0, MAX_COPY)
    : []
  const teardown = typeof o.teardown === "string" && o.teardown.trim() && o.teardown.length <= 2000 && !/[\r\n]/.test(o.teardown) ? o.teardown.trim() : undefined
  return { ...(o.run === true ? { run: true } : {}), ...(copy.length ? { copy } : {}), ...(teardown ? { teardown } : {}) }
}

/** A path relative to the repository's top that stays inside it. */
export function safeRelative(f: string): boolean {
  const p = f.trim()
  if (!p || p.length > 260 || path.isAbsolute(p) || /^[a-z]:/i.test(p) || p.startsWith("\\\\")) return false
  return !p.split(/[\\/]+/).some((s) => s === ".." || s === "") && !/[\0<>"|?*]/.test(p)
}

/** Copies the listed files from `repo` to `worktree`: what was copied, and what was not and why. */
export function copyListed(repo: string, worktree: string, list: string[]): { copied: string[]; skipped: Array<{ file: string; why: string }> } {
  const copied: string[] = []
  const skipped: Array<{ file: string; why: string }> = []
  const top = fs.realpathSync(repo)
  for (const f of list) {
    if (!safeRelative(f)) {
      skipped.push({ file: f, why: "not a path inside the repository" })
      continue
    }
    const from = path.join(repo, f)
    const to = path.join(worktree, f)
    let real: string
    try {
      real = fs.realpathSync(from)
    } catch {
      skipped.push({ file: f, why: "not there" })
      continue
    }
    // A link out of the repository is not followed.
    const rel = path.relative(top.toLowerCase(), real.toLowerCase())
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      skipped.push({ file: f, why: "it leads outside the repository" })
      continue
    }
    const st = fs.statSync(real)
    if (!st.isFile()) skipped.push({ file: f, why: "not a file" })
    else if (st.size > MAX_BYTES) skipped.push({ file: f, why: "larger than 5 MB" })
    else if (fs.existsSync(to)) skipped.push({ file: f, why: "already in the worktree" })
    else {
      fs.mkdirSync(path.dirname(to), { recursive: true })
      fs.copyFileSync(real, to, fs.constants.COPYFILE_EXCL)
      copied.push(f)
    }
  }
  return { copied, skipped }
}

/** What a set-up did, a line each, for the session's notice. */
export async function setUpWorktree(o: {
  sessionId: string
  repo: string
  worktree: string
  project: string
  setup: WorktreeSetup
  actions: ProjectAction[]
  level: ActionRequest["level"]
  run?: (r: ActionRequest) => Promise<ActionResult>
}): Promise<string[]> {
  const lines: string[] = []
  if (o.setup.copy?.length) {
    const { copied, skipped } = copyListed(o.repo, o.worktree, o.setup.copy)
    if (copied.length) lines.push(`Copied ${copied.join(", ")}.`)
    for (const s of skipped) lines.push(`Not copied ${s.file}: ${s.why}.`)
  }
  if (o.setup.run) {
    const steps = o.actions.filter((a) => a.kind === "setup")
    if (steps.length && !o.run) lines.push("Your Setup actions were not run: Codehouse cannot run actions here.")
    for (const a of steps) {
      if (!o.run) break
      const r = await o.run({ sessionId: o.sessionId, cwd: o.worktree, project: o.project, command: a.command, why: `setting up the new worktree (${a.name})`, level: o.level })
      lines.push(
        !r.ran
          ? `${a.name}: not run, ${r.refused ?? "refused"}.`
          : r.timedOut
            ? `${a.name}: stopped after its time ran out.`
            : `${a.name}: ${r.exitCode === 0 ? "done" : `ended with code ${r.exitCode ?? "unknown"}`}.`,
      )
      // A step that fails stops the rest: they usually depend on it.
      if (!r.ran || r.exitCode !== 0) break
    }
  }
  return lines
}
