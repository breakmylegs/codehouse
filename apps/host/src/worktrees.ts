/**
 * A git worktree for a coding session (B10): a separate checkout of a repository, on a branch of its own, in a folder
 * beside the repository, so a session can work without touching the checkout you use. Codehouse makes the worktree
 * with git itself (no shell, every argument checked), records each one it made, and removes only those, and only the
 * folder: the branch stays, because merging the work back is your choice. A worktree with changes not yet committed
 * is removed only when you say so twice.
 */
import { execFile } from "node:child_process"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { FastifyInstance } from "fastify"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { HostAudit } from "./hostaudit.js"
import { MergeError, mergeBack, previewMerge } from "./worktree-merge.js"
import { cleanUp } from "./worktree-cleanup.js"
import type { Conflict } from "./conflict-check.js"
import { PairingError, type Pairing } from "./pairing.js"

export class WorktreeError extends Error {}

export interface WorktreeRecord {
  /** The worktree's folder. */
  path: string
  branch: string
  /** The repository it was made from (its top folder). */
  repo: string
  /** The commit it started from, and the name you gave for it. */
  base: string
  baseName: string
  createdAt: string
}

export interface WorktreeView extends WorktreeRecord {
  /** False when the folder has gone (removed by hand). */
  exists: boolean
  /** Bytes in the folder, not counting git's own files. */
  bytes: number
  /** Files changed and not yet committed. */
  changed: number
  /** Commits on its branch since it started. */
  commits: number
}

/** Runs git with the given arguments, never through a shell. */
function git(cwd: string, args: string[], timeoutMs = 60_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      { cwd, windowsHide: true, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 },
      (e, stdout, stderr) => {
        if (e)
          reject(
            new WorktreeError(
              String(stderr || e.message)
                .trim()
                .slice(0, 500),
            ),
          )
        else resolve(String(stdout))
      },
    )
  })
}

/** A branch prefix from Settings: never an option, "..", "//" or a .lock name; git checks the rest. */
/**
 * T-086 (t3code review, O31): a worktree's branch says what the work is, from the task it was made for: a kind of
 * change (fix/, feat/, docs/, test/, refactor/) when you set no prefix, and a few words of the task, lower case, with
 * three random hex characters so two tasks never share a name. Plain words only, so git takes it as it is.
 */
export function semanticBranch(about: string, prefix?: string): { prefix: string; name: string } | undefined {
  const words = about
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((w) => w && !STOP.has(w))
  if (!words.length) return undefined
  const first = words[0]!
  const kind = /^(fix|fixes|fixed|bug|repair|correct)$/.test(first)
    ? "fix/"
    : /^(docs?|document|readme)$/.test(first)
      ? "docs/"
      : /^(test|tests|testing)$/.test(first)
        ? "test/"
        : /^(refactor|tidy|clean|rename|simplify)$/.test(first)
          ? "refactor/"
          : /^(add|build|create|implement|make|new|support)$/.test(first)
            ? "feat/"
            : "codehouse/"
  // The word that gave the kind is not said twice: fix/login-page, not fix/fix-login-page.
  const rest = kind !== "codehouse/" && words.length > 1 ? words.slice(1) : words
  const slug = rest.slice(0, 5).join("-").slice(0, 40).replace(/-+$/, "")
  return { prefix: prefix && BRANCH_PREFIX.test(prefix) ? prefix : kind, name: `${slug}-${crypto.randomBytes(2).toString("hex").slice(0, 3)}` }
}

const STOP = new Set(["a", "an", "the", "to", "of", "for", "in", "on", "and", "or", "please", "can", "you", "it", "this", "that", "with"])

export const BRANCH_PREFIX = /^(?![-/.])(?!.*\.\.)(?!.*\/\/)(?!.*\.lock\/?$)[A-Za-z0-9._/-]{1,40}$/

/** A base is a branch, tag or commit name, never an option or a path out of the repository. */
const BASE = /^(?!-)[\w./@^~-]{1,100}$/

/**
 * Where new worktrees go (Settings, Sessions, Worktree location; owner's Settings overhaul, 6 Nov). Absent or beside:
 * <repo>.worktrees/<name>. Inside: <repo>/.codehouse/worktrees/<name>, kept out of git through the repository's own
 * info/exclude, never its .gitignore. A folder: <folder>/<repo name>/<name>, only inside a workspace root, since a
 * session anywhere else could change nothing.
 */
export interface WorktreePlace {
  where: "beside" | "inside" | "folder"
  folder?: string
}

/** Whether `p` is `root` or inside it, as Windows compares paths. */
function within(root: string, p: string): boolean {
  const rel = path.relative(path.resolve(root).toLowerCase(), path.resolve(p).toLowerCase())
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))
}

export class Worktrees {
  readonly #file: string
  readonly #place: () => WorktreePlace | undefined
  readonly #roots: () => string[]
  readonly #prefix: () => string | undefined

  constructor(
    dataDir: string,
    o: {
      place?: () => WorktreePlace | undefined
      roots?: () => string[]
      /** Settings, Pull requests: what each new branch's name starts with. Absent or unusable: codehouse/. */
      branchPrefix?: () => string | undefined
    } = {},
  ) {
    this.#file = path.join(dataDir, "worktrees.json")
    this.#place = o.place ?? (() => undefined)
    this.#roots = o.roots ?? (() => [])
    this.#prefix = o.branchPrefix ?? (() => undefined)
  }

  /** The folder a new worktree of `repo` called `name` goes in, from Settings. */
  async #where(repo: string, name: string): Promise<string> {
    const place = this.#place()
    if (place?.where === "inside") {
      const exclude = path.resolve(
        repo,
        (await git(repo, ["rev-parse", "--git-path", "info/exclude"])).trim(),
      )
      const line = "/.codehouse/worktrees/"
      const now = fs.existsSync(exclude) ? fs.readFileSync(exclude, "utf8") : ""
      if (!now.split(/\r?\n/).includes(line)) {
        fs.mkdirSync(path.dirname(exclude), { recursive: true })
        fs.appendFileSync(exclude, `${now && !now.endsWith("\n") ? "\n" : ""}${line}\n`)
      }
      return path.join(repo, ".codehouse", "worktrees", name)
    }
    if (place?.where === "folder" && place.folder) {
      const folder = path.resolve(place.folder)
      if (!path.isAbsolute(place.folder) || !this.#roots().some((r) => within(r, folder)))
        throw new WorktreeError(
          "The worktree folder in Settings is outside your workspace roots, so a session there could change nothing. Choose one inside them, or put worktrees beside the project.",
        )
      return path.join(folder, path.basename(repo), name)
    }
    return path.join(path.dirname(repo), `${path.basename(repo)}.worktrees`, name)
  }

  /** Every worktree Codehouse made, as recorded. Read tolerantly: a newer version's fields are kept. */
  records(): WorktreeRecord[] {
    try {
      const v = JSON.parse(fs.readFileSync(this.#file, "utf8")) as { worktrees?: unknown }
      return Array.isArray(v.worktrees)
        ? (v.worktrees as WorktreeRecord[]).filter(
            (w) => typeof w?.path === "string" && typeof w.repo === "string",
          )
        : []
    } catch {
      return []
    }
  }

  async #save(list: WorktreeRecord[]): Promise<void> {
    let kept: Record<string, unknown> = {}
    try {
      kept = JSON.parse(fs.readFileSync(this.#file, "utf8")) as Record<string, unknown>
    } catch {
      // no file yet
    }
    fs.mkdirSync(path.dirname(this.#file), { recursive: true })
    await writeFileAtomic(this.#file, JSON.stringify({ ...kept, worktrees: list }, null, 2) + "\n")
  }

  /**
   * Makes a worktree of the repository that holds `folder`, from `base` (its current commit when absent), where
   * Settings says (beside the repository unless told otherwise), on the branch codehouse/<name>.
   */
  async create(folder: string, base?: string, about?: string): Promise<WorktreeRecord> {
    const baseName = base?.trim() || "HEAD"
    if (!BASE.test(baseName))
      throw new WorktreeError(`"${baseName.slice(0, 40)}" is not a branch, tag or commit name.`)
    let repo: string
    try {
      repo = path.resolve((await git(folder, ["rev-parse", "--show-toplevel"])).trim())
    } catch {
      throw new WorktreeError(
        "That folder is not in a git repository, so it cannot have a worktree.",
      )
    }
    let commit: string
    try {
      commit = (
        await git(repo, [
          "rev-parse",
          "--verify",
          "--quiet",
          "--end-of-options",
          `${baseName}^{commit}`,
        ])
      ).trim()
    } catch {
      throw new WorktreeError(
        `There is no branch, tag or commit called ${baseName} in that repository.`,
      )
    }
    if (!/^[0-9a-f]{40,64}$/.test(commit))
      throw new WorktreeError(
        `There is no branch, tag or commit called ${baseName} in that repository.`,
      )
    const asked = this.#prefix()
    const meant = about ? semanticBranch(about, asked) : undefined
    const name = meant?.name ?? `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString("hex")}`
    const where = await this.#where(repo, name)
    const branch = `${meant?.prefix ?? (asked && BRANCH_PREFIX.test(asked) ? asked : "codehouse/")}${name}`
    fs.mkdirSync(path.dirname(where), { recursive: true })
    await git(repo, ["worktree", "add", "-b", branch, "--", where, commit], 180_000)
    const rec: WorktreeRecord = {
      path: where,
      branch,
      repo,
      base: commit,
      baseName,
      createdAt: new Date().toISOString(),
    }
    await this.#save([...this.records(), rec])
    return rec
  }

  /** Each recorded worktree with its disk use, changes and commits. */
  async list(): Promise<WorktreeView[]> {
    return Promise.all(
      this.records().map(async (w): Promise<WorktreeView> => {
        const exists = fs.existsSync(w.path)
        if (!exists) return { ...w, exists, bytes: 0, changed: 0, commits: 0 }
        const changed = await git(w.path, ["status", "--porcelain"])
          .then((s) => s.split(/\r?\n/).filter(Boolean).length)
          .catch(() => 0)
        const commits = await git(w.path, ["rev-list", "--count", `${w.base}..HEAD`])
          .then((s) => Number(s.trim()) || 0)
          .catch(() => 0)
        return { ...w, exists, bytes: folderBytes(w.path), changed, commits }
      }),
    )
  }

  /**
   * Removes a worktree Codehouse made: its folder only, never its branch. One with uncommitted changes is kept
   * unless `force` is given.
   */
  async remove(folder: string, o: { force?: boolean } = {}): Promise<WorktreeRecord> {
    const list = this.records()
    const rec = list.find((w) => samePath(w.path, folder))
    if (!rec)
      throw new WorktreeError("Codehouse did not make that worktree, so it does not remove it.")
    if (fs.existsSync(rec.path)) {
      const changed = await git(rec.path, ["status", "--porcelain"])
        .then((s) => s.split(/\r?\n/).filter(Boolean).length)
        .catch(() => 0)
      if (changed && !o.force)
        throw new WorktreeError(
          `It has ${changed === 1 ? "1 changed file" : `${changed} changed files`} not committed. Commit them, or choose Remove anyway.`,
        )
      await git(rec.repo, ["worktree", "remove", ...(o.force ? ["--force"] : []), "--", rec.path])
    } else {
      // Removed by hand: tell git it has gone.
      await git(rec.repo, ["worktree", "prune"]).catch(() => undefined)
    }
    await this.#save(list.filter((w) => w !== rec))
    return rec
  }
}

const samePath = (a: string, b: string) =>
  path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()

/** Bytes in a folder, walking it without following links, git's own entry left out. */
function folderBytes(dir: string): number {
  let total = 0
  const walk = (d: string) => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (e.isSymbolicLink() || (d === dir && e.name === ".git")) continue
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.isFile())
        try {
          total += fs.statSync(p).size
        } catch {
          // gone while reading
        }
    }
  }
  walk(dir)
  return total
}

/**
 * GET /api/worktrees, POST /api/worktrees/remove, and merging back: the cleanup panel. Each removal and merge is
 * recorded first.
 */
export function registerWorktreeRoutes(
  app: FastifyInstance,
  ctx: {
    worktrees?: Worktrees
    audit: HostAudit
    openIn?: (folder: string) => boolean
    conflicts?: () => Conflict[]
    /** E-012: the project's teardown command run in the worktree first, as a Codehouse action; what happened, or none. */
    teardown?: (rec: WorktreeRecord) => Promise<string | undefined>
    /** E-039: pairing your checkout with a worktree. */
    pairing?: Pairing
  },
): void {
  // T-089: Clean up now, with the rules you chose on the page; it says what went and what stayed, and why.
  app.post("/api/worktrees/cleanup", async (req, reply) => {
    if (!ctx.worktrees) return reply.code(404).send({ error: "Worktrees are not available here." })
    const b = (req.body ?? {}) as Record<string, unknown>
    const days = typeof b.inactiveDays === "number" && b.inactiveDays >= 1 && b.inactiveDays <= 365 ? Math.floor(b.inactiveDays) : undefined
    const policy = { unchanged: b.unchanged === true, merged: b.merged === true, ...(days ? { inactiveDays: days } : {}) }
    if (!policy.unchanged && !policy.merged && !days) return reply.code(422).send({ error: "Choose at least one rule." })
    return await cleanUp(ctx.worktrees, policy, { open: (p) => ctx.openIn?.(p) ?? false, audit: ctx.audit, channel: "desktop" })
  })
  app.get("/api/worktrees", async (_req, reply) => {
    if (!ctx.worktrees) return reply.code(404).send({ error: "Worktrees are not available here." })
    const list = await ctx.worktrees.list()
    // E-051: each worktree's branch that would conflict, with what and in which files (from the last check).
    const conflicts = ctx.conflicts?.() ?? []
    return {
      worktrees: list.map((w) => ({
        ...w,
        open: ctx.openIn?.(w.path) ?? false,
        ...(ctx.pairing?.of(w.path) ? { pairing: ctx.pairing.of(w.path) } : {}),
        conflicts: conflicts
          .filter((c) => c.paths.some((p) => samePath(p, w.path)))
          .map((c) => ({ with: c.branch === w.branch ? c.with : c.branch, files: c.files })),
      })),
    }
  })
  app.post("/api/worktrees/remove", async (req, reply) => {
    if (!ctx.worktrees) return reply.code(404).send({ error: "Worktrees are not available here." })
    const b = (req.body ?? {}) as { path?: unknown; force?: unknown }
    if (typeof b.path !== "string" || b.path.length > 4096)
      return reply.code(422).send({ error: "Say which worktree." })
    if (ctx.openIn?.(b.path))
      return reply.code(409).send({ error: "A session is working there. Close it first." })
    if (ctx.pairing?.of(b.path)) return reply.code(409).send({ error: "You are pairing with it. Turn pairing off first." })
    const recorded = await ctx.audit.record({
      session: "desktop",
      event: "worktree_removed",
      channel: "desktop",
      tool: "git",
      cwd: "",
      input: { path: b.path, force: b.force === true },
      verdict: {
        outcome: "allow",
        ruleId: "worktree-removed",
        reason: "A worktree Codehouse made was removed from the desktop. Its branch was kept.",
        risk: 0,
        decidedBy: "human-desktop",
        policyHash: "",
      },
      latencyMs: 0,
    })
    if (!recorded)
      return reply.code(503).send({ error: "It could not be recorded, so it was not removed." })
    try {
      // E-012: its teardown first (stopping what the setup started, say). It is reported, and the removal you asked for
      // goes ahead whatever it did.
      const rec = ctx.worktrees.records().find((w) => samePath(w.path, b.path as string))
      const teardown = rec && fs.existsSync(rec.path) ? await ctx.teardown?.(rec).catch((e: Error) => `Teardown failed: ${e.message}`) : undefined
      const gone = await ctx.worktrees.remove(b.path, { force: b.force === true })
      return { removed: gone.path, branch: gone.branch, ...(teardown ? { teardown } : {}) }
    } catch (e) {
      return reply
        .code(e instanceof WorktreeError ? 409 : 500)
        .send({ error: (e as Error).message })
    }
  })

  // Merge back (G14): what the branch brings first, then the merge of exactly that, recorded before it happens.
  const recordOf = (p: unknown) =>
    typeof p === "string" && p.length <= 4096
      ? ctx.worktrees?.records().find((w) => samePath(w.path, p))
      : undefined
  app.get("/api/worktrees/merge-preview", async (req, reply) => {
    if (!ctx.worktrees) return reply.code(404).send({ error: "Worktrees are not available here." })
    const rec = recordOf((req.query as { path?: unknown }).path)
    if (!rec) return reply.code(404).send({ error: "Codehouse did not make that worktree." })
    try {
      return await previewMerge(rec)
    } catch (e) {
      return reply.code(409).send({ error: (e as Error).message })
    }
  })
  app.post("/api/worktrees/merge", async (req, reply) => {
    if (!ctx.worktrees) return reply.code(404).send({ error: "Worktrees are not available here." })
    const b = (req.body ?? {}) as { path?: unknown; into?: unknown; tip?: unknown }
    const rec = recordOf(b.path)
    if (!rec) return reply.code(404).send({ error: "Codehouse did not make that worktree." })
    if (
      typeof b.into !== "string" ||
      b.into.length > 255 ||
      typeof b.tip !== "string" ||
      !/^[0-9a-f]{40,64}$/.test(b.tip)
    )
      return reply.code(422).send({ error: "Look at what it brings before merging." })
    if (ctx.pairing?.pairedRepo(rec.repo)) return reply.code(409).send({ error: "Your checkout is pairing with a session. Turn pairing off first." })
    const recorded = await ctx.audit.record({
      session: "desktop",
      event: "worktree_merged",
      channel: "desktop",
      tool: "git",
      cwd: "",
      input: { path: rec.path, branch: rec.branch, into: b.into, tip: b.tip },
      verdict: {
        outcome: "allow",
        ruleId: "worktree-merged",
        reason: "A worktree's branch was merged back into its checkout from the desktop, after its diff was shown.",
        risk: 0,
        decidedBy: "human-desktop",
        policyHash: "",
      },
      latencyMs: 0,
    })
    if (!recorded)
      return reply.code(503).send({ error: "It could not be recorded, so it was not merged." })
    try {
      return await mergeBack(rec, { into: b.into, tip: b.tip })
    } catch (e) {
      return reply.code(e instanceof MergeError ? 409 : 500).send({ error: (e as Error).message })
    }
  })

  // E-039: Pair with this session, and turning it off. Recorded first: when it cannot be recorded nothing changes.
  app.post("/api/worktrees/pair", async (req, reply) => {
    if (!ctx.worktrees || !ctx.pairing) return reply.code(404).send({ error: "Pairing is not available here." })
    const b = (req.body ?? {}) as { path?: unknown; on?: unknown }
    const rec = recordOf(b.path)
    if (!rec) return reply.code(404).send({ error: "Codehouse did not make that worktree." })
    if (typeof b.on !== "boolean") return reply.code(422).send({ error: "Say whether to pair." })
    if (b.on && ctx.openIn?.(rec.repo))
      return reply.code(409).send({ error: "A session is working in your checkout. Close it first, so the mirrored edits do not reach it." })
    const recorded = await ctx.audit.record({
      session: "desktop",
      event: b.on ? "pairing_started" : "pairing_stopped",
      channel: "desktop",
      tool: "git",
      cwd: "",
      input: { worktree: rec.path, branch: rec.branch, checkout: rec.repo },
      verdict: {
        outcome: "allow",
        ruleId: b.on ? "pairing-started" : "pairing-stopped",
        reason: b.on
          ? "Your checkout was put on a session's worktree commit from the desktop, with its edits mirrored there."
          : "Pairing with a session's worktree was turned off from the desktop, and the mirrored edits taken away.",
        risk: 0,
        decidedBy: "human-desktop",
        policyHash: "",
      },
      latencyMs: 0,
    })
    if (!recorded) return reply.code(503).send({ error: "It could not be recorded, so nothing changed." })
    try {
      return b.on ? { pairing: await ctx.pairing.start(rec.path, rec.repo) } : await ctx.pairing.stop(rec.path)
    } catch (e) {
      return reply.code(e instanceof PairingError ? 409 : 500).send({ error: (e as Error).message })
    }
  })
}
