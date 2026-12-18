/**
 * Asked for by the ADAPT session (R-34, 18 Dec), within the owner's standing instruction to clean up temporary files
 * and folders: "Deleting thousands of named files one by one is not practical". The destructive-shell rule refuses a
 * recursive delete from the shell, and still does. This is the one way a session deletes a whole folder, through the
 * Companion's delete_scratch, and only a folder that is plainly its own scratch:
 *
 * - a real folder, not a link or junction, that exists;
 * - inside the system temporary folder, or inside the session's own folder and made after the session started;
 * - not the session's folder, a workspace folder, a drive or the user profile, nor anything above one of them;
 * - not a git repository and holding none (no `.git` anywhere in it), and none of its files tracked by git.
 *
 * The call itself goes through the Approver like any tool (it asks, unless Max approval answers it). Before anything is
 * removed the folder's path, file count and size are recorded in the audit log; one that cannot be recorded is not
 * deleted. Removal retries briefly, as a file a shell has just let go of can still be held for a moment.
 */
import { execFile } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

export interface ScratchTarget {
  /** The folder, resolved. */
  real: string
  files: number
  bytes: number
  /** Why it counts as scratch. */
  because: "temp" | "made-by-session"
}

export interface ScratchContext {
  /** The session's folder. */
  cwd: string
  /** The workspace folders. */
  roots: string[]
  /** When the session started (epoch ms). */
  startedAt: number
  /** Tests: the temporary folder and the user profile. */
  tmp?: string
  home?: string
  /** Tests: whether git tracks any file in this folder. */
  tracked?: (dir: string) => Promise<boolean>
}

/** At most this many entries are counted; a bigger tree is not scratch to delete this way. */
export const SCRATCH_MAX_ENTRIES = 300_000

const same = (a: string, b: string) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b)
/** `inner` is `outer` or inside it (case blind on Windows, as its paths are). */
export function within(inner: string, outer: string): boolean {
  const rel = process.platform === "win32" ? path.relative(outer.toLowerCase(), inner.toLowerCase()) : path.relative(outer, inner)
  return rel === "" || (!!rel && !rel.startsWith("..") && !path.isAbsolute(rel))
}
const real = (p: string) => {
  try {
    return fs.realpathSync.native(p)
  } catch {
    return path.resolve(p)
  }
}

async function gitTracks(dir: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("git", ["ls-files", "-z", "--", "."], { cwd: dir, windowsHide: true, timeout: 30_000, maxBuffer: 1024 * 1024 }, (e, out, err) => {
      // Not in a repository: nothing is tracked. Any other failure counts as tracked, so the folder is kept.
      if (e) return resolve(!/not a git repository/i.test(`${String(err)} ${e.message}`))
      resolve(String(out).length > 0)
    })
  })
}

/** Whether this folder may be deleted as scratch, and what is in it; a reason in plain words when it may not. */
export async function checkScratch(target: string, c: ScratchContext): Promise<{ ok: true; target: ScratchTarget } | { ok: false; why: string }> {
  if (!target.trim() || !path.isAbsolute(target)) return { ok: false, why: "Give the folder's full path." }
  let st: fs.Stats
  try {
    st = fs.lstatSync(target)
  } catch {
    return { ok: false, why: "There is no such folder." }
  }
  if (st.isSymbolicLink()) return { ok: false, why: "That is a link or junction, not a folder of its own: it is not deleted this way." }
  if (!st.isDirectory()) return { ok: false, why: "That is a file, not a folder." }
  const dir = real(target)
  const tmp = real(c.tmp ?? os.tmpdir())
  const home = real(c.home ?? os.homedir())
  const cwd = real(c.cwd)
  const roots = c.roots.map(real)
  // Never a drive, the profile, the session's folder or a workspace folder, nor anything above one of them.
  if (same(path.parse(dir).root, dir) || same(path.dirname(dir), dir)) return { ok: false, why: "That is a whole drive." }
  for (const [what, p] of [["your user folder", home], ["this session's folder", cwd], ["the temporary folder", tmp], ...roots.map((r) => ["a workspace folder", r] as const)] as const)
    if (within(p, dir)) return { ok: false, why: `That is ${what}, or holds it: only a scratch folder inside it is deleted this way.` }
  let because: ScratchTarget["because"]
  if (within(dir, tmp)) because = "temp"
  else if (within(dir, cwd)) {
    const born = st.birthtimeMs || st.ctimeMs
    // Two seconds of slack for a file system that rounds its times.
    if (!(born >= c.startedAt - 2000))
      return { ok: false, why: "This session did not make that folder (it is older than the session), so it is left for you to delete." }
    because = "made-by-session"
  } else return { ok: false, why: "Only a folder in the temporary folder, or one this session made inside its own folder, is deleted this way." }
  // What is in it, without following links: a repository anywhere inside keeps the whole folder.
  let files = 0
  let bytes = 0
  let entries = 0
  const stack = [dir]
  while (stack.length) {
    const d = stack.pop()!
    let list: fs.Dirent[]
    try {
      list = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      return { ok: false, why: `Part of it could not be read (${path.relative(dir, d) || "."}), so it is left as it is.` }
    }
    for (const e of list) {
      if (++entries > SCRATCH_MAX_ENTRIES) return { ok: false, why: `It holds more than ${SCRATCH_MAX_ENTRIES} entries, too many to delete this way.` }
      if (e.name === ".git") return { ok: false, why: `It holds a git repository (${path.relative(dir, path.join(d, e.name))}), which is never deleted this way.` }
      const p = path.join(d, e.name)
      if (e.isDirectory()) stack.push(p)
      else {
        files++
        try {
          bytes += fs.lstatSync(p).size
        } catch {
          // gone already
        }
      }
    }
  }
  if (await (c.tracked ?? gitTracks)(dir)) return { ok: false, why: "git tracks files in it, so it is part of your project, not scratch." }
  return { ok: true, target: { real: dir, files, bytes, because } }
}

/** Removes a checked folder; retries briefly for a file still held for a moment. The folder left, if any, is said. */
export async function removeScratch(dir: string): Promise<{ ok: boolean; why?: string }> {
  try {
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 400 })
    return fs.existsSync(dir) ? { ok: false, why: "Some of it is still there, probably held open by a program." } : { ok: true }
  } catch (e) {
    return { ok: false, why: `${(e as Error).message.split(/\r?\n/)[0]}. A program (a terminal whose folder is inside it, say) may still hold part of it.` }
  }
}

export const sizeText = (bytes: number) =>
  bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`
