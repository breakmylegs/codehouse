import fs from "node:fs"
import os from "node:os"
import path from "node:path"

/**
 * /add-dir (owner, 30 Nov): more folders for one coding session, added by you on the desktop. Claude Code is told of
 * them (additionalDirectories), and your rules treat them as inside, as they treat your workspace folders: reads there
 * are allowed and writes judged as in the project. The floor still applies inside them (secrets files, system folders),
 * Claude cannot add one (config-tamper denies additionalDirectories in its settings), and the phone cannot either.
 */
export const MAX_EXTRA_DIRS = 5

/** Folders never added: the whole disk, your home folder itself, the system's, and where Codehouse and Claude Code keep their own. */
function refusedRoots(dataDir: string | undefined): string[] {
  const home = os.homedir()
  const sys =
    process.platform === "win32"
      ? [process.env.SystemRoot ?? "C:\\Windows", process.env.ProgramFiles ?? "C:\\Program Files", process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", process.env.ProgramData ?? "C:\\ProgramData"]
      : ["/System", "/Library", "/usr", "/bin", "/sbin", "/etc", "/private/etc", "/Applications", "/opt"]
  return [...sys, path.join(home, ".claude"), path.join(home, ".ssh"), path.join(home, ".aws"), path.join(home, "Library", "Keychains"), ...(dataDir ? [dataDir] : [])]
}

const real = (p: string) => {
  try {
    return fs.realpathSync(p)
  } catch {
    return path.resolve(p)
  }
}
const same = (a: string, b: string) => (process.platform === "win32" || process.platform === "darwin" ? a.toLowerCase() === b.toLowerCase() : a === b)
const within = (child: string, parent: string) => {
  const rel = path.relative(parent, child)
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))
}
const withinAny = (child: string, parents: string[]) => parents.some((p) => within(process.platform === "linux" ? child : child.toLowerCase(), process.platform === "linux" ? real(p) : real(p).toLowerCase()))

/** The folder as it will be added, or why it cannot be. */
export function checkExtraDir(o: { dir: string; cwd: string; have: string[]; dataDir?: string }): { dir: string } | { error: string } {
  if (!o.dir.trim() || !path.isAbsolute(o.dir)) return { error: "Give the folder's full path." }
  let abs: string
  try {
    abs = fs.realpathSync(o.dir)
  } catch {
    return { error: "That folder is not there." }
  }
  if (!fs.statSync(abs).isDirectory()) return { error: "That is a file, not a folder." }
  if (path.parse(abs).root === abs) return { error: "The whole disk cannot be added. Choose a folder in it." }
  if (same(abs, real(os.homedir()))) return { error: "Your whole home folder cannot be added. Choose a folder in it." }
  if (withinAny(abs, refusedRoots(o.dataDir))) return { error: "That folder belongs to the system, to Codehouse or to Claude Code, or holds keys, so it cannot be added." }
  if (within(abs, real(o.cwd))) return { error: "That folder is already in this session's folder." }
  if (o.have.some((h) => same(h, abs))) return { error: "That folder is already added." }
  if (o.have.length >= MAX_EXTRA_DIRS) return { error: `A session can have ${MAX_EXTRA_DIRS} added folders at most.` }
  return { dir: abs }
}
