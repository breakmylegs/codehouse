/**
 * E-039: pairing with a worktree. Pair with this session puts your own checkout (the repository a worktree was made
 * from) on the worktree's commit and mirrors the session's edits into it as they happen, so your editor, dev server
 * and debugger see them. Turning it off takes the mirrored edits away and puts your branch back.
 *
 * - Only a clean checkout pairs: one with changes not committed is refused, so nothing of yours is mixed in.
 * - One way: the session's edits come to your checkout, yours never go to the session. A file you change while pairing
 *   is yours from then on: it is not overwritten, not taken away at the end, and is listed.
 * - Git is run without a shell; every path stays inside the checkout.
 * - What is paired is kept in pairing.json, so mirroring carries on after a restart. Read tolerantly, written by adding.
 */
import { execFile } from "node:child_process"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { writeFileAtomic } from "@gatehouse/shared/node"

export class PairingError extends Error {}

export interface PairRecord {
  /** The worktree's folder and your checkout (the repository it was made from). */
  worktree: string
  repo: string
  /** Where your checkout was: a branch name, or a commit when it was not on a branch. */
  was: string
  wasBranch: boolean
  startedAt: string
  /** Each file mirrored, with a hash of what was written ("" for a file mirrored as deleted). */
  written: Record<string, string>
  /** Files you changed while pairing: kept as you left them. */
  kept: string[]
}

export interface PairState {
  worktree: string
  repo: string
  was: string
  startedAt: string
  mirrored: number
  kept: string[]
  lastSync?: string
  error?: string
}

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile("git", args, { cwd, windowsHide: true, timeout: 60_000, maxBuffer: 32 * 1024 * 1024 }, (e, stdout, stderr) => {
      if (e) reject(new PairingError(String(stderr || e.message).trim().slice(0, 500)))
      else resolve(String(stdout))
    })
  })
}

/** Paths git status lists (changed, added, deleted or new), with -z so any name survives. */
async function changedPaths(cwd: string): Promise<string[]> {
  const out = await git(cwd, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames"])
  const parts = out.split("\0").filter(Boolean)
  return parts.map((p) => p.slice(3).replace(/\/$/, ""))
}

const hashOf = (file: string): string => {
  try {
    return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex")
  } catch {
    return ""
  }
}

const samePath = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()

/** A git path as a file inside `root`, or undefined when it would leave it (or name git's own folder). */
function inside(root: string, rel: string): string | undefined {
  const full = path.resolve(root, rel)
  const r = path.relative(root, full)
  if (!r || r.startsWith("..") || path.isAbsolute(r) || r.split(/[\\/]/)[0]?.toLowerCase() === ".git") return undefined
  return full
}

export class Pairing {
  readonly #file: string
  readonly #pairs = new Map<string, PairRecord>()
  readonly #status = new Map<string, { lastSync?: string; error?: string }>()
  readonly #busy = new Set<string>()
  #timer: ReturnType<typeof setInterval> | undefined

  constructor(dataDir: string, o: { intervalMs?: number } = {}) {
    this.#file = path.join(dataDir, "pairing.json")
    for (const p of this.#read()) this.#pairs.set(path.resolve(p.worktree).toLowerCase(), p)
    const every = o.intervalMs ?? 1500
    if (every > 0) {
      this.#timer = setInterval(() => void this.syncAll(), every)
      this.#timer.unref?.()
    }
  }

  #read(): PairRecord[] {
    try {
      const v = JSON.parse(fs.readFileSync(this.#file, "utf8")) as { pairs?: unknown }
      return Array.isArray(v.pairs)
        ? (v.pairs as PairRecord[])
            .filter((p) => typeof p?.worktree === "string" && typeof p.repo === "string" && typeof p.was === "string")
            .map((p) => ({ ...p, written: p.written && typeof p.written === "object" ? p.written : {}, kept: Array.isArray(p.kept) ? p.kept : [] }))
        : []
    } catch {
      return []
    }
  }

  async #save(): Promise<void> {
    let kept: Record<string, unknown> = {}
    try {
      kept = JSON.parse(fs.readFileSync(this.#file, "utf8")) as Record<string, unknown>
    } catch {
      // no file yet
    }
    fs.mkdirSync(path.dirname(this.#file), { recursive: true })
    await writeFileAtomic(this.#file, JSON.stringify({ ...kept, pairs: [...this.#pairs.values()] }, null, 2) + "\n")
  }

  /** The pairing of a worktree, or undefined. */
  of(worktree: string): PairState | undefined {
    const p = this.#pairs.get(path.resolve(worktree).toLowerCase())
    if (!p) return undefined
    const s = this.#status.get(path.resolve(worktree).toLowerCase()) ?? {}
    return {
      worktree: p.worktree,
      repo: p.repo,
      was: p.was,
      startedAt: p.startedAt,
      mirrored: Object.keys(p.written).length,
      kept: p.kept,
      ...(s.lastSync ? { lastSync: s.lastSync } : {}),
      ...(s.error ? { error: s.error } : {}),
    }
  }

  /** Whether a checkout is paired with some worktree. */
  pairedRepo(repo: string): boolean {
    return [...this.#pairs.values()].some((p) => samePath(p.repo, repo))
  }

  /** Starts pairing: refuses a checkout with changes; puts it on the worktree's commit; mirrors at once. */
  async start(worktree: string, repo: string): Promise<PairState> {
    if (!fs.existsSync(worktree)) throw new PairingError("That worktree's folder has gone.")
    if (this.#pairs.has(path.resolve(worktree).toLowerCase())) throw new PairingError("You are already pairing with that session.")
    if (this.pairedRepo(repo)) throw new PairingError("Your checkout is already pairing with another session. Turn that off first.")
    const dirty = await changedPaths(repo)
    if (dirty.length)
      throw new PairingError(
        `Your checkout has ${dirty.length === 1 ? "1 file" : `${dirty.length} files`} changed and not committed. Commit them or put them aside first, so nothing of yours is mixed in.`,
      )
    const branch = (await git(repo, ["symbolic-ref", "--quiet", "--short", "HEAD"]).catch(() => "")).trim()
    const was = branch || (await git(repo, ["rev-parse", "HEAD"])).trim()
    const head = (await git(worktree, ["rev-parse", "HEAD"])).trim()
    await git(repo, ["checkout", "--quiet", "--detach", head])
    const rec: PairRecord = { worktree: path.resolve(worktree), repo: path.resolve(repo), was, wasBranch: !!branch, startedAt: new Date().toISOString(), written: {}, kept: [] }
    this.#pairs.set(path.resolve(worktree).toLowerCase(), rec)
    await this.#save()
    await this.sync(worktree)
    return this.of(worktree)!
  }

  /** Mirrors every paired worktree once. */
  async syncAll(): Promise<void> {
    await Promise.all([...this.#pairs.values()].map((p) => this.sync(p.worktree).catch(() => undefined)))
  }

  /**
   * Mirrors one worktree into its checkout: its commit (when the session committed) and every file changed since it.
   * A file in your checkout that is neither as Codehouse left it nor as git has it is yours, and is left alone.
   */
  async sync(worktree: string): Promise<void> {
    const key = path.resolve(worktree).toLowerCase()
    const p = this.#pairs.get(key)
    if (!p || this.#busy.has(key)) return
    this.#busy.add(key)
    try {
      const yours = new Set(p.kept)
      let repoDirty = new Set(await changedPaths(p.repo))
      const touched = (rel: string, full: string) => {
        if (yours.has(rel)) return true
        const was = p.written[rel]
        const now = hashOf(full)
        const mine = was !== undefined ? now !== was : repoDirty.has(rel)
        if (mine) yours.add(rel)
        return mine
      }
      // The session committed: take back what was mirrored (as git has it), then move to its commit.
      const head = (await git(p.worktree, ["rev-parse", "HEAD"])).trim()
      const at = (await git(p.repo, ["rev-parse", "HEAD"])).trim()
      if (head !== at) {
        await this.#unmirror(p, Object.keys(p.written), touched)
        await git(p.repo, ["checkout", "--quiet", "--detach", head])
        // What was taken back is as git has it now, so it is not mistaken for yours.
        repoDirty = new Set(await changedPaths(p.repo))
      }
      const changed = new Set(await changedPaths(p.worktree))
      // Files the session changed back since the last time: as git has them again.
      const reverted = Object.keys(p.written).filter((rel) => !changed.has(rel))
      if (reverted.length) {
        await this.#unmirror(p, reverted, touched)
        repoDirty = new Set(await changedPaths(p.repo))
      }
      for (const rel of changed) {
        const from = inside(p.worktree, rel)
        const to = inside(p.repo, rel)
        if (!from || !to || touched(rel, to)) continue
        const want = hashOf(from)
        if (p.written[rel] === want && hashOf(to) === want) continue
        if (fs.existsSync(from) && fs.statSync(from).isFile()) {
          fs.mkdirSync(path.dirname(to), { recursive: true })
          fs.copyFileSync(from, to)
        } else if (!fs.existsSync(from)) fs.rmSync(to, { force: true })
        else continue
        p.written[rel] = hashOf(to)
      }
      p.kept = [...yours].sort()
      await this.#save()
      this.#status.set(key, { lastSync: new Date().toISOString() })
    } catch (e) {
      this.#status.set(key, { error: (e as Error).message })
    } finally {
      this.#busy.delete(key)
    }
  }

  /** Puts mirrored files back as git has them at the checkout's commit, leaving any you changed. */
  async #unmirror(p: PairRecord, files: string[], touched: (rel: string, full: string) => boolean): Promise<void> {
    if (!files.length) return
    const back: string[] = []
    const tracked = new Set((await git(p.repo, ["ls-tree", "-r", "-z", "--name-only", "HEAD"]).catch(() => "")).split("\0"))
    for (const rel of files) {
      const to = inside(p.repo, rel)
      if (!to) continue
      if (!touched(rel, to)) {
        if (tracked.has(rel)) back.push(rel)
        else fs.rmSync(to, { force: true })
      }
      delete p.written[rel]
    }
    for (let i = 0; i < back.length; i += 100) await git(p.repo, ["checkout", "--quiet", "HEAD", "--", ...back.slice(i, i + 100)])
  }

  /**
   * Stops pairing: takes the mirrored edits away and puts your branch back. When you changed files while pairing,
   * they are kept and your checkout stays on the session's commit, and the answer says so.
   */
  async stop(worktree: string): Promise<{ restored: boolean; was: string; kept: string[] }> {
    const key = path.resolve(worktree).toLowerCase()
    const p = this.#pairs.get(key)
    if (!p) throw new PairingError("You are not pairing with that session.")
    while (this.#busy.has(key)) await new Promise((r) => setTimeout(r, 20))
    this.#busy.add(key)
    try {
      const yours = new Set(p.kept)
      const repoDirty = new Set(await changedPaths(p.repo))
      await this.#unmirror(p, Object.keys(p.written), (rel, full) => {
        if (yours.has(rel)) return true
        const mine = p.written[rel] !== undefined ? hashOf(full) !== p.written[rel] : repoDirty.has(rel)
        if (mine) yours.add(rel)
        return mine
      })
      const left = await changedPaths(p.repo)
      let restored = false
      if (!left.length) {
        await git(p.repo, ["checkout", "--quiet", ...(p.wasBranch ? [p.was] : ["--detach", p.was])])
        restored = true
      }
      this.#pairs.delete(key)
      this.#status.delete(key)
      await this.#save()
      return { restored, was: p.was, kept: [...new Set([...yours, ...left])].sort() }
    } finally {
      this.#busy.delete(key)
    }
  }

  close(): void {
    if (this.#timer) clearInterval(this.#timer)
  }
}
