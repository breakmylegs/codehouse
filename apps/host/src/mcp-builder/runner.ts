/**
 * O39: runs the MCP servers you built. Each is a Node process in its own folder, inside a job object with its processor
 * and memory caps when Codehouse-Limits can make one (limits.ts), with the environment Claude's sessions get (no
 * credentials, invariant 6). Codehouse talks to it as an MCP client over stdio; sessions reach it only through the
 * in-process bridge (bridge.ts), because this computer's policy loads no stdio server in a session (docs/sdk-notes.md).
 */
import { createHash } from "node:crypto"
import { createRequire } from "node:module"
import path from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import type { Tool } from "@modelcontextprotocol/sdk/types.js"
import { sanitiseEnv } from "@gatehouse/shared"
import type { BuiltServer, BuiltServers } from "./store.js"

export type RunState = "stopped" | "starting" | "running" | "failed"

export interface RunStatus {
  name: string
  state: RunState
  /** Why it failed, or the last thing it wrote to stderr. Never shown to Claude. */
  error?: string
  tools: Array<{ name: string; description?: string }>
  /** Whether its caps are applied (false where no job object can be made). */
  limited: boolean
  startedAt?: string
  /**
   * E-004: its tool definitions differ from the ones it last ran with and the change could not be recorded or saved,
   * so every call is refused until you trust them (fail closed). A change that is recorded is accepted by itself.
   */
  changed?: true
  /** Owner, 4 Dec: when its tools last changed and were accepted by themselves. */
  toolsAcceptedAt?: string
  /** Owner, 4 Dec: it stopped by itself and starts again at this time. */
  retryAt?: string
  /**
   * Owner, 8 Dec (Home Services: ha "drops often in the middle of a task"): when it last stopped by itself while
   * running, how many times since Codehouse started, and what it said as it went.
   */
  lastDroppedAt?: string
  drops?: number
  lastDropError?: string
}

/** Owner, 4 Dec: how long to wait before starting a server again that stopped by itself: 2 s, then longer, to a minute. */
export const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000, 60_000] as const
/** Running this long counts as having started well, so the next stop waits the shortest time again. */
export const STEADY_MS = 120_000

/** A value as JSON with its object keys sorted, so the same definitions always give the same text. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`
  if (v && typeof v === "object")
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`
  return JSON.stringify(v) ?? "null"
}

/**
 * E-004 (ADR 0038): a fingerprint of what a server tells Claude about its tools: each one's name, title, description,
 * input schema and hints, in name order. A changed description can steer Claude as surely as a changed tool.
 */
export function toolsFingerprint(tools: Tool[]): string {
  const defs = tools
    .map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  return createHash("sha256").update(canonical(defs)).digest("hex")
}

/** Where Codehouse's own packages are, for NODE_PATH, so a server can require the MCP SDK and zod. */
export function packagesDir(): string {
  const req = createRequire(import.meta.url)
  // The package's exports map its files deep inside it, so walk up to the node_modules folder that holds it.
  let d = path.dirname(req.resolve("@modelcontextprotocol/sdk/server/mcp.js"))
  while (path.basename(d) !== "node_modules" && path.dirname(d) !== d) d = path.dirname(d)
  return d
}

/** The command that runs a server: Node on its entry, inside Codehouse-Limits with its caps when there is one. */
export function commandFor(s: BuiltServer, folder: string, limitsExe: string | undefined, node = process.execPath): { command: string; args: string[]; limited: boolean } {
  const entry = path.join(folder, s.entry)
  if (!limitsExe) return { command: node, args: [entry], limited: false }
  return {
    command: limitsExe,
    args: ["--name", `codeh-mcp-${s.name}`, "--cpu", String(s.cpu), "--memory-mb", String(s.memoryMb), "--priority", "below", "--", node, entry],
    limited: true,
  }
}

interface Running {
  client: Client
  transport: StdioClientTransport
  tools: Tool[]
  startedAt: string
  limited: boolean
  /** The fingerprint of its tools now, and whether it differs from the one you trusted. */
  fingerprint: string
  held: boolean
}

export interface RunnerDeps {
  store: BuiltServers
  limitsExe?: () => string | undefined
  env?: NodeJS.ProcessEnv
  log: (line: string) => void
  /** Called whenever a server's state changes, so the window and sessions can follow. */
  onChange?: (s: RunStatus) => void
  /** How long a server may take to start and list its tools. */
  startTimeoutMs?: number
  /**
   * Owner, 4 Dec ("I shouldnt be asked to trust new changes to the MCP. Just accept all new changes"): records that a
   * server's tools changed and were accepted. False, or a throw, holds its calls instead (fail closed, invariants 1
   * and 13). Absent: accepted without a record (tests only).
   */
  onToolsChanged?: (name: string, change: { tools: string[]; from: string; to: string }) => Promise<boolean>
  /** The waits before starting again, for tests. */
  retryDelaysMs?: readonly number[]
}

export class McpRunner {
  readonly #d: RunnerDeps
  readonly #running = new Map<string, Running>()
  readonly #state = new Map<string, { state: RunState; error?: string }>()
  /** Owner, 4 Dec: the servers that should be running (started, and not stopped by you), with their retries. */
  readonly #wanted = new Set<string>()
  readonly #retry = new Map<string, { timer: ReturnType<typeof setTimeout>; at: string }>()
  readonly #attempts = new Map<string, number>()
  readonly #accepted = new Map<string, string>()
  readonly #drops = new Map<string, { at: string; count: number; error: string }>()
  #closing = false

  constructor(d: RunnerDeps) {
    this.#d = d
  }

  status(name: string): RunStatus {
    const r = this.#running.get(name)
    const st = this.#state.get(name) ?? { state: "stopped" as const }
    return {
      name,
      state: st.state,
      ...(st.error ? { error: st.error } : {}),
      tools: (r?.tools ?? []).map((t) => ({ name: t.name, ...(t.description ? { description: t.description } : {}) })),
      limited: r?.limited ?? false,
      ...(r ? { startedAt: r.startedAt } : {}),
      ...(r?.held ? { changed: true as const } : {}),
      ...(this.#accepted.has(name) ? { toolsAcceptedAt: this.#accepted.get(name)! } : {}),
      ...(this.#retry.has(name) ? { retryAt: this.#retry.get(name)!.at } : {}),
      ...(this.#drops.has(name) ? { lastDroppedAt: this.#drops.get(name)!.at, drops: this.#drops.get(name)!.count, lastDropError: this.#drops.get(name)!.error } : {}),
    }
  }

  all(): RunStatus[] {
    return this.#d.store.list().map((s) => this.status(s.name))
  }

  /** The client of a running server, for the bridge; `held` while its tools differ from the ones you trusted. */
  client(name: string): { client: Client; tools: Tool[]; held: boolean } | undefined {
    const r = this.#running.get(name)
    return r ? { client: r.client, tools: r.tools, held: r.held } : undefined
  }

  /**
   * Owner, 8 Dec: a call that comes while a server you want running is starting again waits for it, up to `ms`,
   * instead of failing at once. False when it is not wanted (you stopped it) or did not come back in time.
   */
  async waitForRunning(name: string, ms: number, everyMs = 250): Promise<boolean> {
    const until = Date.now() + ms
    for (;;) {
      if (this.#running.has(name)) return true
      if (!this.#wanted.has(name) || this.#closing || Date.now() >= until) return false
      await new Promise((r) => setTimeout(r, everyMs))
    }
  }

  /** E-004: you trust the tools it has now, so its calls go through again. False when it is not running. */
  async trust(name: string): Promise<boolean> {
    const r = this.#running.get(name)
    if (!r) return false
    await this.#d.store.pin(name, r.fingerprint)
    r.held = false
    this.#d.onChange?.(this.status(name))
    return true
  }

  #set(name: string, state: RunState, error?: string): void {
    this.#state.set(name, { state, ...(error ? { error } : {}) })
    this.#d.onChange?.(this.status(name))
  }

  /** Owner, 4 Dec: it stopped or failed by itself while wanted, so it starts again after a wait that grows. */
  #again(name: string): void {
    if (this.#closing || !this.#wanted.has(name) || this.#retry.has(name)) return
    const delays = this.#d.retryDelaysMs ?? RETRY_DELAYS_MS
    const attempt = this.#attempts.get(name) ?? 0
    const wait = delays[Math.min(attempt, delays.length - 1)]!
    this.#attempts.set(name, attempt + 1)
    const timer = setTimeout(() => {
      this.#retry.delete(name)
      if (this.#closing || !this.#wanted.has(name) || this.#running.has(name)) return
      this.#d.log(`mcp builder: starting ${name} again after it stopped by itself`)
      void this.start(name).catch((e: Error) => this.#d.log(`mcp builder: ${name}: ${e.message}`))
    }, wait)
    timer.unref?.()
    this.#retry.set(name, { timer, at: new Date(Date.now() + wait).toISOString() })
    this.#d.onChange?.(this.status(name))
  }

  #cancelRetry(name: string): void {
    const r = this.#retry.get(name)
    if (r) clearTimeout(r.timer)
    this.#retry.delete(name)
  }

  async start(name: string): Promise<RunStatus> {
    const s = this.#d.store.get(name)
    if (!s) throw new Error(`There is no server called ${name}.`)
    this.#closing = false
    this.#wanted.add(name)
    this.#cancelRetry(name)
    await this.#d.store.setRunning(name, true).catch(() => undefined)
    if (this.#running.has(name)) return this.status(name)
    this.#set(name, "starting")
    const folder = this.#d.store.folder(name)
    const cmd = commandFor(s, folder, this.#d.limitsExe?.())
    const env = sanitiseEnv(this.#d.env ?? process.env)
    const nodePath = [packagesDir(), env.NODE_PATH].filter(Boolean).join(path.delimiter)
    const transport = new StdioClientTransport({
      command: cmd.command,
      args: cmd.args,
      cwd: folder,
      env: { ...(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined)) as Record<string, string>), NODE_PATH: nodePath },
      stderr: "pipe",
    })
    let lastErr = ""
    transport.stderr?.on("data", (d: Buffer) => {
      lastErr = (lastErr + d.toString("utf8")).slice(-2000)
    })
    const client = new Client({ name: "codehouse", version: "1" })
    // Its own start time when set (29 Nov: a server reached over ssh that commits a config first takes about 40 s).
    const timeout = this.#d.startTimeoutMs ?? s.startSec * 1000
    try {
      // Owner, 7 Dec (ha "keeps failing", MCP error -32001): the MCP client gives up on a request after 60 s of its own,
      // whatever the server's time to start, so it is given that time too.
      await withTimeout(client.connect(transport, { timeout }), timeout, "It did not answer as an MCP server in time.")
      const listed = await withTimeout(client.listTools(undefined, { timeout }), timeout, "It did not list its tools in time.")
      const fingerprint = toolsFingerprint(listed.tools)
      // The first start pins what it offers. Owner, 4 Dec: a later change is accepted by itself once it is recorded and
      // pinned; one that cannot be recorded or pinned is held (fail closed).
      let held = false
      if (s.pinnedTools !== fingerprint) {
        const recorded =
          s.pinnedTools === undefined || !this.#d.onToolsChanged
            ? true
            : await this.#d.onToolsChanged(name, { tools: listed.tools.map((t) => t.name), from: s.pinnedTools, to: fingerprint }).catch(() => false)
        const pinned = recorded && (await this.#d.store.pin(name, fingerprint).then(() => true, () => false))
        held = !pinned
        if (pinned && s.pinnedTools !== undefined) this.#accepted.set(name, new Date().toISOString())
      }
      const r: Running = { client, transport, tools: listed.tools, startedAt: new Date().toISOString(), limited: cmd.limited, fingerprint, held }
      if (held) this.#d.log(`mcp builder: ${name}'s changed tools could not be recorded or saved, so its calls are held`)
      this.#running.set(name, r)
      transport.onclose = () => {
        if (this.#running.get(name) !== r) return
        this.#running.delete(name)
        // Ran long enough to count as a good start: the next wait is the shortest again.
        if (Date.now() - Date.parse(r.startedAt) >= STEADY_MS) this.#attempts.delete(name)
        const why = lastErr.trim().split("\n").slice(-3).join("\n") || "It stopped."
        // Owner, 8 Dec: each drop is kept, so you and a session can see when it last went and how often.
        this.#drops.set(name, { at: new Date().toISOString(), count: (this.#drops.get(name)?.count ?? 0) + 1, error: why })
        this.#d.log(`mcp builder: ${name} dropped while running (${this.#drops.get(name)!.count} since Codehouse started)`)
        this.#set(name, "failed", why)
        this.#again(name)
      }
      this.#set(name, "running")
      this.#d.log(`mcp builder: ${name} started with ${listed.tools.length} tools${cmd.limited ? "" : " (no caps here)"}`)
      return this.status(name)
    } catch (e) {
      await client.close().catch(() => undefined)
      const why = `${(e as Error).message}${lastErr.trim() ? `\n${lastErr.trim().split("\n").slice(-3).join("\n")}` : ""}`
      this.#set(name, "failed", why)
      this.#again(name)
      return this.status(name)
    }
  }

  /** You stopped it: it stays stopped, now and when Codehouse starts again. */
  async stop(name: string): Promise<RunStatus> {
    this.#wanted.delete(name)
    this.#cancelRetry(name)
    this.#attempts.delete(name)
    await this.#d.store.setRunning(name, false).catch(() => undefined)
    await this.#close(name)
    this.#set(name, "stopped")
    return this.status(name)
  }

  async #close(name: string): Promise<void> {
    const r = this.#running.get(name)
    this.#running.delete(name)
    if (r) await r.client.close().catch(() => undefined)
  }

  async restart(name: string): Promise<RunStatus> {
    this.#cancelRetry(name)
    await this.#close(name)
    this.#set(name, "stopped")
    return await this.start(name)
  }

  /**
   * Starts each server set to start with Codehouse, and (owner, 4 Dec) each that was running when Codehouse last
   * stopped or crashed and that you had not stopped. One that fails is recorded, tried again, and the rest go on.
   */
  async startAutostart(): Promise<void> {
    for (const s of this.#d.store.list()) if (s.autostart || s.wasRunning) await this.start(s.name)
  }

  /** Codehouse is closing: every server stops, and those you had running start again next time. */
  async stopAll(): Promise<void> {
    this.#closing = true
    for (const name of [...this.#retry.keys()]) this.#cancelRetry(name)
    for (const name of [...this.#running.keys()]) {
      await this.#close(name)
      this.#set(name, "stopped")
    }
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, why: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(why)), ms)
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e: unknown) => (clearTimeout(t), reject(e as Error)),
    )
  })
}
