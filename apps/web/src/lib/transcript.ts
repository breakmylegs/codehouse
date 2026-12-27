/**
 * Turns the SDK's message stream into a flat list of things to show. The SDK shapes are only read
 * defensively: anything unexpected becomes a plain "system" line rather than an exception.
 */
import { retryOf, type Retry } from "./retry"
/**
 * A picture to show: one you attached, or one a tool gave back (a page Claude captured, a picture it read). One you
 * attached comes back after a restart by its place in the session folder, shown through the folder's preview address.
 */
export interface Picture {
  name: string
  /** Ready to show: a blob or data address. */
  url?: string
  /** Its place in the session folder, when it has no address yet. */
  path?: string
}

export type Item =
  | {
      id: string
      kind: "user"
      at?: number
      text: string
      images?: Picture[]
      /** Sent while Claude worked, and not yet taken in: Claude reads it at its next step. */
      queued?: boolean
      /** The last message of the conversation before this one: where Retry and Edit carry on from. */
      before?: string
      /** The first thing said: Retry and Edit start a new conversation with it. */
      first?: boolean
    }
  | { id: string; kind: "text"; at?: number; text: string; subagent?: string }
  | { id: string; kind: "thinking"; at?: number; text: string }
  | {
      id: string
      kind: "tool"
      at?: number
      toolUseId: string
      name: string
      input: Record<string, unknown>
      result?: {
        text: string
        isError: boolean
        images?: Picture[]
        /** A web search's results, from the message's tool_use_result (W1-10). */
        found?: Array<{ title: string; url: string }>
        /** E-028: when the result came back (ms), for the turn's timings; absent for history read back. */
        doneAt?: number
      }
      subagent?: string
    }
  | {
      id: string
      kind: "result"
      at?: number
      text: string
      isError: boolean
      /** The turn was stopped on purpose, by you or the kill switch, so it is not an error. */
      stopped?: boolean
      costUsd?: number
      turns?: number
    }
  | { id: string; kind: "system"; at?: number; text: string }

export interface Todo {
  content: string
  status: "pending" | "in_progress" | "completed"
  /** What Claude says while doing it, such as "Running the tests". */
  activeForm?: string
  /**
   * O10: a task from Claude Code's task tools (TaskCreate, TaskUpdate) rather than TodoWrite: its id once the create
   * has answered, and the create call that made it until then.
   */
  taskId?: string
  createdBy?: string
  /** G17: the commits made while this step was in progress (short hashes, oldest first). */
  commits?: string[]
  /** G17: ticked off while the session's last test run had failed. */
  afterFailedTests?: true
}

const TASK_STATUS = ["pending", "in_progress", "completed"]

/** A command that runs a project's tests (G17), so a step ticked after it failed can say so. */
export const TEST_RUN =
  /\b(?:npm(?:\.cmd)?\s+(?:run\s+)?(?:test|gate)|npx\s+vitest|vitest|jest|pytest|go\s+test|cargo\s+test|dotnet\s+test|mvn\s+test|gradle\s+test)\b/i
const GIT_COMMIT = /\bgit\b[^\n|;&]*\bcommit\b/
/** The hash git prints after a commit: "[main 1a2b3c4] the message". */
const COMMITTED = /^\[[^\]\n]*?\b([0-9a-f]{7,40})\]/m

/**
 * G17: what a step keeps when the list is written again (TodoWrite gives the whole list each time): the same step,
 * by its task id, the call that made it or its words, keeps its commits; a step newly ticked while the last test run
 * had failed is marked, and keeps the mark while it stays ticked.
 */
function carryOver(prev: Todo[], next: Todo[], testsFailing: boolean | undefined): Todo[] {
  return next.map((n) => {
    const { commits: own, afterFailedTests: _mark, ...rest } = n
    const p = prev.find(
      (x) =>
        (n.taskId !== undefined && x.taskId === n.taskId) ||
        (n.createdBy !== undefined && x.createdBy === n.createdBy) ||
        x.content === n.content,
    )
    const commits = own ?? p?.commits
    const marked =
      n.status === "completed" &&
      (p?.status === "completed" ? p.afterFailedTests === true : testsFailing === true)
    return {
      ...rest,
      ...(commits?.length ? { commits } : {}),
      ...(marked ? { afterFailedTests: true as const } : {}),
    }
  })
}

/**
 * O10 (the Plan panel ignored TaskCreate and TaskUpdate): Claude Code's task tools, as the same list TodoWrite gives.
 * A create adds a task (its id comes with the answer); an update changes its status or words, or removes it.
 */
function applyTaskCall(
  todos: Todo[] | undefined,
  name: string,
  input: Record<string, unknown>,
  toolUseId: string,
): Todo[] | undefined {
  if (name === "TaskCreate" && str(input.subject))
    return [
      ...(todos ?? []),
      {
        content: str(input.subject),
        status: "pending",
        ...(str(input.activeForm) ? { activeForm: str(input.activeForm) } : {}),
        createdBy: toolUseId,
      },
    ]
  if (name === "TaskUpdate" && str(input.taskId) && todos) {
    const id = str(input.taskId)
    if (!todos.some((t) => t.taskId === id)) return undefined
    if (input.status === "deleted") return todos.filter((t) => t.taskId !== id)
    return todos.map((t) =>
      t.taskId !== id
        ? t
        : {
            ...t,
            ...(TASK_STATUS.includes(str(input.status))
              ? { status: str(input.status) as Todo["status"] }
              : {}),
            ...(str(input.subject) ? { content: str(input.subject) } : {}),
            ...(str(input.activeForm) ? { activeForm: str(input.activeForm) } : {}),
          },
    )
  }
  return undefined
}

/** The id a TaskCreate answered with: from its structured result, or "Task #3 created" in its text. */
function createdTaskId(structured: unknown, text: string): string | undefined {
  const id = obj(obj(structured).task).id
  if (typeof id === "string" && id) return id
  if (typeof id === "number") return String(id)
  return /Task #?(\w+) created/i.exec(text)?.[1]
}

export interface Transcript {
  items: Item[]
  todos: Todo[]
  seq: number
  /** G17: whether the session's last test run failed (absent before any). */
  testsFailing?: boolean
  /** Who stopped the running turn, until its result arrives. */
  stopping?: "you" | "kill-switch" | "plan-limit" | "loop"
  /** A tool result came back after a queued message was sent: Claude's next answer has seen it. */
  pickup?: boolean
  /** The id (uuid) of the newest message of the conversation seen, for Retry and Edit. */
  lastUuid?: string
  /** E-016: Claude Code is trying a request again, until the session's next message. */
  retry?: Retry
}

export const MAX_ITEMS = 3000

export const emptyTranscript = (): Transcript => ({ items: [], todos: [], seq: 0 })

/**
 * A web search's results as Claude Code gives them in tool_use_result (probe, 31 Oct, and recorded transcripts):
 * { query, results: [{ tool_use_id, content: [{ title, url }] }, "a summary"], durationSeconds, searchCount }.
 * Anything else gives nothing. Only http and https addresses are kept.
 */
export function searchResults(v: unknown): Array<{ title: string; url: string }> {
  const results = (v as { results?: unknown } | null)?.results
  if (!Array.isArray(results)) return []
  const out: Array<{ title: string; url: string }> = []
  for (const r of results) {
    const content = (r as { content?: unknown } | null)?.content
    if (!Array.isArray(content)) continue
    for (const c of content) {
      const o = c as { title?: unknown; url?: unknown } | null
      if (typeof o?.url !== "string" || !/^https?:\/\//i.test(o.url)) continue
      out.push({ title: typeof o.title === "string" && o.title ? o.title : o.url, url: o.url })
    }
  }
  return out
}

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
const str = (v: unknown): string => (typeof v === "string" ? v : "")

/** Pictures a tool may give back, and the largest one kept (as base64), so a long session stays light enough. */
const PICTURE_TYPES = /^image\/(png|jpeg|gif|webp)$/
const MAX_PICTURE = 8_000_000
const MAX_PICTURES = 4

/** A picture block as a data address, in the API's shape or the MCP one, or nothing when it cannot be shown. */
function pictureOf(c: unknown): string | undefined {
  const b = obj(c)
  if (b.type !== "image") return undefined
  const src = obj(b.source)
  const type = str(src.media_type) || str(b.mimeType)
  const data = src.type === "base64" ? str(src.data) : str(b.data)
  if (!PICTURE_TYPES.test(type) || !data || data.length > MAX_PICTURE) return undefined
  return `data:${type};base64,${data}`
}

function resultText(content: unknown): string {
  if (typeof content === "string") return content
  if (Array.isArray(content))
    return content
      .map((c) =>
        obj(c).type === "text"
          ? str(obj(c).text)
          : pictureOf(c)
            ? undefined
            : `[${str(obj(c).type) || "content"}]`,
      )
      .filter((x): x is string => x !== undefined)
      .join("\n")
  return ""
}

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).at(-1) ?? p

/** The pictures in a tool's result, named by the file it read or as a capture. */
function resultPictures(
  content: unknown,
  tool: { name: string; input: Record<string, unknown> },
): Picture[] {
  if (!Array.isArray(content)) return []
  const file = str(tool.input.file_path)
  const name = tool.name === "Read" && file ? baseName(file) : "Picture Claude captured"
  return content
    .map(pictureOf)
    .filter((u): u is string => u !== undefined)
    .slice(0, MAX_PICTURES)
    .map((url) => ({ url, name }))
}

/** A picture you mentioned: @ and a place in the session folder, never one outside it. */
const MENTIONED = /(^|\s)@([^\s@"'<>|:*?\\]+\.(?:png|jpe?g|gif|webp))(?=\s|$)/gi

function pictureName(rel: string): string {
  const base = baseName(rel)
  // A dot-folder of attachments in the session folder: today's .codehouse, or one an earlier version made.
  if (!/^\.[a-z]{2,12}\/attachments\//.test(rel)) return base
  const named = base.replace(/^[0-9a-f]{6}-/i, "")
  return /^(image|pasted)\.\w+$/i.test(named) ? "Pasted picture" : named
}

/**
 * The pictures mentioned in what you sent, taken out of the words, so your message shows them as pictures (as it did
 * when you sent it) after a restart reads it back.
 */
export function splitPictures(text: string): { text: string; images: Picture[] } {
  const images: Picture[] = []
  const rest = text.replace(MENTIONED, (whole, lead: string, rel: string) => {
    if (rel.startsWith("/") || rel.split("/").includes("..")) return whole
    images.push({ path: rel, name: pictureName(rel) })
    return lead
  })
  if (!images.length) return { text, images }
  return {
    text: rest
      .replace(/[ \t]+$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    images,
  }
}

export function addUser(
  t: Transcript,
  said: string,
  attached?: Picture[],
  queued = false,
): Transcript {
  // A message sent mid-turn leaves the turn as it was; one that starts a turn ends any stop that was under way.
  const { stopping: _done, ...rest } = t
  const { text, images: mentioned } = splitPictures(said)
  const images = [...(attached ?? []), ...mentioned]
  const first = !t.items.some((i) => i.kind === "user" || i.kind === "text")
  return push(queued ? t : rest, [
    {
      id: `u${t.seq}`,
      kind: "user",
      text,
      ...(images.length ? { images } : {}),
      ...(queued ? { queued: true } : {}),
      ...(t.lastUuid ? { before: t.lastUuid } : {}),
      ...(first ? { first: true } : {}),
    },
  ])
}

/**
 * Claude Code takes a queued message in between tool calls and says nothing when it does (probe, 30 Oct). So it
 * counts as taken in once a tool result has come back after it and Claude has answered again, or the turn ends.
 */
function delivered(t: Transcript): Transcript {
  if (!t.items.some((i) => i.kind === "user" && i.queued)) return t
  const { pickup: _p, ...rest } = t
  return {
    ...rest,
    items: t.items.map((i) => (i.kind === "user" && i.queued ? { ...i, queued: false } : i)),
  }
}
const hasQueued = (t: Transcript) => t.items.some((i) => i.kind === "user" && i.queued)

/** The Host stopped the running turn: its result says so, instead of reading as an error. */
export function markStopping(
  t: Transcript,
  by: "you" | "kill-switch" | "plan-limit" | "loop",
): Transcript {
  return { ...t, stopping: by }
}

/** Words for a turn that failed without saying why, by the SDK's subtype. */
const FAILED: Record<string, string> = {
  error_max_turns: "Claude reached the most steps a turn may take.",
  error_max_budget_usd: "Claude reached the spending limit for the turn.",
  error_max_structured_output_retries: "Claude could not give its answer in the shape asked for.",
}

/** Each item notes when it arrived, for the time shown beside it. */
function push(t: Transcript, add: Item[], todos?: Todo[], at: number = Date.now()): Transcript {
  let items = add.length ? [...t.items, ...add.map((i) => (i.at ? i : { ...i, at }))] : t.items
  if (items.length > MAX_ITEMS) items = items.slice(items.length - MAX_ITEMS)
  return { ...t, items, todos: todos ?? t.todos, seq: t.seq + 1 }
}

export function reduce(t: Transcript, message: unknown): Transcript {
  const m = obj(message)
  const type = str(m.type)
  // E-016: a request being tried again shows until the session's next message of any other kind.
  if (type === "system" && str(m.subtype) === "api_retry") return { ...t, retry: retryOf(m) }
  if (t.retry && type !== "system") {
    const { retry: _gone, ...rest } = t
    t = rest
  }
  // The conversation's own messages carry an id; the newest is where a Retry or Edit after it would carry on from.
  if ((type === "assistant" || type === "user") && str(m.uuid)) t = { ...t, lastUuid: str(m.uuid) }
  const sub = typeof m.parent_tool_use_id === "string" ? m.parent_tool_use_id : undefined
  if (type === "assistant" && t.pickup && !sub) t = delivered(t)
  if (type === "assistant") {
    const content = obj(m.message).content
    if (!Array.isArray(content)) return t
    const add: Item[] = []
    let todos: Todo[] | undefined
    content.forEach((c, i) => {
      const b = obj(c)
      const id = `a${t.seq}.${i}`
      if (b.type === "text" && str(b.text))
        add.push({ id, kind: "text", text: str(b.text), ...(sub ? { subagent: sub } : {}) })
      else if (b.type === "thinking" && str(b.thinking))
        add.push({ id, kind: "thinking", text: str(b.thinking) })
      else if (b.type === "tool_use") {
        const input = obj(b.input)
        if (b.name === "TodoWrite" && Array.isArray(input.todos))
          todos = input.todos.map((x) => ({
            content: str(obj(x).content),
            status: (["pending", "in_progress", "completed"].includes(str(obj(x).status))
              ? str(obj(x).status)
              : "pending") as Todo["status"],
            ...(str(obj(x).activeForm) ? { activeForm: str(obj(x).activeForm) } : {}),
          }))
        else if (!sub && (b.name === "TaskCreate" || b.name === "TaskUpdate"))
          todos = applyTaskCall(todos ?? t.todos, str(b.name), input, str(b.id)) ?? todos
        add.push({
          id,
          kind: "tool",
          toolUseId: str(b.id),
          name: str(b.name) || "tool",
          input,
          ...(sub ? { subagent: sub } : {}),
        })
      }
    })
    return push(t, add, todos && carryOver(t.todos, todos, t.testsFailing))
  }
  if (type === "user") {
    const content = obj(m.message).content
    if (!Array.isArray(content)) return t
    let items = t.items
    let todos = t.todos
    let testsFailing = t.testsFailing
    let changed = false
    for (const c of content) {
      const b = obj(c)
      if (b.type !== "tool_result") continue
      const idx = items.findLastIndex(
        (x) => x.kind === "tool" && x.toolUseId === str(b.tool_use_id),
      )
      if (idx < 0) continue
      const it = items[idx] as Extract<Item, { kind: "tool" }>
      // O10: a task Claude made gets its id, so later updates find it.
      if (it.name === "TaskCreate" && b.is_error !== true && todos) {
        const taskId = createdTaskId(m.tool_use_result ?? m.toolUseResult, resultText(b.content))
        if (taskId) todos = todos.map((x) => (x.createdBy === it.toolUseId ? { ...x, taskId } : x))
      }
      // G17: a test run's outcome, and a commit made while a step is in progress, which the step then lists.
      const command = it.name === "Bash" || it.name === "PowerShell" ? str(it.input.command) : ""
      if (command && TEST_RUN.test(command)) testsFailing = b.is_error === true
      const hash =
        command && GIT_COMMIT.test(command) && b.is_error !== true
          ? COMMITTED.exec(resultText(b.content))?.[1]?.slice(0, 7)
          : undefined
      if (hash && todos.some((x) => x.status === "in_progress"))
        todos = todos.map((x) =>
          x.status === "in_progress" && !x.commits?.includes(hash)
            ? { ...x, commits: [...(x.commits ?? []), hash] }
            : x,
        )
      if (items === t.items) items = [...items]
      const images = resultPictures(b.content, it)
      const found =
        it.name === "WebSearch" ? searchResults(m.tool_use_result ?? m.toolUseResult) : []
      items[idx] = {
        ...it,
        result: {
          text: resultText(b.content),
          isError: b.is_error === true,
          ...(images.length ? { images } : {}),
          ...(found.length ? { found } : {}),
          doneAt: Date.now(),
        },
      }
      changed = true
    }
    const kept = testsFailing === undefined ? {} : { testsFailing }
    if (changed && !sub && hasQueued(t))
      return { ...t, items, todos, ...kept, seq: t.seq + 1, pickup: true }
    return changed ? { ...t, items, todos, ...kept, seq: t.seq + 1 } : t
  }
  if (type === "system" && str(m.subtype) === "compact_boundary")
    return addSystem(t, "Claude Code summarised the earlier conversation to make room.")
  if (type === "result") {
    const { stopping, ...rest } = delivered(t)
    const failed = m.is_error === true || str(m.subtype).startsWith("error")
    const isError = failed && !stopping
    return push(rest, [
      {
        id: `r${t.seq}`,
        kind: "result",
        text: stopping
          ? stopping === "you"
            ? "You stopped this turn."
            : stopping === "plan-limit"
              ? "Codehouse paused this turn because the plan's 5-hour limit is nearly used up."
              : stopping === "loop"
                ? "Codehouse stopped this turn: the same command failed the same way three times in a row, with nothing changed in between. Look at what it tried, then tell it how to go on."
                : "The kill switch stopped this turn."
          : str(m.result) ||
            (isError ? (FAILED[str(m.subtype)] ?? "Claude Code did not say why.") : "Done"),
        isError,
        ...(stopping ? { stopped: true } : {}),
        ...(typeof m.total_cost_usd === "number" ? { costUsd: m.total_cost_usd } : {}),
        ...(typeof m.num_turns === "number" ? { turns: m.num_turns } : {}),
      },
    ])
  }
  return t
}

/**
 * One message of an earlier conversation, read back from Claude Code's transcript. What you typed comes back too
 * (the live stream only echoes tool results); Claude Code's own wrappers, which start with "<", are left out.
 */
export function reduceHistory(t: Transcript, message: unknown): Transcript {
  // Owner, 22 Dec: on CNW every message read back showed the time it was read. What this message adds takes the time
  // it was written, which the Host sends when Claude Code's transcript has it, or no time at all; never the time now.
  // New items are added at the end: those after the last one there before (which may itself have been changed).
  const last = t.items.at(-1)?.id
  const next = historyStep(t, message)
  let from = 0
  if (last !== undefined) for (let k = next.items.length - 1; k >= 0; k--) if (next.items[k]!.id === last) {
    from = k + 1
    break
  }
  if (from >= next.items.length) return next
  const at = Date.parse(str(obj(message).timestamp))
  // Owner, 27 Dec ("It keeps moving me back to the bottom on an active session"): through CNW the conversation is read
  // again on each reconnect and replaces what is shown, and each item's id came from its place in that read, so every
  // id changed and the list started over at its end. An item read back takes its id from the message's own uuid, the
  // same in every read, so the list keeps your place.
  const uuid = str(obj(message).uuid)
  const items = next.items.slice()
  for (let k = from; k < items.length; k++) {
    const { at: _now, ...rest } = items[k]!
    const stable = uuid ? { ...rest, id: `m:${uuid}:${k - from}` } : rest
    items[k] = (Number.isNaN(at) ? stable : { ...stable, at }) as Item
  }
  return { ...next, items }
}

function historyStep(t: Transcript, message: unknown): Transcript {
  const m = obj(message)
  if (str(m.type) === "user" && !m.parent_tool_use_id) {
    const content = obj(m.message).content
    const text =
      typeof content === "string"
        ? content
        : Array.isArray(content) && !content.some((c) => obj(c).type === "tool_result")
          ? content
              .filter((c) => obj(c).type === "text")
              .map((c) => str(obj(c).text))
              .join("\n")
          : undefined
    if (text !== undefined) {
      const said = text.trim()
      if (!said || said.startsWith("<")) return t
      if (said.startsWith("[Request interrupted")) return addSystem(t, "You stopped this turn.")
      // Claude Code's summary after compacting is written as a message from you; it is not one.
      if (said.startsWith("This session is being continued from a previous conversation"))
        return addSystem(t, "Claude Code summarised the earlier conversation to make room.")
      const added = addUser(t, said)
      return str(m.uuid) ? { ...added, lastUuid: str(m.uuid) } : added
    }
  }
  return reduce(t, message)
}

/**
 * An earlier conversation put before what this session has shown so far. Its items carry the time each was written
 * when Claude Code's transcript has it (reduceHistory), and none otherwise.
 */
export function withHistory(t: Transcript | undefined, past: Transcript): Transcript {
  const now = t ?? emptyTranscript()
  const earlier = past.items.map((i) => ({ ...i, id: "h" + i.id }) as Item)
  let items = [...earlier, ...now.items]
  if (items.length > MAX_ITEMS) items = items.slice(items.length - MAX_ITEMS)
  return {
    ...now,
    items,
    todos: now.todos.length ? now.todos : past.todos,
    seq: now.seq + 1,
    ...((now.lastUuid ?? past.lastUuid) ? { lastUuid: now.lastUuid ?? past.lastUuid } : {}),
  }
}

/**
 * A line put in an earlier conversation read back (a restart cut a turn off), with no time: it was not seen to happen,
 * and the time it was read is not when it did.
 */
export function addHistoryNote(t: Transcript, text: string): Transcript {
  const next = addSystem(t, text)
  const last = next.items.at(-1)
  if (!last) return next
  const { at: _now, ...rest } = last
  return { ...next, items: [...next.items.slice(0, -1), rest as Item] }
}

export function addSystem(t: Transcript, text: string): Transcript {
  return push(t, [{ id: `s${t.seq}`, kind: "system", text }])
}
