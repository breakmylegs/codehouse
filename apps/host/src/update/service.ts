/**
 * Updates: looks for a new release every so often (30 minutes unless you change it), tells the desktop, and on your
 * word builds the new version beside this one and hands over to Codehouse-Update.exe, which swaps the folders after Codehouse
 * closes, starts the new version, and goes back to this one by itself if the new one does not start.
 *
 * Any version can follow any other: a release is complete, not a patch on the one before, so skipping versions is
 * safe. The previous version is kept next to the current one, so an update can be undone from Settings.
 */
import { EventEmitter } from "node:events"
import fs from "node:fs"
import path from "node:path"
import { UPDATE_INTERVALS } from "@gatehouse/shared/node"
import { RELEASE_KEYS, verifyRelease, type ReleaseManifest } from "./manifest.js"
import { UpdateError, type UpdateSource } from "./source.js"
import { readInstalled, stageRelease, type StageProgress } from "./stage.js"
import { MANIFEST_FILE, MOVE_OVER_FILE, STAGED_MARKER } from "./tree.js"
import { compareVersions, isNewer, parseVersion } from "./version.js"
import { macAppWhy } from "./why-mac.js" // Mac fork

export interface UpdateSettings {
  checkEveryMinutes: number
  downloadInBackground: boolean
  skipped: string[]
  /**
   * Owner, 28 Dec (FI-015, R-309): install a new version by itself, at a quiet moment (no session working or waiting on
   * you), inside `autoWindow` when one is set. Off unless you switch it on.
   */
  autoInstall?: boolean
  /** Local times, "HH:MM"; a window that ends before it starts runs past midnight. */
  autoWindow?: { start: string; end: string }
  /** N34: the longest an automatic update waits past its notice for no session to be working (10 when absent). */
  autoMaxWaitMinutes?: number
}

/** A change to the update settings; autoWindow null takes the window away. */
export type UpdateSettingsPatch = Partial<Pick<UpdateSettings, "checkEveryMinutes" | "downloadInBackground" | "autoInstall">> & {
  autoWindow?: { start: string; end: string } | null
}

/** Whether a local time is inside a window ("22:00" to "06:00" runs past midnight). No window: always. */
export function inWindow(now: Date, w: { start: string; end: string } | undefined): boolean {
  if (!w) return true
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const n = now.getHours() * 60 + now.getMinutes()
  const s = mins(w.start)
  const e = mins(w.end)
  return s === e ? true : s < e ? n >= s && n < e : n >= s || n < e
}

/** How often a ready version is looked at for installing by itself. */
export const AUTO_LOOK_MS = 15_000
/** FI-022 (R-312): the notice before an automatic update, and how long Later puts it off. */
export const AUTO_NOTICE_MS = 5 * 60_000
export const AUTO_LATER_MS = 60 * 60_000
/**
 * N34 (Everworld R-406, owner FI-113; was R-372's 30 minutes): how long past the notice's mark an update waits for no
 * session to be working, unless autoMaxWaitMinutes says otherwise.
 */
export const AUTO_MAX_WAIT_DEFAULT_MINUTES = 10
export const autoMaxWaitMs = (s: UpdateSettings) =>
  Math.min(24 * 60, Math.max(1, s.autoMaxWaitMinutes ?? AUTO_MAX_WAIT_DEFAULT_MINUTES)) * 60_000
/**
 * N34: how long, from the start of a drain, the tool calls already running may take to finish before Codehouse restarts
 * for an update anyway (one window for all of them, REV-024 I2).
 */
export const DRAIN_CAP_MS = 2 * 60_000
/** REV-024 M2: after handing over, Codehouse is expected to be gone within this; if not, the hold is lifted. */
export const HANDOVER_WATCHDOG_MS = 5 * 60_000

export interface UpdateResult {
  ok: boolean
  mode?: string
  from?: string
  to?: string
  reason?: string
  at?: string
}

export interface UpdateStatus {
  current: string
  /** "release": installed from a release or the installer. "source": run from the source folder. */
  kind: "release" | "source"
  canInstall: boolean
  why?: string
  previous?: string
  settings: UpdateSettings
  where: string
  tokenSet: boolean
  checking: boolean
  lastCheck?: string
  nextCheck?: string
  checkError?: string
  latest?: { version: string; notes: string; publishedAt?: string }
  /** A newer version you have not skipped. */
  available: boolean
  phase: "idle" | "preparing" | "ready" | "applying" | "failed"
  progress?: StageProgress
  error?: string
  /** The version built and checked beside this one, ready to switch to. */
  ready?: string
  /** You chose Update now for this version: Codehouse switches as soon as it is ready, whatever the screen does. */
  applyWhenReady?: string
  lastResult?: UpdateResult
  /**
   * This copy arrived by an old update route (an install made before a rename) and still has to move into its own
   * folder: Codehouse closes, its installer runs by itself, and Codehouse opens again there.
   */
  moveOver?: { phase: "waiting" | "preparing" | "applying" | "failed"; error?: string }
  /** E-098: the last rehearsal of a version before switching to it. */
  rehearsal?: { version: string; state: "passed" | "failed" | "skipped"; why: string }
  /** FI-022 (R-312): an automatic update is coming: this version, at or after this moment, at the first quiet one. */
  autoNotice?: { version: string; dueAt: string }
}

/** The folder a copy that arrived by an old route moves into, beside the one it is in. */
export const OWN_FOLDER = "Codehouse"

export interface UpdateServiceOptions {
  /** The folder Codehouse.exe is in. Undefined when Codehouse runs from its source folder. */
  installDir: string | undefined
  /** Version shown when there is no installed release.json (source folder). */
  sourceVersion: string
  /** %LOCALAPPDATA%\Gatehouse\updates */
  dir: string
  source: UpdateSource
  keys?: readonly string[]
  settings: () => UpdateSettings
  saveSettings: (s: UpdateSettings) => Promise<void>
  audit: (event: string, input: Record<string, unknown>) => Promise<void>
  log: (line: string) => void
  tokenSet?: () => boolean
  firstCheckDelayMs?: number
  stage?: typeof stageRelease
  now?: () => Date
  /** E-098: rehearses the staged release against a synthetic data folder before Codehouse switches to it. */
  rehearse?: (staged: string) => Promise<{ state: "passed" | "failed" | "skipped"; why: string }>
  /** FI-015: true when nothing would be cut short by a restart (no session working, starting or waiting on you). */
  quiet?: () => boolean
  /**
   * N34: after the longest wait, refuse new tool calls and wait up to capMs for those running to finish; resolves with
   * what it waited for, for the record. Absent: Codehouse restarts without waiting.
   */
  drain?: (capMs: number, signal?: AbortSignal) => Promise<Record<string, unknown>>
  /** N34: the drained update did not go ahead; tool calls are allowed again. */
  undrain?: () => void
  /** For tests: the handover watchdog's wait (HANDOVER_WATCHDOG_MS). */
  handoverWatchdogMs?: number
}

/** E-098: the new version's rehearsal failed, so Codehouse stays where it is; the version stays ready to switch anyway. */
export class RehearsalFailed extends Error {}

export class UpdateService extends EventEmitter<{
  status: [UpdateStatus]
  apply: [{ updater: string; plan: string }]
}> {
  readonly #o: UpdateServiceOptions
  readonly #installed: ReturnType<typeof readInstalled>
  #timer: NodeJS.Timeout | undefined
  #checking = false
  #lastCheck: string | undefined
  #nextCheck: string | undefined
  #checkError: string | undefined
  #latest: { manifest: ReleaseManifest; bytes: Buffer; signature: string } | undefined
  #phase: UpdateStatus["phase"] = "idle"
  #progress: StageProgress | undefined
  #error: string | undefined
  #ready: string | undefined
  #lastResult: UpdateResult | undefined
  #applyWhenReady: string | undefined
  #rehearsal: UpdateStatus["rehearsal"]
  #why: string | undefined
  #busy: Promise<unknown> = Promise.resolve()
  #moveOver: UpdateStatus["moveOver"]
  #autoTimer: NodeJS.Timeout | undefined
  /** FI-015: a version installing by itself did not get through its rehearsal; it is not tried by itself again. */
  #autoGaveUp: string | undefined
  /** FI-022: the notice shown before an automatic update. */
  #notice: { version: string; dueAt: number } | undefined
  /** FI-022: Cancel on the notice: this version is not installed by itself (a newer one starts again). */
  #autoCancelled: string | undefined

  constructor(o: UpdateServiceOptions) {
    super()
    this.#o = o
    this.#installed = o.installDir ? readInstalled(o.installDir) : undefined
    fs.mkdirSync(o.dir, { recursive: true })
    this.#why = this.#whyNot()
    if (o.installDir && fs.existsSync(path.join(o.installDir, MOVE_OVER_FILE)))
      this.#moveOver = { phase: "waiting" }
    this.#readResult()
    // A version built before a restart is still ready if it is complete and newer.
    const marker = this.#staged && path.join(this.#staged, STAGED_MARKER)
    if (marker && fs.existsSync(marker)) {
      const v = fs.readFileSync(marker, "utf8").trim()
      if (parseVersion(v) && isNewer(v, this.current)) {
        this.#ready = v
        this.#phase = "ready"
      }
    }
  }

  get current(): string {
    return this.#installed?.version ?? this.#o.sourceVersion
  }

  get #staged(): string | undefined {
    return this.#o.installDir ? `${this.#o.installDir}.next` : undefined
  }

  get #previousDir(): string | undefined {
    return this.#o.installDir ? `${this.#o.installDir}.previous` : undefined
  }

  #whyNot(): string | undefined {
    if (!this.#o.installDir || !this.#installed)
      return macAppWhy() ?? "Codehouse is running from its source folder. Update it with git pull, or install it with Codehouse-Setup.exe."
    try {
      const probe = `${this.#o.installDir}.write-check`
      fs.mkdirSync(probe, { recursive: true })
      fs.rmSync(probe, { recursive: true, force: true })
    } catch {
      return `Codehouse cannot write next to ${this.#o.installDir}, so it cannot update itself there. Install it with Codehouse-Setup.exe, which puts it in your own Programs folder.`
    }
    return undefined
  }

  #readResult(): void {
    const file = path.join(this.#o.dir, "result.txt")
    if (!fs.existsSync(file)) {
      const seen = path.join(this.#o.dir, "result.seen.txt")
      if (fs.existsSync(seen)) this.#lastResult = parseResult(fs.readFileSync(seen, "utf8"))
      return
    }
    const r = parseResult(fs.readFileSync(file, "utf8"))
    fs.renameSync(file, path.join(this.#o.dir, "result.seen.txt"))
    this.#lastResult = r
    const event =
      r.mode === "moveover"
        ? r.ok
          ? "update_moved_over"
          : "update_move_over_failed"
        : r.ok
          ? r.mode === "rollback"
            ? "update_rolled_back"
            : "update_installed"
          : "update_failed"
    // A move-over that failed is not tried again by itself, so a problem cannot close Codehouse over and over:
    // Settings, Updates has Finish the move.
    if (r.mode === "moveover" && !r.ok && this.#moveOver)
      this.#moveOver = {
        phase: "failed",
        error: r.reason ?? "The installer did not finish the move.",
      }
    void this.#o.audit(event, { from: r.from, to: r.to, reason: r.reason }).catch(() => undefined)
    // A version that would not start here is not offered again until a newer one comes out.
    if (!r.ok && r.to && r.mode === "apply") void this.skip(r.to).catch(() => undefined)
  }

  status(): UpdateStatus {
    const s = this.#o.settings()
    const latest = this.#latest?.manifest
    const prev = this.#previousDir && readInstalled(this.#previousDir)
    return {
      current: this.current,
      kind: this.#installed ? "release" : "source",
      canInstall: this.#why === undefined,
      ...(this.#why ? { why: this.#why } : {}),
      ...(prev ? { previous: prev.version } : {}),
      settings: s,
      where: this.#o.source.describe(),
      tokenSet: this.#o.tokenSet?.() ?? false,
      checking: this.#checking,
      ...(this.#lastCheck ? { lastCheck: this.#lastCheck } : {}),
      ...(this.#nextCheck ? { nextCheck: this.#nextCheck } : {}),
      ...(this.#checkError ? { checkError: this.#checkError } : {}),
      ...(latest
        ? {
            latest: {
              version: latest.version,
              notes: latest.notes,
              ...(latest.publishedAt ? { publishedAt: latest.publishedAt } : {}),
            },
          }
        : {}),
      available:
        !!latest && isNewer(latest.version, this.current) && !s.skipped.includes(latest.version),
      phase: this.#phase,
      ...(this.#progress ? { progress: this.#progress } : {}),
      ...(this.#error ? { error: this.#error } : {}),
      ...(this.#ready ? { ready: this.#ready } : {}),
      ...(this.#applyWhenReady ? { applyWhenReady: this.#applyWhenReady } : {}),
      ...(this.#rehearsal ? { rehearsal: this.#rehearsal } : {}),
      ...(this.#notice ? { autoNotice: { version: this.#notice.version, dueAt: new Date(this.#notice.dueAt).toISOString() } } : {}),
      ...(this.#lastResult ? { lastResult: this.#lastResult } : {}),
      ...(this.#moveOver ? { moveOver: this.#moveOver } : {}),
    }
  }

  #changed(): void {
    this.emit("status", this.status())
  }

  start(): void {
    // A copy that still has to move looks at once, so the move follows straight on from the update that brought it.
    this.#schedule(
      this.#moveOver?.phase === "waiting" ? 3_000 : (this.#o.firstCheckDelayMs ?? 60_000),
    )
    void this.#cleanUp()
    this.#autoTimer = setInterval(() => void this.autoInstallNow().catch(() => undefined), AUTO_LOOK_MS)
    this.#autoTimer.unref?.()
  }

  stop(): void {
    if (this.#timer) clearTimeout(this.#timer)
    this.#timer = undefined
  }

  /** Stops looking, the automatic install included (shutdown). */
  close(): void {
    this.stop()
    if (this.#autoTimer) clearInterval(this.#autoTimer)
    this.#autoTimer = undefined
  }

  /**
   * FI-015 (owner, 28 Dec: "add a way to force updates to codehouse so it restarts"): with Install updates automatically
   * on, a version that is ready is switched to at the first quiet moment inside the window, the same way as Update now:
   * rehearsed first, and Codehouse-Update.exe goes back to this version by itself if the new one does not start. A
   * failed rehearsal keeps this version and is not retried by itself. Returns what it did, for the record and tests.
   */
  async autoInstallNow(): Promise<"off" | "nothing" | "cancelled" | "outside-window" | "notice" | "waiting" | "busy" | "gave-up" | "installing" | "draining"> {
    // REV-024 M1 (QA-006): the 15 s look comes round while a drain of up to two minutes runs. One run at a time, so there
    // is never a second drain or apply, and only the run that set the hold lifts it.
    if (this.#autoRun) return "draining"
    this.#autoRun = true
    try {
      return await this.#autoInstallOnce()
    } finally {
      this.#autoRun = false
    }
  }

  #autoRun = false
  /** REV-024 L1: Cancel, Later or turning automatic installs off during a drain stops it (for a person; HQ decides on nodes). */
  #drainStop: AbortController | undefined

  async #autoInstallOnce(): Promise<"off" | "nothing" | "cancelled" | "outside-window" | "notice" | "waiting" | "busy" | "gave-up" | "installing"> {
    const s = this.#o.settings()
    if (!s.autoInstall || this.#why) return this.#clearNotice("off")
    const v = this.#ready
    if (this.#phase !== "ready" || !v || s.skipped.includes(v)) return this.#clearNotice("nothing")
    if (this.#autoGaveUp === v) return this.#clearNotice("gave-up")
    if (this.#autoCancelled === v) return this.#clearNotice("cancelled")
    const now = (this.#o.now?.() ?? new Date()).getTime()
    if (!inWindow(new Date(now), s.autoWindow)) return this.#clearNotice("outside-window")
    // FI-022 (R-312): first a notice on the desktop, "Codehouse will update in 5 minutes", with Cancel and Later.
    if (this.#notice?.version !== v) {
      this.#notice = { version: v, dueAt: now + AUTO_NOTICE_MS }
      await this.#o.audit("update_auto_notice", { version: v, dueAt: new Date(this.#notice.dueAt).toISOString() }).catch(() => undefined)
      this.#changed()
      return "notice"
    }
    if (now < this.#notice.dueAt) return "waiting"
    // At the mark, the first clean moment: no session starting, working or waiting on an approval.
    // N34 (Everworld R-406, owner FI-113): sessions that are always working must not hold an update for ever. After the
    // longest wait (autoMaxWaitMinutes, 10 by default), new tool calls are refused, those already running get up to
    // DRAIN_CAP_MS to finish (drain), and Codehouse restarts; the sessions carry on after it.
    let overBusy = false
    let drained: Record<string, unknown> | undefined
    // REV-024 M2: whatever happens from here, a hold this run set is lifted unless Codehouse is handing over, and then
    // a watchdog lifts it if Codehouse is still running a while later (the updater never started, say).
    let held = false
    let handedOver = false
    try {
      if (this.#o.quiet && !this.#o.quiet()) {
        if (now < this.#notice.dueAt + autoMaxWaitMs(s)) return "busy"
        overBusy = true
        held = Boolean(this.#o.drain)
        this.#drainStop = new AbortController()
        drained = await this.#o.drain?.(DRAIN_CAP_MS, this.#drainStop.signal)
        if (this.#drainStop.signal.aborted) {
          await this.#o.audit("update_auto_drain_stopped", { version: v, why: String(this.#drainStop.signal.reason ?? "stopped") }).catch(() => undefined)
          return "cancelled"
        }
      }
      this.#notice = undefined
      await this.#o.audit("update_auto_install", { from: this.current, to: v, ...(s.autoWindow ? { window: `${s.autoWindow.start}-${s.autoWindow.end}` } : {}), ...(overBusy ? { overBusy: true } : {}), ...(drained ? { drained } : {}) }).catch(() => undefined)
      try {
        await this.apply(v)
      } catch (e) {
        this.#autoGaveUp = v
        this.#error = (e as Error).message
        await this.#o.audit("update_auto_install_stopped", { version: v, why: (e as Error).message }).catch(() => undefined)
        this.#changed()
        return "gave-up"
      }
      handedOver = true
      if (held) this.#watchHandover(v)
      return "installing"
    } finally {
      this.#drainStop = undefined
      // N34: the update did not go ahead (or the drain failed), so the sessions may make tool calls again.
      if (held && !handedOver) this.#o.undrain?.()
    }
  }

  /** REV-024 M2: Codehouse should be gone soon after handing over; if it is still here, the hold is lifted. */
  #watchHandover(version: string): void {
    const t = setTimeout(() => {
      this.#o.undrain?.()
      this.#o.log(`update: Codehouse was still running ${Math.round(HANDOVER_WATCHDOG_MS / 60_000)} minutes after handing over to ${version}; tool calls are allowed again`)
      void this.#o.audit("update_handover_stalled", { version }).catch(() => undefined)
    }, this.#o.handoverWatchdogMs ?? HANDOVER_WATCHDOG_MS)
    t.unref?.()
  }

  #clearNotice<T>(why: T): T {
    if (this.#notice) {
      this.#notice = undefined
      this.#changed()
    }
    return why
  }

  /** FI-022: Later on the notice: the automatic update waits an hour more. */
  async autoLater(): Promise<UpdateStatus> {
    // REV-024 L1: a drain under way stops too; its hold is lifted by the run that set it.
    this.#drainStop?.abort("Later")
    if (this.#notice) {
      this.#notice = { ...this.#notice, dueAt: (this.#o.now?.() ?? new Date()).getTime() + AUTO_LATER_MS }
      await this.#o.audit("update_auto_later", { version: this.#notice.version, dueAt: new Date(this.#notice.dueAt).toISOString() }).catch(() => undefined)
      this.#changed()
    }
    return this.status()
  }

  /** FI-022: Cancel on the notice: this version is not installed by itself; a newer one gives a new notice. */
  async autoCancel(): Promise<UpdateStatus> {
    this.#drainStop?.abort("Cancel")
    if (this.#notice) {
      this.#autoCancelled = this.#notice.version
      await this.#o.audit("update_auto_cancel", { version: this.#notice.version }).catch(() => undefined)
      this.#notice = undefined
      this.#changed()
    }
    return this.status()
  }

  #schedule(delayMs?: number): void {
    this.stop()
    const every = this.#o.settings().checkEveryMinutes
    if (every === 0) {
      this.#nextCheck = undefined
      return
    }
    const ms = delayMs ?? every * 60_000
    const now = this.#o.now?.() ?? new Date()
    this.#nextCheck = new Date(now.getTime() + ms).toISOString()
    this.#timer = setTimeout(() => {
      void this.check().finally(() => this.#schedule())
    }, ms)
    this.#timer.unref?.()
  }

  /** Looks for a new release now. Never throws: a failure is shown, and the next check tries again. */
  async check(): Promise<UpdateStatus> {
    if (this.#checking) return this.status()
    this.#checking = true
    this.#changed()
    try {
      const got = await this.#o.source.latest()
      this.#lastCheck = (this.#o.now?.() ?? new Date()).toISOString()
      if (!got) {
        this.#checkError = undefined
        this.#latest = undefined
        return this.status()
      }
      const v = verifyRelease(got.bytes, got.signature, this.#o.keys ?? RELEASE_KEYS)
      if (!v.ok) throw new UpdateError(v.error)
      this.#latest = { manifest: v.manifest, bytes: got.bytes, signature: got.signature }
      this.#checkError = undefined
      if (this.#moveOver?.phase === "waiting") {
        void this.moveOver().catch(() => undefined)
        return this.status()
      }
      const st = this.status()
      if (
        st.available &&
        st.canInstall &&
        (this.#o.settings().downloadInBackground || this.#o.settings().autoInstall === true) &&
        this.#phase !== "preparing" &&
        this.#phase !== "applying" &&
        this.#ready !== v.manifest.version
      )
        void this.prepare(v.manifest.version).catch(() => undefined)
    } catch (e) {
      this.#lastCheck = (this.#o.now?.() ?? new Date()).toISOString()
      this.#checkError =
        e instanceof UpdateError ? e.message : `Could not reach GitHub: ${(e as Error).message}`
    } finally {
      this.#checking = false
      this.#changed()
    }
    return this.status()
  }

  /** Builds the given version beside this one. It must be the newest release found by the last check. */
  async prepare(version: string): Promise<UpdateStatus> {
    if (this.#why) throw new UpdateError(this.#why)
    const l = this.#latest
    if (!l || l.manifest.version !== version)
      throw new UpdateError(
        `Version ${version} is not the newest release. Check for updates again.`,
      )
    if (!isNewer(version, this.current))
      throw new UpdateError(`Version ${version} is not newer than ${this.current}.`)
    if (this.#phase === "preparing" || this.#phase === "applying") return this.status()
    if (this.#phase === "ready" && this.#ready === version) return this.status()
    this.#phase = "preparing"
    this.#error = undefined
    this.#ready = undefined
    this.#changed()
    const run = (this.#o.stage ?? stageRelease)({
      manifest: l.manifest,
      manifestBytes: l.bytes,
      signature: l.signature,
      installDir: this.#o.installDir as string,
      stagedDir: this.#staged as string,
      downloadsDir: path.join(this.#o.dir, "downloads"),
      installed: this.#installed,
      source: this.#o.source,
      onProgress: (p) => {
        this.#progress = p
        this.#changed()
      },
    })
    this.#busy = run.catch(() => undefined)
    try {
      await run
      this.#phase = "ready"
      this.#ready = version
      this.#progress = undefined
      void this.#o.audit("update_downloaded", { version }).catch(() => undefined)
    } catch (e) {
      this.#applyWhenReady = undefined
      this.#phase = "failed"
      this.#progress = undefined
      this.#error =
        e instanceof UpdateError
          ? e.message
          : `The update could not be prepared: ${(e as Error).message}`
      this.#o.log(`update ${version} not prepared: ${(e as Error).message}`)
      await fs.promises
        .rm(this.#staged as string, { recursive: true, force: true })
        .catch(() => undefined)
    } finally {
      this.#changed()
    }
    if (this.#phase === "ready" && this.#applyWhenReady === version) await this.#applyNow(version)
    return this.status()
  }

  /**
   * Update now: switch to this version as soon as it is ready, preparing it first if needed. The Host keeps the
   * choice, so it holds even if the screen reconnects or the dialog is closed while the new version is being built.
   */
  async install(version: string): Promise<UpdateStatus> {
    if (this.#why) throw new UpdateError(this.#why)
    if (this.#phase === "ready" && this.#ready === version) return this.apply(version)
    const l = this.#latest
    if (!l || l.manifest.version !== version)
      throw new UpdateError(
        `Version ${version} is not the newest release. Check for updates again.`,
      )
    this.#applyWhenReady = version
    this.#changed()
    if (this.#phase !== "preparing") void this.prepare(version).catch(() => undefined)
    return this.status()
  }

  async #applyNow(version: string): Promise<void> {
    this.#applyWhenReady = undefined
    try {
      await this.apply(version)
    } catch (e) {
      // A rehearsal that failed leaves the version ready, for you to switch to anyway.
      if (e instanceof RehearsalFailed) {
        this.#error = e.message
        this.#changed()
        return
      }
      this.#phase = "failed"
      this.#error = (e as Error).message
      this.#changed()
    }
  }

  /**
   * Switches to the version that is ready. Codehouse closes and Codehouse-Update.exe takes over. E-098: it is rehearsed
   * first, and a failed rehearsal keeps you on this version unless you switch anyway.
   */
  async apply(version: string, anyway = false): Promise<UpdateStatus> {
    if (this.#why) throw new UpdateError(this.#why)
    if (this.#phase !== "ready" || this.#ready !== version)
      throw new UpdateError(`Version ${version} is not ready yet.`)
    const updater = updaterIn(this.#staged as string)
    if (!updater)
      throw new UpdateError(
        "The new version has no Codehouse-Update.exe, so it cannot be switched to.",
      )
    if (this.#o.rehearse && !anyway) {
      const r = await this.#o.rehearse(this.#staged as string).catch((e: Error) => ({ state: "failed" as const, why: `the rehearsal could not run: ${e.message}` }))
      this.#rehearsal = { version, state: r.state, why: r.why }
      await this.#o.audit("update_rehearsed", { version, state: r.state, why: r.why }).catch(() => undefined)
      this.#changed()
      if (r.state === "failed") throw new RehearsalFailed(`Codehouse stays on ${this.current}: the rehearsal of ${version} failed (${r.why}). You can switch anyway.`)
    } else if (anyway) await this.#o.audit("update_switched_anyway", { version, rehearsal: this.#rehearsal?.state ?? "not run" }).catch(() => undefined)
    this.#error = undefined
    await this.#handOver(updater, "apply", this.#staged as string, version)
    return this.status()
  }

  /** Goes back to the version kept beside this one. The version you leave is skipped. */
  async rollback(): Promise<UpdateStatus> {
    if (this.#why) throw new UpdateError(this.#why)
    const prev = this.#previousDir && readInstalled(this.#previousDir)
    if (!prev) throw new UpdateError("There is no earlier version kept to go back to.")
    const updater = updaterIn(this.#o.installDir as string)
    if (!updater) throw new UpdateError("Codehouse-Update.exe is missing from this version.")
    await this.skip(this.current)
    await this.#handOver(updater, "rollback", this.#previousDir as string, prev.version)
    return this.status()
  }

  async #handOver(
    updaterSrc: string,
    mode: "apply" | "rollback",
    candidate: string,
    to: string,
  ): Promise<void> {
    await this.#busy
    const updater = path.join(this.#o.dir, "Codehouse-Update.exe")
    fs.copyFileSync(updaterSrc, updater)
    const plan = path.join(this.#o.dir, "plan.txt")
    const health = path.join(this.#o.dir, "started.json")
    fs.writeFileSync(
      plan,
      [
        `mode=${mode}`,
        `install=${this.#o.installDir}`,
        `candidate=${candidate}`,
        `previous=${this.#previousDir}`,
        `from=${this.current}`,
        `to=${to}`,
        `health=${health}`,
        `result=${path.join(this.#o.dir, "result.txt")}`,
        "timeout=240",
        "",
      ].join("\r\n"),
    )
    this.#phase = "applying"
    this.#changed()
    await this.#o.audit(mode === "apply" ? "update_started" : "update_rollback_started", {
      from: this.current,
      to,
    })
    this.emit("apply", { updater, plan })
  }

  /**
   * Finishes moving a copy that arrived by an old update route: downloads the newest release's installer, checks it
   * against the signed description, and hands over to Codehouse-Update.exe, which runs it once Codehouse has closed.
   * The installer installs into the Codehouse folder beside this one, removes this folder and its shortcuts, and
   * starts Codehouse there. Your data is not in either folder.
   */
  async moveOver(): Promise<UpdateStatus> {
    if (!this.#moveOver)
      throw new UpdateError("This copy of Codehouse is already in its own folder.")
    if (this.#moveOver.phase === "preparing" || this.#moveOver.phase === "applying")
      return this.status()
    if (this.#why) throw new UpdateError(this.#why)
    const l = this.#latest
    const inst = l?.manifest.installer
    if (!l || !inst) {
      this.#moveOver = {
        phase: "failed",
        error: l
          ? `Release ${l.manifest.version} has no installer to finish the move with.`
          : "Check for updates first: the move uses the newest release's installer.",
      }
      this.#changed()
      return this.status()
    }
    this.#moveOver = { phase: "preparing" }
    this.#changed()
    try {
      const dl = path.join(this.#o.dir, "downloads", l.manifest.version)
      await fs.promises.mkdir(dl, { recursive: true })
      const setup = path.join(dl, inst.name)
      // A dropped connection is tried again a few times; a file that does not match is refused at once.
      for (let attempt = 1; ; attempt++) {
        try {
          await this.#o.source.download(
            l.manifest.version,
            inst.name,
            { size: inst.size, sha256: inst.sha256 },
            setup,
            () => undefined,
          )
          break
        } catch (e) {
          if (e instanceof UpdateError || attempt >= 4) throw e
          this.#o.log(`installer download dropped (${(e as Error).message}), trying again`)
          await new Promise((r) => setTimeout(r, 2000 * attempt))
        }
      }
      const updater = updaterIn(this.#o.installDir as string)
      if (!updater) throw new UpdateError("Codehouse-Update.exe is missing from this version.")
      await this.#busy
      const copy = path.join(this.#o.dir, "Codehouse-Update.exe")
      fs.copyFileSync(updater, copy)
      const plan = path.join(this.#o.dir, "plan.txt")
      fs.writeFileSync(
        plan,
        [
          "mode=moveover",
          `install=${this.#o.installDir}`,
          `setup=${setup}`,
          `target=${path.join(path.dirname(this.#o.installDir as string), OWN_FOLDER)}`,
          `from=${this.current}`,
          `to=${l.manifest.version}`,
          `health=${path.join(this.#o.dir, "started.json")}`,
          `result=${path.join(this.#o.dir, "result.txt")}`,
          "timeout=300",
          "",
        ].join("\r\n"),
      )
      this.#moveOver = { phase: "applying" }
      this.#changed()
      await this.#o.audit("update_move_over_started", {
        from: this.current,
        to: l.manifest.version,
      })
      this.emit("apply", { updater: copy, plan })
    } catch (e) {
      this.#moveOver = {
        phase: "failed",
        error:
          e instanceof UpdateError
            ? e.message
            : `The move could not start: ${(e as Error).message}`,
      }
      this.#o.log(`move-over not started: ${(e as Error).message}`)
      this.#changed()
    }
    return this.status()
  }

  /** Called once the Host is ready, so Codehouse-Update.exe knows the version it started really works. */
  markStarted(pid: number): void {
    if (!this.#installed) return
    // Only an update waiting for this version reads it, so failing to write it must never stop Codehouse starting.
    try {
      fs.mkdirSync(this.#o.dir, { recursive: true })
      fs.writeFileSync(
        path.join(this.#o.dir, "started.json"),
        JSON.stringify({ version: this.current, pid, at: new Date().toISOString() }) + "\n",
      )
    } catch (e) {
      this.#o.log(`could not record that this version started (${(e as Error).message})`)
    }
  }

  async skip(version: string): Promise<UpdateStatus> {
    if (!parseVersion(version)) throw new UpdateError("That is not a version.")
    const s = this.#o.settings()
    if (!s.skipped.includes(version)) {
      await this.#o.saveSettings({ ...s, skipped: [...s.skipped, version].slice(-50) })
      void this.#o.audit("update_skipped", { version }).catch(() => undefined)
    }
    if (this.#applyWhenReady === version) this.#applyWhenReady = undefined
    if (this.#ready === version && this.#phase === "ready") {
      this.#ready = undefined
      this.#phase = "idle"
      await fs.promises
        .rm(this.#staged as string, { recursive: true, force: true })
        .catch(() => undefined)
    }
    this.#changed()
    return this.status()
  }

  async unskip(version: string): Promise<UpdateStatus> {
    const s = this.#o.settings()
    await this.#o.saveSettings({ ...s, skipped: s.skipped.filter((v) => v !== version) })
    this.#changed()
    return this.status()
  }

  async setSettings(p: UpdateSettingsPatch): Promise<UpdateStatus> {
    if (p.autoInstall === false) this.#drainStop?.abort("automatic installs turned off")
    if (
      p.checkEveryMinutes !== undefined &&
      !(UPDATE_INTERVALS as readonly number[]).includes(p.checkEveryMinutes)
    )
      throw new UpdateError(`Check every must be one of ${UPDATE_INTERVALS.join(", ")} minutes.`)
    const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/
    if (p.autoWindow && !(hhmm.test(p.autoWindow.start) && hhmm.test(p.autoWindow.end)))
      throw new UpdateError("The window's times are HH:MM, such as 02:00 and 06:00.")
    const { autoWindow, ...rest } = p
    const next: UpdateSettings = { ...this.#o.settings(), ...rest }
    // Kept as an empty key so the saved file, which merges, loses it too.
    if (autoWindow === null) (next as { autoWindow?: unknown }).autoWindow = undefined
    else if (autoWindow) next.autoWindow = autoWindow
    if (p.autoInstall !== undefined && p.autoInstall !== this.#o.settings().autoInstall)
      void this.#o.audit(p.autoInstall ? "update_auto_on" : "update_auto_off", next.autoWindow ? { window: `${next.autoWindow.start}-${next.autoWindow.end}` } : {}).catch(() => undefined)
    await this.#o.saveSettings(next)
    if (p.checkEveryMinutes !== undefined) this.#schedule()
    this.#changed()
    return this.status()
  }

  dismissResult(): UpdateStatus {
    this.#lastResult = undefined
    fs.rmSync(path.join(this.#o.dir, "result.seen.txt"), { force: true })
    this.#changed()
    return this.status()
  }

  /** Leftovers from earlier updates: half-built folders, swapped-out folders, old downloads. Best effort. */
  async #cleanUp(): Promise<void> {
    const install = this.#o.installDir
    if (!install) return
    const parent = path.dirname(install)
    const base = path.basename(install)
    try {
      for (const name of await fs.promises.readdir(parent)) {
        const full = path.join(parent, name)
        if (name.startsWith(`${base}.old-`) || name.startsWith(`${base}.failed-`))
          await fs.promises.rm(full, { recursive: true, force: true }).catch(() => undefined)
      }
      const staged = this.#staged as string
      if (fs.existsSync(staged) && !this.#ready && this.#phase === "idle")
        await fs.promises.rm(staged, { recursive: true, force: true }).catch(() => undefined)
      const dl = path.join(this.#o.dir, "downloads")
      if (fs.existsSync(dl))
        for (const v of await fs.promises.readdir(dl))
          if (v !== this.#ready && (!parseVersion(v) || compareVersions(v, this.current) <= 0))
            await fs.promises
              .rm(path.join(dl, v), { recursive: true, force: true })
              .catch(() => undefined)
    } catch {
      // Leftovers only cost disk space.
    }
  }

  /** The installed release.json, for the start-up line. */
  static installedVersion(installDir: string): string | undefined {
    try {
      return (
        JSON.parse(fs.readFileSync(path.join(installDir, MANIFEST_FILE), "utf8")) as {
          version?: string
        }
      ).version
    } catch {
      return undefined
    }
  }
}

/**
 * What the Host uses of an update service. Mac fork (18 Nov): the Mac app's own is MacUpdateService (service-mac.ts),
 * with the same face, so this class and Windows' updates are unchanged.
 */
export interface Updates {
  readonly current: string
  status(): UpdateStatus
  start(): void
  stop(): void
  check(): Promise<UpdateStatus>
  prepare(version: string): Promise<UpdateStatus>
  install(version: string): Promise<UpdateStatus>
  apply(version: string, anyway?: boolean): Promise<UpdateStatus>
  rollback(): Promise<UpdateStatus>
  moveOver(): Promise<UpdateStatus>
  markStarted(pid: number): void
  skip(version: string): Promise<UpdateStatus>
  unskip(version: string): Promise<UpdateStatus>
  setSettings(p: UpdateSettingsPatch): Promise<UpdateStatus>
  /** FI-022: the automatic update's notice (Windows; the Mac app is updated by hand). */
  autoLater?(): Promise<UpdateStatus>
  autoCancel?(): Promise<UpdateStatus>
  dismissResult(): UpdateStatus
  on(event: "status", listener: (s: UpdateStatus) => void): unknown
  on(event: "apply", listener: (a: { updater: string; plan: string }) => void): unknown
  off(event: "status", listener: (s: UpdateStatus) => void): unknown
  off(event: "apply", listener: (a: { updater: string; plan: string }) => void): unknown
}

/**
 * The updater in a version's folder.
 */
export function updaterIn(dir: string): string | undefined {
  for (const name of ["Codehouse-Update.exe"]) {
    const p = path.join(dir, name)
    if (fs.existsSync(p)) return p
  }
  return undefined
}

/** result.txt, written by Codehouse-Update.exe: key=value lines. */
export function parseResult(text: string): UpdateResult {
  const kv = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf("=")
    if (i > 0) kv.set(line.slice(0, i).trim(), line.slice(i + 1).trim())
  }
  const pick = (k: string) => (kv.get(k) ? { [k]: (kv.get(k) as string).slice(0, 500) } : {})
  return {
    ok: kv.get("ok") === "true",
    ...pick("mode"),
    ...pick("from"),
    ...pick("to"),
    ...pick("reason"),
    ...pick("at"),
  }
}
