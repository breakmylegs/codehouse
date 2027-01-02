/**
 * N39 (Everworld FI-207 and FI-208, 2 Jan 2027): the CEO's messages from HQ, delivered into an HQ-managed session once
 * each, attributed, and recorded with the id HQ gave them (the same id at both ends).
 *
 * Everworld's relay posts them to /node/v1/input on 127.0.0.1 (its own token, server-guard.ts). Exactly once: every id
 * delivered is kept for 30 days in `hq-inputs.json` in Codehouse's data folder, so a retry or a restart never delivers
 * it again; a retry of one already delivered gets the same answer. Refused, and never delivered, for a session not in
 * HQ's scope, one that is paused or ended, or while the kill switch is engaged.
 */
import fs from "node:fs"
import path from "node:path"

export const HQ_INPUT_FILE = "hq-inputs.json"
export const HQ_INPUT_KEEP_MS = 30 * 24 * 60 * 60_000
/** The most text one message may carry. */
export const HQ_INPUT_MAX_CHARS = 100_000
/** How a message from HQ is marked in the session, so Claude and anyone reading knows who it came from. */
export const HQ_INPUT_PREFIX = "From the CEO, via HQ:"

export interface HqInput {
  inputId: string
  sessionId: string
  text: string
  from: "ceo"
  at?: string
}

export type HqInputAnswer = { inputId: string; delivered: true; duplicate?: true } | { inputId: string; delivered: false; reason: string }

export interface HqInputTarget {
  info(): { state: string; cwd: string; unattended?: boolean; paused?: unknown }
  prompt(text: string): void
}

export interface HqInputDeps {
  dataDir: string
  get: (sessionId: string) => HqInputTarget | undefined
  scope: (s: { cwd: string; unattended?: boolean }) => string | undefined
  killed: () => boolean
  /** Recorded before it is delivered; not recorded means not delivered. */
  audit: (input: { inputId: string; sessionId: string; chars: number; at?: string }) => Promise<boolean>
  now?: () => number
}

const ID = /^[A-Za-z0-9._:-]{1,128}$/

/** Checks what the relay posted; a reason when it is not a message Codehouse takes. */
export function readHqInput(body: unknown): HqInput | string {
  const o = body && typeof body === "object" ? (body as Record<string, unknown>) : undefined
  if (!o) return "not a message"
  if (typeof o.inputId !== "string" || !ID.test(o.inputId)) return "inputId is missing or not an id"
  if (typeof o.sessionId !== "string" || !ID.test(o.sessionId)) return "sessionId is missing or not an id"
  if (o.from !== "ceo") return "only messages from the CEO are taken"
  if (typeof o.text !== "string" || !o.text.trim()) return "there is no text"
  if (o.text.length > HQ_INPUT_MAX_CHARS) return `the text is longer than ${HQ_INPUT_MAX_CHARS} characters`
  return { inputId: o.inputId, sessionId: o.sessionId, text: o.text, from: "ceo", ...(typeof o.at === "string" ? { at: o.at.slice(0, 40) } : {}) }
}

export class HqInbox {
  readonly #d: HqInputDeps
  readonly #file: string
  /** Each id taken, and when. */
  readonly #seen = new Map<string, number>()
  /** One message at a time, so two posts of the same id cannot both deliver it. */
  #chain: Promise<unknown> = Promise.resolve()

  constructor(d: HqInputDeps) {
    this.#d = d
    this.#file = path.join(d.dataDir, HQ_INPUT_FILE)
    try {
      const raw = JSON.parse(fs.readFileSync(this.#file, "utf8")) as { seen?: Record<string, unknown> }
      for (const [k, v] of Object.entries(raw.seen ?? {})) if (typeof v === "number") this.#seen.set(k, v)
    } catch {
      // None yet.
    }
  }

  take(body: unknown): Promise<HqInputAnswer> {
    const run = this.#chain.then(() => this.#take(body))
    this.#chain = run.catch(() => undefined)
    return run
  }

  async #take(body: unknown): Promise<HqInputAnswer> {
    const m = readHqInput(body)
    const id = body && typeof body === "object" && typeof (body as { inputId?: unknown }).inputId === "string" ? (body as { inputId: string }).inputId.slice(0, 128) : ""
    if (typeof m === "string") return { inputId: id, delivered: false, reason: m }
    if (this.#seen.has(m.inputId)) return { inputId: m.inputId, delivered: true, duplicate: true }
    if (this.#d.killed()) return { inputId: m.inputId, delivered: false, reason: "the kill switch is engaged" }
    const s = this.#d.get(m.sessionId)
    const info = s?.info()
    if (!s || !info || this.#d.scope(info) === undefined) return { inputId: m.inputId, delivered: false, reason: "no session HQ manages has that id" }
    if (info.state === "ended" || info.state === "error") return { inputId: m.inputId, delivered: false, reason: "the session has ended" }
    if (info.paused) return { inputId: m.inputId, delivered: false, reason: "the session is paused" }
    // Recorded first (invariant 13): a message that cannot be recorded is not delivered, and HQ may send it again.
    const recorded = await this.#d.audit({ inputId: m.inputId, sessionId: m.sessionId, chars: m.text.length, ...(m.at ? { at: m.at } : {}) }).catch(() => false)
    if (!recorded) return { inputId: m.inputId, delivered: false, reason: "it could not be recorded, so it was not delivered" }
    // Kept as taken before it goes in, so even a crash straight after never delivers it twice.
    this.#remember(m.inputId)
    try {
      s.prompt(`${HQ_INPUT_PREFIX}\n\n${m.text}`)
    } catch (e) {
      // Not delivered after all: forgotten, so HQ may send it again.
      this.#seen.delete(m.inputId)
      this.#save()
      return { inputId: m.inputId, delivered: false, reason: (e as Error).message.slice(0, 200) }
    }
    return { inputId: m.inputId, delivered: true }
  }

  #remember(id: string): void {
    const now = (this.#d.now ?? Date.now)()
    this.#seen.set(id, now)
    for (const [k, t] of this.#seen) if (now - t > HQ_INPUT_KEEP_MS) this.#seen.delete(k)
    this.#save()
  }

  #save(): void {
    fs.mkdirSync(path.dirname(this.#file), { recursive: true })
    const tmp = `${this.#file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, seen: Object.fromEntries(this.#seen) }) + "\n", { mode: 0o600 })
    fs.renameSync(tmp, this.#file)
  }
}
