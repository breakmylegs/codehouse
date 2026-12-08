/**
 * Owner, 8 Dec: a session can read and write its own Claude Code memory folder, and no other. Claude Code tells each
 * session it has a file-based memory at <config folder>/projects/<slug>/memory/, which is outside the workspace, so
 * the rule outside-workspace-write refused every write there. The Host works out the session's own folder here and
 * hands it to the policy (EvalContext.memoryDirs), which counts it as inside for the file tools only.
 */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

/** Claude Code's project folder name: the absolute working folder with every character but a letter or digit made "-". */
export function claudeProjectSlug(dir: string): string {
  return path.resolve(dir).replace(/[^a-zA-Z0-9]/g, "-")
}

/** Longer names are cut and given a hash by Claude Code, which cannot be reproduced reliably: none is allowed then. */
export const MAX_SLUG = 200

/**
 * The main working tree of a git worktree (its .git is a file pointing into <main>/.git/worktrees/<name>), or
 * undefined. Claude Code may keep one memory for the repository, so a worktree session's is allowed too.
 */
function mainWorktree(cwd: string): string | undefined {
  try {
    const dotGit = path.join(cwd, ".git")
    if (!fs.statSync(dotGit).isFile()) return undefined
    const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, "utf8"))
    if (!m) return undefined
    const gitdir = path.resolve(cwd, m[1]!.trim())
    const parts = gitdir.split(/[\\/]/)
    const at = parts.lastIndexOf("worktrees")
    if (at < 1 || parts[at - 1]!.toLowerCase() !== ".git") return undefined
    return parts.slice(0, at - 1).join(path.sep)
  } catch {
    return undefined
  }
}

/** The session's own memory folders: for its working folder, and for its repository's main tree when it is a worktree. */
export function memoryDirsFor(
  cwd: string,
  configDir = path.join(os.homedir(), ".claude"),
): string[] {
  const dirs = [path.resolve(cwd), mainWorktree(cwd)].filter((d): d is string => Boolean(d))
  const out: string[] = []
  for (const d of dirs) {
    const slug = claudeProjectSlug(d)
    if (slug.length > MAX_SLUG) continue
    const m = path.join(configDir, "projects", slug, "memory")
    if (!out.some((o) => o.toLowerCase() === m.toLowerCase())) out.push(m)
  }
  return out
}

/** Makes the folder, so the first write works; a folder that cannot be made is left for the write to fail on. */
export function ensureMemoryDirs(dirs: string[]): void {
  for (const d of dirs) {
    try {
      fs.mkdirSync(d, { recursive: true })
    } catch {
      // the write itself reports it
    }
  }
}
