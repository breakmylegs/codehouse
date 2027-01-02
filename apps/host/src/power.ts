/**
 * E-089 (expansion, Wave E1): battery-aware scheduling. The Host reads whether the computer runs on battery: on Windows
 * from Codehouse-Helper.exe --power every two minutes, or Win32_Battery through PowerShell every ten when the helper cannot
 * answer (N30, REV-018 F5); on a Mac from pmset every ten. On battery, the heavy jobs Codehouse
 * starts by itself (routines, the timeline's summaries) wait and run when mains power is back, and new sessions start
 * at a lower resource level. Extreme approval keeps running unless you turned on "Pause Extreme on battery". Each change
 * of power state is in the audit log.
 *
 * Mac fork (owner, 25 Nov): a Mac's reading also gives the charge. On battery at LOW_BATTERY_PERCENT or less, the
 * battery is low: Extreme approval pauses whatever the setting says, and the Mac is no longer kept awake (main.ts), so
 * an unattended run does not drain it. Both come back on mains power. REV-024 L2: the helper's Windows reading gives the
 * charge too, so the same low-battery rule now applies on Windows (it only pauses; PowerShell's reading has no charge).
 */
// N36, FI-163: started by a worker thread on Windows, so a reading does not hold the Host's event loop.
import { execFileOffThread as execFile, quietStart } from "@gatehouse/shared/node"

export type PowerSource = "battery" | "mains" | "unknown"
/** A reading with the charge, where the computer gives it (a Mac). */
export type PowerReading = PowerSource | { source: PowerSource; percent?: number }

/** On battery at this charge or less, the battery is low (macOS warns at 10%, so this is before it). */
export const LOW_BATTERY_PERCENT = 20

/** How often the power source is read (N30: was two minutes). */
export const POWER_CHECK_MS = 10 * 60_000

/** Win32_Battery's BatteryStatus: 1 is discharging (on battery); any other, or no battery, is mains. */
export function parseWindows(stdout: string): PowerSource {
  const codes = stdout.split(/\s+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n))
  if (!codes.length) return "mains"
  return codes.some((c) => c === 1) ? "battery" : "mains"
}

/** `pmset -g batt` says "Now drawing from 'Battery Power'" or "'AC Power'". */
export function parseMac(stdout: string): PowerSource {
  if (/'Battery Power'/.test(stdout)) return "battery"
  if (/'AC Power'/.test(stdout)) return "mains"
  return "unknown"
}

/** The charge in `pmset -g batt`'s battery line ("-InternalBattery-0 (id=...)	85%; discharging; ..."). */
export function parseMacPercent(stdout: string): number | undefined {
  const m = /\t(\d{1,3})%;/.exec(stdout) ?? /\s(\d{1,3})%;/.exec(stdout)
  const n = m ? Number(m[1]) : NaN
  return n >= 0 && n <= 100 ? n : undefined
}

function parseMacReading(stdout: string): PowerReading {
  const percent = parseMacPercent(stdout)
  return { source: parseMac(stdout), ...(percent !== undefined ? { percent } : {}) }
}

export function readPower(platform: NodeJS.Platform = process.platform): Promise<PowerReading> {
  return new Promise((resolve) => {
    const done = (parse: (s: string) => PowerReading) => (e: Error | null, out: string | Buffer) => resolve(e ? "unknown" : parse(String(out)))
    if (platform === "win32")
      execFile(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance -ClassName Win32_Battery).BatteryStatus"],
        { ...quietStart(), timeout: 20_000 },
        done(parseWindows),
      )
    else if (platform === "darwin") execFile("pmset", ["-g", "batt"], { timeout: 10_000 }, done(parseMacReading))
    else resolve("unknown")
  })
}

/** Codehouse-Helper.exe --power's answer: ac 0 battery, 1 mains, 255 unknown; percent 0 to 100, 255 unknown. */
export function parseHelperPower(stdout: string): PowerReading {
  const j = JSON.parse(stdout) as { ac?: unknown; percent?: unknown }
  const source: PowerSource = j.ac === 0 ? "battery" : j.ac === 1 ? "mains" : "unknown"
  const percent = typeof j.percent === "number" && j.percent >= 0 && j.percent <= 100 ? j.percent : undefined
  return { source, ...(percent !== undefined ? { percent } : {}) }
}

/**
 * REV-018 F5 (QA-006, 30 Dec): on Windows, the power reading comes from Codehouse-Helper.exe (GetSystemPowerStatus),
 * with no PowerShell, so it can be taken every two minutes again. An older helper without --power, or none, falls back to
 * PowerShell, read every ten minutes (POWER_CHECK_MS).
 */
export function readPowerWith(helperExe: () => string | undefined, platform: NodeJS.Platform = process.platform): { read: () => Promise<PowerReading>; everyMs: () => number } {
  let helperWorks = platform === "win32"
  // FI-163 (1 Jan): one slow answer under load (a timeout) gave up on the helper for good, and every reading after it
  // started a PowerShell (7.1 s on the event loop, 2.0.1060's stall profile). Only three failures in a row give up.
  let failures = 0
  return {
    read: () =>
      new Promise((resolve) => {
        const exe = platform === "win32" && helperWorks ? helperExe() : undefined
        if (!exe) return void readPower(platform).then(resolve)
        execFile(exe, ["--power"], { ...quietStart(), timeout: 10_000, lane: "fast" }, (e, out) => {
          try {
            if (e) throw e
            resolve(parseHelperPower(String(out)))
            failures = 0
          } catch {
            if (++failures >= HELPER_GIVE_UP) helperWorks = false
            // This once, no reading rather than a PowerShell: the next check asks the helper again.
            if (helperWorks) resolve("unknown")
            else void readPower(platform).then(resolve)
          }
        })
      }),
    everyMs: () => (platform === "win32" && helperWorks && helperExe() ? POWER_HELPER_CHECK_MS : POWER_CHECK_MS),
  }
}

/** Failures of the helper in a row after which the PowerShell reading takes over. */
export const HELPER_GIVE_UP = 3

/** How often the power source is read when the helper answers (no PowerShell). */
export const POWER_HELPER_CHECK_MS = 2 * 60_000

export interface PowerDeps {
  read?: () => Promise<PowerReading>
  /** A change of source; or, with `low`, the battery going low on a Mac, with its charge. */
  audit: (input: { source: PowerSource; was: PowerSource; low?: true; percent?: number }) => Promise<unknown>
  /** The setting "Pause Extreme on battery" (off unless chosen). */
  pauseExtremeOnBattery: () => boolean
  /** Pauses each Extreme session, for the battery; called when power goes to battery with the setting on. */
  pauseExtreme?: () => void
  /** Starts again the sessions the battery paused; called when power goes back to mains. */
  resumeExtreme?: () => void
  log?: (line: string) => void
}

export class Power {
  #source: PowerSource = "unknown"
  #percent: number | undefined
  #waiting: Array<{ name: string; run: () => void }> = []
  #timer: NodeJS.Timeout | undefined

  constructor(private readonly d: PowerDeps) {}

  get source(): PowerSource {
    return this.#source
  }

  get onBattery(): boolean {
    return this.#source === "battery"
  }

  /** Mac fork: on battery at LOW_BATTERY_PERCENT or less. Never without a charge in the reading (Windows). */
  get low(): boolean {
    return this.onBattery && this.#percent !== undefined && this.#percent <= LOW_BATTERY_PERCENT
  }

  /** Jobs waiting for mains power, by name. */
  waiting(): string[] {
    return this.#waiting.map((w) => w.name)
  }

  /** Runs a heavy job now, or keeps it until mains power is back when on battery. */
  heavy(name: string, run: () => void): "ran" | "deferred" {
    if (!this.onBattery) {
      run()
      return "ran"
    }
    // One of each kind waits: a routine due again while on battery runs once when power is back.
    if (!this.#waiting.some((w) => w.name === name)) this.#waiting.push({ name, run })
    return "deferred"
  }

  /** The resource level a new session starts with when none is given. */
  defaultResources<T extends string>(usual: T, low: T): T {
    return this.onBattery ? low : usual
  }

  /** Takes a reading, and acts on a change. */
  async check(): Promise<PowerSource> {
    const reading = await (this.d.read ?? readPower)()
    const next = typeof reading === "string" ? reading : reading.source
    if (next === "unknown") return this.#source
    const wasLow = this.low
    if (typeof reading !== "string") this.#percent = reading.percent
    if (next === this.#source) {
      if (this.low && !wasLow) await this.#wentLow()
      return this.#source
    }
    const was = this.#source
    this.#source = next
    await this.d.audit({ source: next, was })
    this.d.log?.(`power: now on ${next}`)
    if (next === "battery" && this.d.pauseExtremeOnBattery()) this.d.pauseExtreme?.()
    else if (this.low) await this.#wentLow()
    if (next === "mains") {
      if (was === "battery") this.d.resumeExtreme?.()
      const due = this.#waiting
      this.#waiting = []
      for (const w of due) w.run()
    }
    return next
  }

  /** The battery went low: audited, and Extreme approval pauses until mains power (resumeExtreme, as above). */
  async #wentLow(): Promise<void> {
    await this.d.audit({ source: this.#source, was: this.#source, low: true, ...(this.#percent !== undefined ? { percent: this.#percent } : {}) })
    this.d.log?.(`power: the battery is low (${this.#percent}%)`)
    this.d.pauseExtreme?.()
  }

  /**
   * N30 (Everworld R-390, 30 Dec): each reading on Windows starts a PowerShell, which endpoint security makes cost about
   * 3 s; every two minutes was the most frequent start Codehouse made by itself. Every ten minutes is enough to hold
   * back heavy jobs on battery.
   */
  /**
   * REV-024 L3: the wait is asked again before each reading, so when the helper stops answering and the PowerShell
   * reading takes over, it is taken every ten minutes, not every two.
   */
  start(everyMs: number | (() => number) = POWER_CHECK_MS): void {
    const wait = typeof everyMs === "function" ? everyMs : () => everyMs
    const next = () => {
      if (this.#stopped) return
      this.#timer = setTimeout(() => {
        void this.check().finally(next)
      }, wait())
      this.#timer.unref?.()
    }
    void this.check().finally(next)
  }

  stop(): void {
    clearTimeout(this.#timer)
    this.#timer = undefined
    this.#stopped = true
  }
  #stopped = false
}
