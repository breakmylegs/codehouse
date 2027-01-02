/**
 * N36, FI-163 (2 Jan 2027): on Windows, Node starts a program (CreateProcess) on the thread that calls spawn. With the
 * endpoint agents on this laptop one start takes seconds, so each start the Host made held its event loop for that
 * long: host.log showed 32 stalls every 10 minutes, a median of 8.9 s, about half of the time held, with spawn most of
 * each stall profile. Starting programs with no console (quietStart) made each cheaper, not free.
 *
 * Here a small pool of worker threads starts them instead: CreateProcess then holds a worker, not the event loop, and
 * a slow start in one worker does not queue the next behind it. The caller's side is execFile's: the same callback
 * (error, stdout, stderr), its timeout and maxBuffer, and a handle to kill the program or close its input.
 *
 * Only on Windows, where the stall is; elsewhere, or if a worker cannot be started, the program is started here as
 * before. Nothing about what is run changes: the same file, arguments, folder and environment.
 */
import { execFile, type ExecFileOptions } from "node:child_process"
import { Worker } from "node:worker_threads"

export interface OffThreadOptions {
  cwd?: string
  env?: NodeJS.ProcessEnv
  timeout?: number
  maxBuffer?: number
  encoding?: "buffer" | "utf8"
  detached?: boolean
  windowsHide?: boolean
  /** REV-067 F2: "fast", for the short health readings (memory, power): a worker of their own, never behind git. */
  lane?: "fast"
}

export interface OffThreadError extends Error {
  code?: string | number
  killed?: boolean
  signal?: string | null
}

export type OffThreadCallback = (err: OffThreadError | null, stdout: string | Buffer, stderr: string | Buffer) => void

/** What the caller holds while the program runs: as much of a ChildProcess as the Host's callers use. */
export interface OffThreadChild {
  /** Known once the worker has started it. */
  pid: number | undefined
  kill(signal?: NodeJS.Signals): void
  /** REV-067 F1: stops the program and everything it started, whether or not its pid has reached this thread yet. */
  killTree(): void
  stdin: { end(): void } | null
}

// The worker, as CommonJS source: run with eval, so the Host's one-file bundle needs no file of its own for it.
const WORKER_SOURCE = `
const { parentPort } = require("node:worker_threads")
const { execFile } = require("node:child_process")
const kids = new Map()
parentPort.on("message", (m) => {
  if (m.kind === "kill") {
    const c = kids.get(m.id)
    if (!c) return
    if (m.endStdin) { try { c.stdin && c.stdin.end() } catch {} return }
    // REV-067 F1: the whole tree, here, where the pid is known the moment the program started.
    if (m.tree && process.platform === "win32" && c.pid) execFile("taskkill", ["/pid", String(c.pid), "/T", "/F"], { windowsHide: true }, () => {})
    else c.kill(m.signal || undefined)
    return
  }
  let child
  const done = (err, stdout, stderr) => {
    kids.delete(m.id)
    parentPort.postMessage({ kind: "done", id: m.id, err: err ? { message: String(err.message), code: err.code, killed: err.killed, signal: err.signal } : null, stdout, stderr })
  }
  try {
    child = execFile(m.file, m.args, m.opts, done)
  } catch (e) {
    done(e, "", "")
    return
  }
  kids.set(m.id, child)
  parentPort.postMessage({ kind: "started", id: m.id, pid: child.pid })
})
`

interface Pending {
  cb: OffThreadCallback
  child: OffThreadChild
  buffer: boolean
  /** REV-067 F2: this thread's own deadline for the call. */
  deadline?: ReturnType<typeof setTimeout>
}

/** REV-067 F2: how long past its own time limit a call may go before this thread gives up on it. */
export const DEADLINE_GRACE_MS = 5_000
/** REV-067 F2: the deadline of a call that sets no time limit (a checkpoint's git). */
export const DEFAULT_DEADLINE_MS = 10 * 60_000

/** REV-067 F2: this thread's deadline for a call with the time limit `timeout` (none, or 0: DEFAULT_DEADLINE_MS). */
export function deadlineFor(timeout: number | undefined): number {
  return timeout && timeout > 0 ? timeout + DEADLINE_GRACE_MS : DEFAULT_DEADLINE_MS
}

interface Slot {
  worker: Worker
  running: Map<number, Pending>
}

const MAX_WORKERS = 4

/**
 * An environment with each name once, whatever its case, as Windows reads it: where two names differ only in case
 * (Path and PATH), the first one given wins and the others go, with no value lost from the one kept. Undefined values go.
 */
export function windowsEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {}
  const seen = new Set<string>()
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue
    const key = k.toUpperCase()
    if (seen.has(key)) continue
    seen.add(key)
    out[k] = v
  }
  return out
}

/** How many workers: GATEHOUSE_SPAWN_WORKERS (1 to 4), else 2. */
export function workerCount(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.GATEHOUSE_SPAWN_WORKERS)
  return Number.isInteger(n) && n >= 1 && n <= MAX_WORKERS ? n : 2
}

let slots: Slot[] | undefined
let fastSlot: Slot | undefined
let next = 1
let broken = false
let startedOffThread = 0

/** How many programs the workers have started since the Host began (the Host's pulse counts them with its own). */
export function offThreadStarts(): number {
  return startedOffThread
}

function fail(slot: Slot, why: string): void {
  for (const [id, p] of slot.running) {
    slot.running.delete(id)
    clearTimeout(p.deadline)
    const err: OffThreadError = Object.assign(new Error(why), { code: "EWORKER" })
    p.cb(err, p.buffer ? Buffer.alloc(0) : "", p.buffer ? Buffer.alloc(0) : "")
  }
}

function makeSlot(): Slot {
  const worker = new Worker(WORKER_SOURCE, { eval: true })
  // The workers never keep the Host running by themselves.
  worker.unref()
  const slot: Slot = { worker, running: new Map() }
  worker.on("message", (m: { kind: string; id: number; pid?: number; err?: OffThreadError | null; stdout?: unknown; stderr?: unknown }) => {
    const p = slot.running.get(m.id)
    if (!p) return
    if (m.kind === "started") {
      p.child.pid = m.pid
      return
    }
    slot.running.delete(m.id)
    clearTimeout(p.deadline)
    const out = (v: unknown): string | Buffer => (p.buffer ? Buffer.from((v as Uint8Array | undefined) ?? new Uint8Array()) : String(v ?? ""))
    const err = m.err ? Object.assign(new Error(m.err.message), m.err) : null
    p.cb(err, out(m.stdout), out(m.stderr))
  })
  // A worker that fails ends what it was running with an error (the caller's "could not run"), and a new one replaces it.
  const replace = (why: string) => {
    fail(slot, why)
    if (slot === fastSlot) fastSlot = makeSafeSlot()
    else if (slots && slots.includes(slot)) slots[slots.indexOf(slot)] = makeSafeSlot() ?? slot
  }
  worker.on("error", (e) => replace(`the starter thread failed: ${e.message}`))
  worker.on("exit", (code) => {
    if (slot.running.size) replace(`the starter thread stopped (${code})`)
  })
  return slot
}

function makeSafeSlot(): Slot | undefined {
  try {
    return makeSlot()
  } catch {
    broken = true
    return undefined
  }
}

function pool(): Slot[] | undefined {
  if (broken) return undefined
  if (!slots) {
    const made: Slot[] = []
    for (let i = 0; i < workerCount(); i++) {
      const s = makeSafeSlot()
      if (!s) return undefined
      made.push(s)
    }
    slots = made
  }
  return slots
}

/**
 * execFile, started by a worker thread on Windows. The callback is called once, with what execFile would give it.
 * `platform` is for tests.
 */
export function execFileOffThread(
  file: string,
  args: readonly string[],
  opts: OffThreadOptions,
  cb: OffThreadCallback,
  platform: NodeJS.Platform = process.platform,
): OffThreadChild {
  const buffer = opts.encoding === "buffer"
  const { lane, ...execOpts } = opts
  const all = platform === "win32" ? pool() : undefined
  if (all) startedOffThread++
  if (!all) {
    // Here, as before.
    const c = execFile(file, [...args], execOpts as ExecFileOptions, (err, stdout, stderr) => cb(err as OffThreadError | null, stdout, stderr))
    return { pid: c.pid, kill: (s) => void c.kill(s), killTree: () => void c.kill("SIGKILL"), stdin: c.stdin ? { end: () => c.stdin?.end() } : null }
  }
  // REV-067 F2: the health readings have a worker of their own, so they never wait behind a slow git start.
  const slot = (lane === "fast" ? (fastSlot ??= makeSafeSlot()) : undefined) ?? all.reduce((a, b) => (b.running.size < a.running.size ? b : a))
  const id = next++
  const child: OffThreadChild = {
    pid: undefined,
    kill: (signal) => slot.worker.postMessage({ kind: "kill", id, signal }),
    killTree: () => slot.worker.postMessage({ kind: "kill", id, tree: true }),
    stdin: { end: () => slot.worker.postMessage({ kind: "kill", id, endStdin: true }) },
  }
  const pending: Pending = { cb, child, buffer }
  slot.running.set(id, pending)
  // REV-067 F2: this thread's own deadline, past the call's time limit (or DEFAULT_DEADLINE_MS with none), so a start
  // that never comes back cannot hang its caller: it fails with ETIMEDOUT, and the program and its children are stopped.
  pending.deadline = setTimeout(
    () => {
      if (slot.running.get(id) !== pending) return
      slot.running.delete(id)
      child.killTree()
      const err: OffThreadError = Object.assign(new Error(`${file} did not finish in time`), { code: "ETIMEDOUT", killed: true, signal: null })
      cb(err, buffer ? Buffer.alloc(0) : "", buffer ? Buffer.alloc(0) : "")
    },
    deadlineFor(execOpts.timeout),
  )
  pending.deadline.unref?.()
  // Always the environment as it is here, made once on this thread: a worker's own process.env is a plain copy, so on
  // Windows, where names are case-insensitive, it can hold both Path and PATH, or lose one, and git found by name could
  // go missing (Everworld R9, 2 Jan).
  const env = windowsEnv(execOpts.env ?? process.env)
  slot.worker.postMessage({ kind: "run", id, file, args: [...args], opts: { ...execOpts, env } })
  return child
}

/**
 * The promise form, as `promisify(execFile)` gives: stdout and stderr as text, and on failure an error carrying them
 * (stderr, stdout, code, killed, signal), which callers read to say why.
 */
export function execFileOffThreadAsync(file: string, args: readonly string[], opts: OffThreadOptions = {}): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFileOffThread(file, args, { ...opts, encoding: "utf8" }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout: String(stdout), stderr: String(stderr) }))
      else resolve({ stdout: String(stdout), stderr: String(stderr) })
    })
  })
}

/** Tests and shutdown: stops every worker; the next start makes new ones. */
export function stopOffThreadWorkers(): Promise<void> {
  const s = [...(slots ?? []), ...(fastSlot ? [fastSlot] : [])]
  slots = undefined
  fastSlot = undefined
  broken = false
  return Promise.all(s.map((x) => x.worker.terminate())).then(() => undefined)
}
