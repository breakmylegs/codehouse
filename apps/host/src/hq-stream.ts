/**
 * N38 (Everworld FI-207, FI-208 and FI-210, 2 Jan 2027): the live event stream of HQ-managed sessions, for Everworld's
 * relay to forward to HQ, so HQ shows them as Codehouse and CNW do.
 *
 * Codehouse holds no HQ credential: this only serves the stream on 127.0.0.1 (/node/v1/stream, its own per-launch
 * token, server-guard.ts), and Everworld's relay carries it to HQ. Only sessions in scope (hq-managed.json) are ever in
 * it. Every text is redacted first (invariant 12), and tool input and output are cut to 2 KB after that.
 *
 * Each line is {sessionId, hqSessionKey?, epoch, seq, ts, type, data}. `epoch` is new at every Host start; `seq` counts
 * up per session within it, so HQ drops repeats by (sessionId, epoch, seq). A reader asks for what came after its last
 * (epoch, seq); one from another epoch, or further back than the buffer holds, gets a snapshot first.
 */
import crypto from "node:crypto"
import { EventEmitter } from "node:events"

export type HqLineType =
  | "snapshot"
  | "assistant_delta"
  | "assistant_done"
  | "thinking"
  | "tool_start"
  | "tool_result"
  | "subagent_start"
  | "subagent_end"
  | "user_message"
  | "queued_message"
  | "state"
  | "title"
  | "approval_pending"
  | "approval_resolved"

export interface HqLine {
  sessionId: string
  hqSessionKey?: string
  epoch: string
  seq: number
  ts: string
  type: HqLineType
  data: Record<string, unknown>
}

/** What the stream needs of a session's info. */
export interface HqSessionInfo {
  id: string
  title?: string
  project?: string
  cwd: string
  state: string
  unattended?: boolean
  sdkSessionId?: string
  paused?: { reason?: string; soft?: boolean; until?: string; percent?: number }
  pendingApprovals?: number
  background?: string[]
}

/** The session events the stream listens to: the session manager's, and the broker's for approvals. */
export interface HqSources {
  on(event: "session", f: (info: HqSessionInfo) => void): unknown
  on(event: "message", f: (e: { sessionId: string; message: unknown }) => void): unknown
  on(event: "prompted", f: (e: { sessionId: string; text: string }) => void): unknown
  sessions(): HqSessionInfo[]
}

export interface HqApprovals {
  on(event: "created", f: (view: { request: { id: string; sessionId: string; toolName: string } }) => void): unknown
  on(event: "resolved", f: (e: { id: string; sessionId: string; resolution: { kind?: string; decision?: string } }) => void): unknown
}

export interface HqStreamDeps {
  sources: HqSources
  approvals?: HqApprovals
  /** The session's HQ class, or undefined: not in scope, never streamed. */
  scope: (s: HqSessionInfo) => string | undefined
  redact: (text: string) => string
  now?: () => number
  /** Lines kept per session for catch-up. */
  keep?: number
}

/** The most of a tool's input or output sent, after redaction. */
export const HQ_TOOL_BYTES = 2048
/** Lines kept per session for a reader catching up. */
export const HQ_KEEP = 2000
/** Lines of a session's recent history carried in a snapshot. */
export const HQ_SNAPSHOT_RECENT = 200

/** Cut to at most `max` bytes of UTF-8, marked when cut. */
export function cut(text: string, max = HQ_TOOL_BYTES): string {
  const b = Buffer.from(text, "utf8")
  if (b.length <= max) return text
  // Never mid-character: back off to a character start.
  let end = max - 20
  while (end > 0 && ((b[end] ?? 0) & 0xc0) === 0x80) end--
  return `${b.subarray(0, end).toString("utf8")} [cut at 2 KB]`
}

const rec = (v: unknown): Record<string, unknown> | undefined =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined

function textOf(content: unknown): string {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return ""
  return content
    .map((b) => {
      const o = rec(b)
      return o?.type === "text" && typeof o.text === "string" ? o.text : ""
    })
    .filter(Boolean)
    .join("\n")
}

/** The stream, with its buffer and readers. */
export class HqStream extends EventEmitter {
  readonly epoch = crypto.randomBytes(8).toString("hex")
  readonly #d: HqStreamDeps
  readonly #seq = new Map<string, number>()
  readonly #buf = new Map<string, HqLine[]>()
  readonly #info = new Map<string, HqSessionInfo>()
  /** A block of thinking is told once when it starts, and once when the text after it starts. */
  readonly #thinking = new Set<string>()

  constructor(d: HqStreamDeps) {
    super()
    this.#d = d
    this.setMaxListeners(50)
    d.sources.on("session", (info) => this.#onInfo(info))
    d.sources.on("message", ({ sessionId, message }) => this.#onMessage(sessionId, message))
    d.sources.on("prompted", ({ sessionId, text }) => {
      const info = this.#info.get(sessionId)
      if (!info) return
      const busy = info.state === "running" || info.state === "waiting"
      this.#push(sessionId, busy ? "queued_message" : "user_message", { text: this.#d.redact(text) })
    })
    d.approvals?.on("created", (v) => {
      const r = v.request
      if (this.#info.has(r.sessionId)) this.#push(r.sessionId, "approval_pending", { id: r.id, tool: r.toolName })
    })
    d.approvals?.on("resolved", (e) => {
      if (this.#info.has(e.sessionId)) this.#push(e.sessionId, "approval_resolved", { id: e.id })
    })
    for (const s of d.sources.sessions()) this.#onInfo(s, true)
  }

  /** The sessions in the stream now: id, title, class and state. */
  sessions(): Array<{ id: string; title: string; class: string; state: string }> {
    return [...this.#info.values()].map((s) => ({ id: s.id, title: this.#title(s), class: this.#d.scope(s) ?? "", state: s.state }))
  }

  /**
   * What a reader gets on (re)connecting after (epoch, seq) per session: the lines it missed, or a snapshot where it
   * cannot catch up (another epoch, nothing given, or further back than the buffer).
   */
  catchUp(after: { epoch?: string; seq?: Record<string, number> } = {}): HqLine[] {
    const out: HqLine[] = []
    for (const id of this.#info.keys()) {
      const buf = this.#buf.get(id) ?? []
      const last = after.epoch === this.epoch ? after.seq?.[id] : undefined
      const first = buf[0]?.seq ?? 1
      if (last !== undefined && last >= first - 1) out.push(...buf.filter((l) => l.seq > last))
      else out.push(this.#snapshot(id))
    }
    return out
  }

  #title(s: HqSessionInfo): string {
    return this.#d.redact(s.title ?? s.project ?? "")
  }

  #snapshot(id: string): HqLine {
    const s = this.#info.get(id)!
    const buf = this.#buf.get(id) ?? []
    return {
      sessionId: id,
      ...(s.sdkSessionId ? { hqSessionKey: s.sdkSessionId } : {}),
      epoch: this.epoch,
      // The snapshot stands at the last line so far; the next line follows it.
      seq: this.#seq.get(id) ?? 0,
      ts: new Date((this.#d.now ?? Date.now)()).toISOString(),
      type: "snapshot",
      data: { info: this.#stateData(s), title: this.#title(s), class: this.#d.scope(s), recent: buf.slice(-HQ_SNAPSHOT_RECENT) },
    }
  }

  #stateData(s: HqSessionInfo): Record<string, unknown> {
    return {
      state: s.paused ? (s.paused.reason === undefined || s.paused.reason === "spend" ? "limit" : "paused") : s.state,
      ...(s.paused ? { paused: { ...(s.paused.reason ? { reason: s.paused.reason } : {}), ...(s.paused.soft ? { soft: true } : {}), ...(s.paused.until ? { until: s.paused.until } : {}) } } : {}),
      ...(s.pendingApprovals ? { pendingApprovals: s.pendingApprovals } : {}),
      ...(s.background?.length ? { background: s.background.length } : {}),
    }
  }

  #onInfo(info: HqSessionInfo, quiet = false): void {
    const inScope = this.#d.scope(info) !== undefined && info.state !== "ended"
    const before = this.#info.get(info.id)
    if (!inScope) {
      if (before) {
        this.#push(info.id, "state", { state: "ended" })
        this.#info.delete(info.id)
        this.#thinking.delete(info.id)
      }
      return
    }
    this.#info.set(info.id, info)
    if (quiet) return
    const now = this.#stateData(info)
    if (!before || JSON.stringify(this.#stateData(before)) !== JSON.stringify(now)) this.#push(info.id, "state", now)
    if (before && this.#title(before) !== this.#title(info)) this.#push(info.id, "title", { title: this.#title(info) })
  }

  #onMessage(id: string, message: unknown): void {
    if (!this.#info.has(id)) return
    const m = rec(message)
    if (!m) return
    const r = this.#d.redact
    if (m.type === "stream_event") {
      const ev = rec(m.event)
      if (m.parent_tool_use_id) return // a subagent's own stream is not shown live, as on the desktop
      if (ev?.type === "content_block_start" && rec(ev.content_block)?.type === "thinking") {
        this.#thinking.add(id)
        this.#push(id, "thinking", { on: true })
        return
      }
      const delta = rec(ev?.delta)
      if (ev?.type === "content_block_delta" && delta?.type === "text_delta" && typeof delta.text === "string") {
        if (this.#thinking.delete(id)) this.#push(id, "thinking", { on: false })
        this.#push(id, "assistant_delta", { text: r(delta.text) })
      }
      return
    }
    if (m.type === "assistant") {
      const inner = rec(m.message)
      const blocks = Array.isArray(inner?.content) ? inner.content : []
      if (this.#thinking.delete(id)) this.#push(id, "thinking", { on: false })
      const sub = typeof m.parent_tool_use_id === "string" ? { parent: m.parent_tool_use_id } : {}
      const text = textOf(blocks)
      if (text && !m.parent_tool_use_id) this.#push(id, "assistant_done", { text: r(text) })
      for (const b of blocks) {
        const o = rec(b)
        if (o?.type !== "tool_use" || typeof o.id !== "string") continue
        this.#push(id, "tool_start", { id: o.id, name: String(o.name ?? ""), input: cut(r(JSON.stringify(o.input ?? {}))), ...sub })
      }
      return
    }
    if (m.type === "user") {
      const inner = rec(m.message)
      const content = inner?.content
      if (!Array.isArray(content)) return // the person's own words come as `prompted`
      for (const b of content) {
        const o = rec(b)
        if (o?.type !== "tool_result" || typeof o.tool_use_id !== "string") continue
        const out = typeof o.content === "string" ? o.content : textOf(o.content)
        this.#push(id, "tool_result", { id: o.tool_use_id, isError: o.is_error === true, output: cut(r(out)) })
      }
      return
    }
    if (m.type === "system") {
      const sub = m.subtype
      if (sub === "task_started" && typeof m.task_id === "string")
        this.#push(id, "subagent_start", { id: m.task_id, description: r(String(m.description ?? "")) })
      else if (sub === "task_notification" && typeof m.task_id === "string")
        this.#push(id, "subagent_end", { id: m.task_id, status: String(m.status ?? "completed") })
    }
  }

  #push(id: string, type: HqLineType, data: Record<string, unknown>): void {
    const seq = (this.#seq.get(id) ?? 0) + 1
    this.#seq.set(id, seq)
    const info = this.#info.get(id)
    const line: HqLine = {
      sessionId: id,
      ...(info?.sdkSessionId ? { hqSessionKey: info.sdkSessionId } : {}),
      epoch: this.epoch,
      seq,
      ts: new Date((this.#d.now ?? Date.now)()).toISOString(),
      type,
      data,
    }
    const buf = this.#buf.get(id) ?? []
    buf.push(line)
    const keep = this.#d.keep ?? HQ_KEEP
    if (buf.length > keep) buf.splice(0, buf.length - keep)
    this.#buf.set(id, buf)
    this.emit("line", line)
  }
}

/** Parses `after` as the relay sends it: `<epoch>:<sessionId>=<seq>,...`, or just `<epoch>` for a snapshot of all. */
export function parseAfter(v: unknown): { epoch?: string; seq?: Record<string, number> } {
  if (typeof v !== "string" || !v) return {}
  const [epoch, rest] = v.split(":", 2)
  const seq: Record<string, number> = {}
  for (const part of (rest ?? "").split(",")) {
    const [k, n] = part.split("=")
    if (k && n && /^\d+$/.test(n)) seq[k] = Number(n)
  }
  return { ...(epoch ? { epoch } : {}), seq }
}
