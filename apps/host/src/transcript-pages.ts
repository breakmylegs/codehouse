/**
 * N33 (Everworld R-401, owner FI-108, 30 Dec): "Accessing CNW always takes a while for sessions to load ... Perhaps it
 * just needs the last 100 lines of output and if the user scrolls up then it loads more and more in batches". Opening a
 * session read and parsed Claude Code's whole transcript (the SDK's getSessionMessages), one session at a time, for every
 * session the window showed. This reads a page from the end instead: the file backwards, a chunk at a time, following
 * each entry's parent from the newest message (so a rewound or edited branch is not shown), and stops once it has a page.
 * The cursor it gives back reads the page before, from where this one stopped.
 */
import fs from "node:fs"

export interface PageMessage {
  type: "user" | "assistant"
  uuid: string
  session_id: string
  message: unknown
  parent_tool_use_id: null
  timestamp?: string
}

export interface TranscriptPage {
  /** Oldest first. */
  messages: PageMessage[]
  /** Reads the page before this one; absent at the start of the conversation. */
  cursor?: string
}

interface Entry {
  type: string
  uuid: string
  parent?: string
  meta: boolean
  line: string
  /** Where its line starts in the file. */
  at: number
}

const CHUNK = 1024 * 1024
/** A conversation is not walked further back than this many entries in one page (a loop, or a broken chain). */
const MAX_STEPS = 100_000

function encode(c: { u: string; o: number; s: number }): string {
  return Buffer.from(JSON.stringify(c), "utf8").toString("base64url")
}
function decode(s: string): { u: string; o: number; s: number } | undefined {
  try {
    const c = JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as { u?: unknown; o?: unknown; s?: unknown }
    return typeof c.u === "string" && typeof c.o === "number" && typeof c.s === "number" ? { u: c.u, o: c.o, s: c.s } : undefined
  } catch {
    return undefined
  }
}

/** Reads the file backwards from `end`, a chunk at a time, giving whole lines with where each starts. */
class Backwards {
  #fd: number
  #pos: number
  #rest = Buffer.alloc(0)
  constructor(file: string, end: number) {
    this.#fd = fs.openSync(file, "r")
    this.#pos = end
  }
  close(): void {
    fs.closeSync(this.#fd)
  }
  /** The next lines going back (newest first), or undefined at the start of the file. */
  more(): Array<{ text: string; at: number }> | undefined {
    if (this.#pos <= 0 && this.#rest.length === 0) return undefined
    const lines: Array<{ text: string; at: number }> = []
    if (this.#pos <= 0) {
      lines.push({ text: this.#rest.toString("utf8"), at: 0 })
      this.#rest = Buffer.alloc(0)
      return lines
    }
    const n = Math.min(CHUNK, this.#pos)
    const buf = Buffer.alloc(n)
    fs.readSync(this.#fd, buf, 0, n, this.#pos - n)
    this.#pos -= n
    let data = Buffer.concat([buf, this.#rest])
    // Every line but the first is whole; the first may go on in the chunk before.
    let end = data.length
    for (let i = data.length - 1; i >= 0; i--) {
      if (data[i] === 0x0a) {
        if (i + 1 < end) lines.push({ text: data.subarray(i + 1, end).toString("utf8"), at: this.#pos + i + 1 })
        end = i
      }
    }
    data = data.subarray(0, end)
    if (this.#pos <= 0) {
      if (data.length) lines.push({ text: data.toString("utf8"), at: 0 })
      this.#rest = Buffer.alloc(0)
    } else this.#rest = Buffer.from(data)
    return lines
  }
}

function entryOf(text: string, at: number): Entry | undefined {
  const t = text.trim()
  if (!t.startsWith("{")) return undefined
  try {
    const o = JSON.parse(t) as Record<string, unknown>
    if (typeof o.uuid !== "string" || o.isSidechain === true) return undefined
    const parent =
      typeof o.parentUuid === "string" ? o.parentUuid : typeof o.logicalParentUuid === "string" ? o.logicalParentUuid : undefined
    return { type: String(o.type ?? ""), uuid: o.uuid, ...(parent ? { parent } : {}), meta: o.isMeta === true || o.isCompactSummary === true, line: t, at }
  } catch {
    return undefined
  }
}

/** A user entry that only carries tool results (cheap test on the line before any parse). */
function isToolResult(e: Entry): boolean {
  return e.type === "user" && e.line.includes('"tool_result"')
}

function messageOf(e: Entry, sessionId: string): PageMessage | undefined {
  // Owner, 2 Jan 2027 (urgent): a message sent while Claude was working vanished from the session once the page read
  // its history again (every reconnect through CNW does), though Claude had it. Claude Code writes a message it takes
  // in mid-turn as an attachment entry (type "queued_command", its words in `prompt`), not a user entry, and only user
  // and assistant entries were shown. It is shown as the user's message, where it was taken in.
  if (e.type === "attachment" && e.line.includes('"queued_command"')) {
    const o = JSON.parse(e.line) as { attachment?: { type?: unknown; prompt?: unknown }; timestamp?: unknown }
    const words = o.attachment?.type === "queued_command" ? o.attachment.prompt : undefined
    if (typeof words !== "string" || !words.trim()) return undefined
    return {
      type: "user",
      uuid: e.uuid,
      session_id: sessionId,
      message: { role: "user", content: words },
      parent_tool_use_id: null,
      ...(typeof o.timestamp === "string" ? { timestamp: o.timestamp } : {}),
    }
  }
  if ((e.type !== "user" && e.type !== "assistant") || e.meta) return undefined
  const o = JSON.parse(e.line) as { message?: unknown; timestamp?: unknown }
  return {
    type: e.type,
    uuid: e.uuid,
    session_id: sessionId,
    message: o.message,
    parent_tool_use_id: null,
    ...(typeof o.timestamp === "string" ? { timestamp: o.timestamp } : {}),
  }
}

/**
 * A page of the conversation in `file`: up to `limit` of the newest messages before `cursor` (or the newest of all),
 * oldest first. A cursor for a file that has since got shorter starts again from the end.
 */
export function transcriptPage(file: string, sessionId: string, o: { limit: number; cursor?: string }): TranscriptPage {
  const size = fs.statSync(file).size
  const c = o.cursor ? decode(o.cursor) : undefined
  const from = c && c.s <= size && c.o <= size ? c : undefined
  const reader = new Backwards(file, from ? from.o : size)
  const byId = new Map<string, Entry>()
  let order: Entry[] = []
  const pull = (): boolean => {
    const lines = reader.more()
    if (!lines) return false
    for (const l of lines) {
      const e = entryOf(l.text, l.at)
      if (!e) continue
      if (!byId.has(e.uuid)) byId.set(e.uuid, e)
      order.push(e)
    }
    return true
  }
  try {
    // Where to start: the cursor's entry, or the newest user or assistant entry of the conversation.
    let next: string | undefined = from?.u
    if (!next) {
      for (;;) {
        const newest = order.find((e) => e.type === "user" || e.type === "assistant")
        if (newest) {
          next = newest.uuid
          break
        }
        order = []
        if (!pull()) return { messages: [] }
      }
    }
    order = []
    // The conversation's own path, newest back, by parent.
    const path = new Set<string>()
    let shown = 0
    let oldestAt = from ? from.o : size
    for (let steps = 0; next && shown < o.limit && steps < MAX_STEPS; steps++) {
      let e = byId.get(next)
      while (!e && pull()) e = byId.get(next)
      if (!e) {
        next = undefined
        break
      }
      path.add(e.uuid)
      if (messageOf(e, sessionId)) shown++
      oldestAt = Math.min(oldestAt, e.at)
      next = e.parent
    }
    // Tools Claude ran side by side answer with results that share one parent, and only one of them is on the path:
    // the others are shown too, where they are in the file. Anything else off the path (an edited prompt's old branch)
    // is not.
    const out: Array<{ at: number; m: PageMessage }> = []
    for (const e of byId.values()) {
      if (e.at < oldestAt || (from && e.at >= from.o)) continue
      const on = path.has(e.uuid) || (e.parent !== undefined && path.has(e.parent) && isToolResult(e))
      const m = on ? messageOf(e, sessionId) : undefined
      if (m) out.push({ at: e.at, m })
    }
    out.sort((a, b) => a.at - b.at)
    return { messages: out.map((x) => x.m), ...(next ? { cursor: encode({ u: next, o: oldestAt, s: size }) } : {}) }
  } finally {
    reader.close()
  }
}
