/**
 * Owner, 15 Dec: "Only one version of codehouse should be able to be run at any one time. Currently there are times when
 * a second instance is tried to be started and that just causes issues." host.log showed a second Host starting while
 * the first ran (after the update to 2.0.824 on 14 Dec, and at 08:02 on 15 Dec): it waited 30 s for the port, stopped
 * with code 1, and the window started it again three times, then said Codehouse had stopped unexpectedly.
 *
 * One Host per data folder, whatever started it: a lock file holding the Host's process id, made with exclusive create.
 * A second Host waits for the first to go (a restart or an update closes it within seconds), and if it does not, stops
 * at once with ALREADY_RUNNING_EXIT, which the window takes as "already running", not as a crash. A lock left by a Host
 * that has gone (its process is not there) is taken over; so is one whose process is there but whose Host never took
 * its port in LOCK_STALE_MS (the id reused by some other program).
 */
import fs from "node:fs"
import path from "node:path"

export const LOCK_FILE = "host.lock"
/** The Host's exit code for "another Codehouse is running": the window does not start it again. */
export const ALREADY_RUNNING_EXIT = 3
/** A Host takes its port within a few minutes of starting (sessions come back first); a lock older without it is stale. */
export const LOCK_STALE_MS = 10 * 60_000

export interface LockHolder {
  pid: number
  startedAt: string
  version?: string
}

export interface LockDeps {
  pid: number
  version?: string
  /** Whether a process with this id is running. */
  alive: (pid: number) => boolean
  /** Whether the Host's port is taken (the holder is serving). */
  portTaken: () => Promise<boolean>
  now?: () => number
  /** How long to wait for a running Host to go before giving up. */
  waitMs?: number
  everyMs?: number
}

export type LockResult = { ok: true; release: () => void } | { ok: false; holder: LockHolder }

/** Whether a process is running: signal 0 checks without sending anything; EPERM means it is there but not ours. */
export function processAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM"
  }
}

function readHolder(file: string): LockHolder | undefined {
  try {
    const v = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<LockHolder>
    return typeof v.pid === "number" && typeof v.startedAt === "string" ? { pid: v.pid, startedAt: v.startedAt, ...(typeof v.version === "string" ? { version: v.version } : {}) } : undefined
  } catch {
    return undefined
  }
}

/** Takes the data folder's Host lock, waiting for a running Host to go; or says who holds it. */
export async function takeInstanceLock(dir: string, d: LockDeps): Promise<LockResult> {
  const file = path.join(dir, LOCK_FILE)
  const now = d.now ?? Date.now
  const until = now() + (d.waitMs ?? 30_000)
  fs.mkdirSync(dir, { recursive: true })
  for (;;) {
    const mine: LockHolder = { pid: d.pid, startedAt: new Date(now()).toISOString(), ...(d.version ? { version: d.version } : {}) }
    try {
      const fd = fs.openSync(file, "wx")
      fs.writeSync(fd, JSON.stringify(mine) + "\n")
      fs.closeSync(fd)
      return {
        ok: true,
        release: () => {
          // Only our own lock: never one a later Host has taken.
          if (readHolder(file)?.pid === d.pid) fs.rmSync(file, { force: true })
        },
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e
    }
    const holder = readHolder(file)
    const stale =
      !holder ||
      holder.pid === d.pid ||
      !d.alive(holder.pid) ||
      (now() - Date.parse(holder.startedAt) > LOCK_STALE_MS && !(await d.portTaken()))
    if (stale) {
      fs.rmSync(file, { force: true })
      continue
    }
    if (now() >= until) return { ok: false, holder }
    await new Promise((r) => setTimeout(r, Math.min(d.everyMs ?? 1000, Math.max(0, until - now()))))
  }
}

/** What started this process, for host.log: its parent's id and, where it can be read, its program. Never fails. */
export async function startedBy(ppid: number): Promise<string> {
  const { execFile } = await import("node:child_process")
  const name = await new Promise<string | undefined>((resolve) => {
    const done = (out?: string) => resolve(out?.trim() || undefined)
    try {
      if (process.platform === "win32")
        execFile("tasklist", ["/FI", `PID eq ${ppid}`, "/FO", "CSV", "/NH"], { timeout: 5000, windowsHide: true }, (e, out) => done(e ? undefined : /^"([^"]+)"/.exec(out)?.[1]))
      else execFile("ps", ["-o", "comm=", "-p", String(ppid)], { timeout: 5000 }, (e, out) => done(e ? undefined : out))
    } catch {
      done()
    }
  })
  return `process ${ppid}${name ? ` (${name})` : ""}`
}
