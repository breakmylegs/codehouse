import {
  changesSince,
  fileVersions,
  revertHunk,
  createCheckpoint,
  listCheckpoints,
  restoreFiles,
  previewRestore,
  restoreCheckpoint,
  type Checkpoint,
  type RestorePreview,
  type RestoreResult,
} from "@gatehouse/shared/node"
import { secretGlobs, type Policy } from "@gatehouse/policy"
import { effectsOf } from "./effects.js"
import { imageVersions } from "./image-diff.js"
import type { GatehouseConfig } from "@gatehouse/shared/node"

export const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"])

export interface CheckpointManagerOptions {
  config: () => GatehouseConfig
  policy: () => Policy | undefined
  log: (line: string) => void
  now?: () => number
}

/**
 * Takes git checkpoints at the moments the spec names: before a call is escalated to a person, and before
 * the first edit after a quiet spell (an edit burst). It never throws: a project that is not a git repository,
 * or a git failure, is logged and the session carries on without one. Secrets files are never copied into a
 * checkpoint, using the floor's own globs. With no policy loaded nothing is captured, because the globs
 * cannot be known.
 */
export class CheckpointManager {
  readonly #opts: CheckpointManagerOptions
  readonly #lastEdit = new Map<string, number>()
  readonly #lastEffects = new Map<string, { label: string; at: number }>()
  /** Checkpoints being taken now. One for a request to you runs while you are asked and may outlast a deny. */
  readonly #inFlight = new Set<Promise<unknown>>()

  constructor(opts: CheckpointManagerOptions) {
    this.#opts = opts
  }

  #excludes(): string[] | undefined {
    const policy = this.#opts.policy()
    return policy ? secretGlobs(policy) : undefined
  }

  async #take(sessionId: string, cwd: string, label: string): Promise<Checkpoint | undefined> {
    const excludeGlobs = this.#excludes()
    if (!excludeGlobs) {
      this.#opts.log("no checkpoint: no policy is loaded, so secrets cannot be excluded")
      return undefined
    }
    const run = createCheckpoint({ cwd, sessionId, label, excludeGlobs })
    this.#inFlight.add(run)
    try {
      return await run
    } catch (e) {
      this.#opts.log(`no checkpoint: ${(e as Error).message}`)
      return undefined
    } finally {
      this.#inFlight.delete(run)
    }
  }

  /**
   * Waits for every checkpoint being taken. The Host's shutdown calls it, so git is never stopped half-way through
   * writing (which could leave the repository's index locked).
   */
  async idle(): Promise<void> {
    while (this.#inFlight.size) await Promise.allSettled([...this.#inFlight])
  }

  /** Before an escalated call (if the setting is on), unless one was just taken for the same call. */
  async beforeEscalation(
    sessionId: string,
    cwd: string,
    what: string,
  ): Promise<Checkpoint | undefined> {
    if (!this.#opts.config().checkpoints.beforeEscalation) return undefined
    const label = `before: ${what}`
    const last = this.#lastEffects.get(sessionId)
    if (last && last.label === label && (this.#opts.now ?? Date.now)() - last.at < 30_000)
      return undefined
    return this.#take(sessionId, cwd, label)
  }

  /**
   * G27: before any shell command that would delete files or throw work away, however it is allowed (your rules, Auto,
   * Extreme approval or you), so its undo point is in Changes. Outside git this uses Codehouse's own store for the
   * folder. Nothing for other calls; a failure is logged and the call goes on.
   */
  async beforeEffects(
    sessionId: string,
    cwd: string,
    tool: string,
    input: Record<string, unknown>,
  ): Promise<Checkpoint | undefined> {
    if (tool !== "Bash" && tool !== "PowerShell") return undefined
    if (!this.#opts.config().checkpoints.beforeEscalation) return undefined
    const effects = await effectsOf(tool, input, cwd).catch(() => undefined)
    if (!effects || (effects.count === 0 && !effects.more)) return undefined
    const command = typeof input.command === "string" ? input.command : tool
    const label = `before: ${`${tool} ${command}`.slice(0, 80)}`
    const cp = await this.#take(sessionId, cwd, label)
    // Timed from when it is done: the same call escalated straight after needs no second one.
    if (cp) this.#lastEffects.set(sessionId, { label, at: (this.#opts.now ?? Date.now)() })
    return cp
  }

  /** Before an edit tool runs. Takes one checkpoint at the start of a burst of edits. */
  async noteEdit(sessionId: string, cwd: string, tool: string): Promise<Checkpoint | undefined> {
    if (!EDIT_TOOLS.has(tool)) return undefined
    const cfg = this.#opts.config().checkpoints
    const now = (this.#opts.now ?? Date.now)()
    const last = this.#lastEdit.get(sessionId)
    this.#lastEdit.set(sessionId, now)
    if (!cfg.editBursts) return undefined
    if (last !== undefined && now - last < cfg.burstWindowMs) return undefined
    return this.#take(sessionId, cwd, "before a burst of edits")
  }

  list(cwd: string, sessionId?: string): Promise<Checkpoint[]> {
    return listCheckpoints(cwd, sessionId)
  }

  preview(cwd: string, ref: string): Promise<RestorePreview> {
    return previewRestore(cwd, ref, this.#excludes())
  }

  /**
   * What changed since a checkpoint, file by file. Without a checkpoint named, since the session's first: everything
   * the session changed. Undefined when the session has no checkpoint yet.
   */
  async changes(cwd: string, sessionId: string, ref?: string) {
    const all = await listCheckpoints(cwd, sessionId)
    const from = ref ? all.find((c) => c.ref === ref) : all.at(-1)
    if (!from) return { checkpoints: all, since: undefined }
    return {
      checkpoints: all,
      since: from,
      ...(await changesSince(cwd, from.ref, this.#excludes())),
    }
  }

  /** Puts back one change in a file, after a safety checkpoint. Needs `confirm: true`. */
  undoChange(
    cwd: string,
    o: {
      ref: string
      path: string
      hunk: number
      afterHash: string
      sessionId: string
      confirm: boolean
    },
  ) {
    return revertHunk({ cwd, ...o, excludeGlobs: this.#excludes() })
  }

  /** One changed file before and after, for the side-by-side diff. Only a file the Changes pane lists. */
  versions(cwd: string, ref: string, file: string) {
    return fileVersions(cwd, ref, file, this.#excludes())
  }

  /** E-038: a changed image before and after, as data addresses; only an image the Changes pane lists. */
  images(cwd: string, ref: string, file: string) {
    return imageVersions(cwd, ref, file, this.#excludes())
  }

  /** Puts some files back as they were at a checkpoint, after a safety checkpoint. Needs `confirm: true`. */
  undoFiles(cwd: string, ref: string, paths: string[], sessionId: string, confirm: boolean) {
    return restoreFiles({ cwd, ref, paths, sessionId, confirm, excludeGlobs: this.#excludes() })
  }

  /** Needs `confirm: true`, which the UI sets only after showing the preview. */
  restore(cwd: string, ref: string, sessionId: string, confirm: boolean): Promise<RestoreResult> {
    return restoreCheckpoint({ cwd, ref, sessionId, confirm, excludeGlobs: this.#excludes() })
  }
}
