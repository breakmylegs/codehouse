import type { SessionMeta, SessionMetaStore } from "./session-meta.js"
import { messageTimes, transcriptFile } from "./transcript-times.js"
import { transcriptPage } from "./transcript-pages.js"

/** The SDK's session functions Codehouse uses (docs/sdk-notes.md, Sessions). Passed in, so tests can stand them in. */
export interface SessionSdk {
  /** account: an added account's sessions rather than the main one's (account-history.ts); the SDK never sees it. */
  listSessions: (o?: { dir?: string; limit?: number; account?: string }) => Promise<
    Array<{
      sessionId: string
      summary: string
      lastModified: number
      customTitle?: string
      firstPrompt?: string
      cwd?: string
      gitBranch?: string
      createdAt?: number
    }>
  >
  getSessionMessages: (
    id: string,
    o?: { dir?: string; limit?: number; offset?: number },
  ) => Promise<Array<{ type: string; message: unknown; parent_tool_use_id: string | null; uuid?: string; timestamp?: string }>>
  renameSession: (id: string, title: string, o?: { dir?: string }) => Promise<void>
}

/** A page of an export's read, and the most an export reads. */
export const EXPORT_PAGE = 2000
const EXPORT_CEILING = 200_000

export interface PastSession {
  sessionId: string
  title: string
  cwd?: string
  lastModified: number
  createdAt?: number
  gitBranch?: string
  meta: SessionMeta
}

export interface SearchHit {
  sessionId: string
  title: string
  cwd?: string
  lastModified: number
  snippets: string[]
}

/** How many past sessions a search reads, how many it returns, and how long it may take. */
export const SEARCH_SESSIONS = 100
export const SEARCH_HITS = 30
export const SEARCH_MS = 20_000
const SNIPPET = 160

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/** The words of a message: what you typed and what Claude wrote, not tool calls or their output. */
export function messageText(m: { type: string; message: unknown }): string {
  const content = obj(m.message).content
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return ""
  return content
    .map((c) => obj(c))
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text as string)
    .join("\n")
}

/** A message you wrote: from the user, with no tool result in it. */
function isYours(m: { type: string; message: unknown }): boolean {
  if (m.type !== "user") return false
  const content = obj(m.message).content
  return typeof content === "string" || (Array.isArray(content) && !content.some((c) => obj(c).type === "tool_result"))
}

const CUT = "\n[Cut short for Neighbourhood Watch. All of it is in the session at the computer.]"
/** A string, or each string in an object or array, cut to n characters; a picture left out. */
function cut(v: unknown, n: number): unknown {
  if (typeof v === "string") return v.length > n ? v.slice(0, n) + CUT : v
  if (Array.isArray(v)) return v.map((x) => cut(x, n))
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>
    if (o.type === "image") return { type: "text", text: "[A picture, left out for Neighbourhood Watch.]" }
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, cut(x, n)]))
  }
  return v
}
/** A message with each tool's input and output cut to n characters; text and thinking as they were. */
export function trimTools<M extends { message: unknown }>(m: M, n: number): M {
  const msg = obj(m.message)
  if (!Array.isArray(msg.content)) return m
  const content = msg.content.map((c) => {
    const b = obj(c)
    if (b.type === "tool_result") return { ...b, content: cut(b.content, n) }
    if (b.type === "tool_use") return { ...b, input: cut(b.input, n) }
    return c
  })
  return { ...m, message: { ...msg, content } }
}

function snippet(text: string, at: number, length: number): string {
  const start = Math.max(0, at - SNIPPET / 2)
  const end = Math.min(text.length, at + length + SNIPPET / 2)
  return `${start > 0 ? "..." : ""}${text.slice(start, end).replace(/\s+/g, " ").trim()}${end < text.length ? "..." : ""}`
}

/** Past sessions, your titles, pins and archives, and a search inside what was said in them. */
export class SessionHistory {
  readonly #sdk: SessionSdk
  readonly #meta: SessionMetaStore
  readonly #now: () => number
  readonly #times: (sessionId: string, dir?: string) => Promise<Map<string, string>>

  constructor(
    sdk: SessionSdk,
    meta: SessionMetaStore,
    now: () => number = Date.now,
    times: (sessionId: string, dir?: string) => Promise<Map<string, string>> = (id, dir) => messageTimes(transcriptFile(id, dir)),
  ) {
    this.#sdk = sdk
    this.#meta = meta
    this.#now = now
    this.#times = times
  }

  /** Owner, 22 Dec: each message read back carries when it was written (transcript-times.ts), when that is known. */
  async #timed<M extends { uuid?: string }>(sessionId: string, dir: string | undefined, messages: M[]): Promise<Array<M & { timestamp?: string }>> {
    const times = await this.#times(sessionId, dir).catch(() => new Map<string, string>())
    if (!times.size) return messages
    return messages.map((m) => {
      const at = m.uuid ? times.get(m.uuid) : undefined
      return at ? { ...m, timestamp: at } : m
    })
  }

  /** The past sessions of one account: the main one when absent. */
  async list(dir?: string, account?: string): Promise<PastSession[]> {
    const all = await this.#sdk.listSessions({ ...(dir ? { dir } : {}), limit: SEARCH_SESSIONS, ...(account ? { account } : {}) })
    return all.map((s) => {
      const meta = this.#meta.get(s.sessionId)
      return {
        sessionId: s.sessionId,
        title: meta.title ?? s.customTitle ?? s.summary ?? s.firstPrompt ?? "Untitled",
        ...(s.cwd ? { cwd: s.cwd } : {}),
        lastModified: s.lastModified,
        ...(s.createdAt ? { createdAt: s.createdAt } : {}),
        ...(s.gitBranch ? { gitBranch: s.gitBranch } : {}),
        meta,
      }
    })
  }

  /**
   * Owner, 27 Dec (Codehouse ran out of memory after 2.0.980): one conversation is read at a time. Reading one of 354
   * MB takes about 330 MB while it lasts, and a page that connects asks for every session's at once.
   */
  #reading: Promise<unknown> = Promise.resolve()
  #oneAtATime<T>(work: () => Promise<T>): Promise<T> {
    const run = this.#reading.then(work, work)
    this.#reading = run.catch(() => undefined)
    return run
  }

  /**
   * Owner, 27 Dec (CNW took 1 to 2 minutes to show a long conversation): with recent, only the latest messages,
   * starting at one of yours so no tool result comes without its call; with trim, each tool's input and output cut to
   * that many characters. What you and Claude wrote is never cut.
   */
  messages(sessionId: string, dir?: string, o: { recent?: number; trim?: number } = {}) {
    return this.#oneAtATime(() => this.#messages(sessionId, dir, o))
  }

  async #messages(sessionId: string, dir: string | undefined, o: { recent?: number; trim?: number }) {
    let all = await this.#sdk.getSessionMessages(sessionId, { ...(dir ? { dir } : {}), limit: 5000 })
    if (o.recent && all.length > o.recent) {
      let from = all.length - o.recent
      const yours = all.findIndex((m, i) => i >= from && isYours(m))
      if (yours >= 0) from = yours
      all = all.slice(from)
    }
    if (o.trim) all = all.map((m) => trimTools(m, o.trim!))
    return this.#timed(sessionId, dir, all)
  }

  /**
   * N33 (Everworld R-401, owner FI-108): a page of the conversation from its end, read from Claude Code's transcript
   * backwards (transcript-pages.ts), so opening a long session reads a page, not the whole file. The cursor reads the page
   * before. A conversation whose transcript is not found here (another account's) is read the way it was, its newest
   * `limit` messages, with no cursor.
   */
  async page(
    sessionId: string,
    dir: string | undefined,
    o: { limit: number; cursor?: string; trim?: number },
    file: (sessionId: string, dir?: string) => string | undefined = transcriptFile,
  ): Promise<{ messages: unknown[]; cursor?: string }> {
    const f = file(sessionId, dir)
    if (!f) return { messages: await this.messages(sessionId, dir, { recent: o.limit, ...(o.trim ? { trim: o.trim } : {}) }) }
    const p = transcriptPage(f, sessionId, { limit: o.limit, ...(o.cursor ? { cursor: o.cursor } : {}) })
    const messages = o.trim ? p.messages.map((m) => trimTools(m, o.trim!)) : p.messages
    return { messages, ...(p.cursor ? { cursor: p.cursor } : {}) }
  }

  /**
   * The whole conversation, from its start, read a page at a time (W1-13: an export must not lose the beginning of a
   * long session). The SDK's offset skips from the start. Stops at a short page, or at a ceiling no real session
   * reaches.
   */
  allMessages(sessionId: string, dir?: string) {
    return this.#oneAtATime(() => this.#allMessages(sessionId, dir))
  }

  async #allMessages(sessionId: string, dir?: string) {
    const out: Awaited<ReturnType<SessionSdk["getSessionMessages"]>> = []
    for (let offset = 0; offset < EXPORT_CEILING; offset += EXPORT_PAGE) {
      const page = await this.#sdk.getSessionMessages(sessionId, {
        ...(dir ? { dir } : {}),
        limit: EXPORT_PAGE,
        offset,
      })
      out.push(...page)
      if (page.length < EXPORT_PAGE) break
    }
    return this.#timed(sessionId, dir, out)
  }

  /**
   * Sessions whose words contain the query, newest first, with a few lines around each match. Titles count too.
   * It stops after SEARCH_HITS sessions or SEARCH_MS, and says so.
   */
  async search(query: string, account?: string): Promise<{ hits: SearchHit[]; complete: boolean }> {
    const q = query.trim().toLowerCase()
    if (q.length < 2) return { hits: [], complete: true }
    const started = this.#now()
    const hits: SearchHit[] = []
    const sessions = (await this.list(undefined, account)).filter((s) => !s.meta.archived)
    for (const s of sessions) {
      if (hits.length >= SEARCH_HITS || this.#now() - started > SEARCH_MS)
        return { hits, complete: false }
      const snippets: string[] = []
      if (s.title.toLowerCase().includes(q)) snippets.push(s.title)
      let messages: Awaited<ReturnType<SessionSdk["getSessionMessages"]>> = []
      try {
        messages = await this.messages(s.sessionId, s.cwd)
      } catch {
        // a transcript that cannot be read is skipped, not fatal
      }
      for (const m of messages) {
        if (snippets.length >= 3) break
        if (m.parent_tool_use_id) continue
        const text = messageText(m)
        const at = text.toLowerCase().indexOf(q)
        if (at >= 0) snippets.push(snippet(text, at, q.length))
      }
      if (snippets.length)
        hits.push({
          sessionId: s.sessionId,
          title: s.title,
          ...(s.cwd ? { cwd: s.cwd } : {}),
          lastModified: s.lastModified,
          snippets,
        })
    }
    return { hits, complete: true }
  }

  /**
   * Sets a title, pin or archive. A new title is also written into the session's own transcript through the SDK,
   * so Claude Code shows it when you resume there; if that fails, Codehouse still keeps its own copy.
   */
  async setMeta(
    sessionId: string,
    change: { title?: string | null; pinned?: boolean; archived?: boolean; group?: string | null },
    dir?: string,
    log: (line: string) => void = () => undefined,
  ): Promise<SessionMeta> {
    const meta = await this.#meta.set(sessionId, change)
    if (meta.title && change.title)
      await this.#sdk
        .renameSession(sessionId, meta.title, dir ? { dir } : undefined)
        .catch((e: Error) => log(`could not write the title into the transcript: ${e.message}`))
    return meta
  }

  meta(sessionId: string | undefined): SessionMeta {
    return this.#meta.get(sessionId)
  }
}
