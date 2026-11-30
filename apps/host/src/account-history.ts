import { Worker } from "node:worker_threads"
import { workerScript } from "./worker-path.js"
import type { SessionSdk } from "./history.js"

/**
 * Past sessions of every account, not only the main one. Each added account keeps its sessions in its own Claude Code
 * folder (CLAUDE_CONFIG_DIR), and the SDK's session functions read the folder of the process that calls them, so
 * before this a session on an added account came back after a restart with none of its conversation. An added account's sessions are read in a worker started with
 * that account's environment (history-worker.mjs); the Host's own environment is never changed, because a session
 * starting meanwhile would take the wrong folder.
 */
export interface OtherAccount {
  id: string
  env: Record<string, string | undefined>
}

type Op = keyof SessionSdk

interface Waiting {
  resolve: (v: unknown) => void
  reject: (e: Error) => void
  timer: NodeJS.Timeout
}

export interface AccountReaderOptions {
  /** The worker's script; for tests. */
  script?: URL
  /** How long one read may take. */
  timeoutMs?: number
  /** A worker no read has used for this long ends; the next read starts another. */
  idleMs?: number
  log?: (line: string) => void
}

/** One worker per added account, started when its sessions are first read. */
export class AccountReader {
  readonly #workers = new Map<string, { w: Worker; idle?: NodeJS.Timeout; env: string }>()
  readonly #waiting = new Map<number, Waiting & { account: string }>()
  #next = 0
  readonly #o: AccountReaderOptions

  constructor(o: AccountReaderOptions = {}) {
    this.#o = o
  }

  call<K extends Op>(account: OtherAccount, op: K, args: Parameters<SessionSdk[K]>): Promise<Awaited<ReturnType<SessionSdk[K]>>> {
    const w = this.#worker(account)
    const id = ++this.#next
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id)
        reject(new Error("Reading that account's past sessions took too long."))
      }, this.#o.timeoutMs ?? 60_000)
      this.#waiting.set(id, { resolve: resolve as (v: unknown) => void, reject, timer, account: account.id })
      w.postMessage({ id, op, args })
    })
  }

  /** Ends every worker (the Host stopping, or tests). */
  close(): void {
    for (const id of [...this.#workers.keys()]) this.#end(id, "it was closed")
  }

  #worker(account: OtherAccount): Worker {
    const key = JSON.stringify(account.env.CLAUDE_CONFIG_DIR ?? "")
    const had = this.#workers.get(account.id)
    if (had && had.env !== key) this.#end(account.id, "its folder changed")
    const have = this.#workers.get(account.id)
    if (have) {
      this.#rest(account.id)
      return have.w
    }
    const env: Record<string, string> = {}
    for (const [k, v] of Object.entries(account.env)) if (v !== undefined) env[k] = v
    const w = new Worker(this.#o.script ?? workerScript("history-worker.mjs", import.meta.url), {
      env,
      resourceLimits: { maxOldGenerationSizeMb: 256 },
    })
    w.on("message", (m: { id: number; ok: boolean; result?: unknown; error?: string }) => {
      const p = this.#waiting.get(m.id)
      if (!p) return
      clearTimeout(p.timer)
      this.#waiting.delete(m.id)
      if (m.ok) p.resolve(m.result ?? undefined)
      else p.reject(new Error(m.error ?? "That account's past sessions could not be read."))
    })
    w.on("error", (e) => this.#end(account.id, e.message))
    w.on("exit", (code) => this.#end(account.id, `it exited with ${code}`))
    w.unref()
    this.#workers.set(account.id, { w, env: key })
    this.#rest(account.id)
    return w
  }

  #rest(id: string): void {
    const entry = this.#workers.get(id)
    if (!entry) return
    if (entry.idle) clearTimeout(entry.idle)
    entry.idle = setTimeout(() => this.#end(id, "it was not used for a while"), this.#o.idleMs ?? 60_000)
    entry.idle.unref()
  }

  #end(id: string, why: string): void {
    const entry = this.#workers.get(id)
    if (!entry) return
    this.#workers.delete(id)
    if (entry.idle) clearTimeout(entry.idle)
    for (const [n, p] of this.#waiting)
      if (p.account === id) {
        clearTimeout(p.timer)
        this.#waiting.delete(n)
        p.reject(new Error(`That account's past sessions could not be read (${why}).`))
      }
    void entry.w.terminate()
    if (!why.startsWith("it was not used") && why !== "it was closed") this.#o.log?.(`history: the reader for an added account ended (${why})`)
  }
}

/**
 * The SDK's session functions over the main account and every added one: one account's list, a session's messages
 * from whichever account has it, and a rename where the session is. An added account that cannot be
 * read is left out with a line in the log; the main account's answer stands.
 */
export function everyAccount(
  main: SessionSdk,
  others: () => OtherAccount[],
  reader: { call: AccountReader["call"] },
  log: (line: string) => void = () => undefined,
): SessionSdk {
  const safe = (): OtherAccount[] => {
    try {
      return others()
    } catch {
      return []
    }
  }
  const quietly = async <T>(p: Promise<T>, fallback: T): Promise<T> => {
    try {
      return await p
    } catch (e) {
      log(`history: an added account's past sessions could not be read (${(e as Error).message})`)
      return fallback
    }
  }
  return {
    // One account's list at a time, the main one's unless another is named: Earlier sessions shows the account you
    // are looking at, and Resume starts the session on that account, the one whose folder has it.
    listSessions: async (o) => {
      const { account, ...rest } = o ?? {}
      if (account === undefined || account === "main") return main.listSessions(o === undefined ? undefined : rest)
      const a = safe().find((x) => x.id === account)
      return a ? quietly(reader.call(a, "listSessions", [rest]), []) : []
    },
    getSessionMessages: async (id, o) => {
      const mine = await main.getSessionMessages(id, o)
      if (mine.length) return mine
      for (const a of safe()) {
        const theirs = await quietly(reader.call(a, "getSessionMessages", [id, o]), [])
        if (theirs.length) return theirs
      }
      return mine
    },
    renameSession: async (id, title, o) => {
      try {
        await main.renameSession(id, title, o)
        return
      } catch (e) {
        for (const a of safe()) {
          const done = await reader.call(a, "renameSession", [id, title, o]).then(() => true, () => false)
          if (done) return
        }
        throw e
      }
    },
  }
}
