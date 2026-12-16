/**
 * ADR 0090, second step (owner, 15 Dec: "I want to use both laptops side by side for a while and keep them in step"):
 * a pair of computers kept in step through Neighbourhood Watch. CNW records the pair and its kinds, set on CNW's Transfer
 * page by an owner or on either desktop. Every few minutes each computer sends the other only the files that changed
 * here since it last sent or took them in, as a transfer sealed to the other's key; the other takes them in with a
 * transfer's rules (what could add capability waits for you). Never secrets, and never the open-session list, so a
 * session is never run on both: the other computer's conversations show under Earlier sessions, to Resume there.
 */
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { MoveBundle, MovedFile } from "./move-core.js"
import type { MoveService } from "./move-service.js"
import { KINDS, OWN_SETTINGS, onlyKinds, type Kind } from "./transfer-core.js"

export const IN_STEP_EVERY_MS = 5 * 60_000

/**
 * Never kept in step: which sessions are open here (a session is never run on both), this computer's own state, and the
 * copies a move keeps of what it replaced.
 */
const NOT_IN_STEP = /(^|\/)(open-sessions|state)\.json$|\.before-move$/

export interface InStepDeps {
  dataDir: string
  move: Pick<MoveService, "collect" | "readHere">
  /** This computer's pairs, from CNW: the other computer and the kinds kept in step. */
  pairs: () => Promise<Array<{ peer: string; label: string; kinds: Kind[] }>>
  /** Sends a bundle to a computer this one is kept in step with (a transfer sealed to its key). */
  push: (peer: string, bundle: MoveBundle) => Promise<void>
  log: (line: string) => void
}

interface PeerState {
  /** Each file's fingerprint as it was here after it was last sent or taken in. */
  known: Record<string, string>
  lastAt?: string
  lastError?: string
  sent?: number
}

const keyOf = (f: Pick<MovedFile, "area" | "rel">) => `${f.area}/${f.rel}`

/** A file's fingerprint; the settings file without this computer's own keys, so they never count as a change. */
export function fingerprint(f: MovedFile): string {
  let bytes = Buffer.from(f.b64, "base64")
  if (f.area === "data" && f.rel === "config.json") {
    try {
      const c = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>
      for (const k of OWN_SETTINGS) delete c[k]
      bytes = Buffer.from(JSON.stringify(c, Object.keys(c).sort()))
    } catch {
      /* not JSON: as it is */
    }
  }
  return crypto.createHash("sha256").update(bytes).digest("hex")
}

export class InStepService {
  readonly #d: InStepDeps
  #timer: NodeJS.Timeout | undefined
  #busy = false

  constructor(d: InStepDeps) {
    this.#d = d
  }

  get #file() {
    return path.join(this.#d.dataDir, "in-step.json")
  }
  #state(): Record<string, PeerState> {
    try {
      const v = JSON.parse(fs.readFileSync(this.#file, "utf8")) as { peers?: Record<string, PeerState> }
      return v.peers && typeof v.peers === "object" ? v.peers : {}
    } catch {
      return {}
    }
  }
  async #save(peers: Record<string, PeerState>): Promise<void> {
    fs.mkdirSync(this.#d.dataDir, { recursive: true })
    await writeFileAtomic(this.#file, JSON.stringify({ peers }, null, 2))
  }

  status(): Record<string, Omit<PeerState, "known">> {
    return Object.fromEntries(Object.entries(this.#state()).map(([k, v]) => [k, { ...(v.lastAt ? { lastAt: v.lastAt } : {}), ...(v.lastError ? { lastError: v.lastError } : {}), ...(v.sent !== undefined ? { sent: v.sent } : {}) }]))
  }

  start(): void {
    this.#timer = setInterval(() => void this.tick(), IN_STEP_EVERY_MS)
    this.#timer.unref?.()
  }
  stop(): void {
    if (this.#timer) clearInterval(this.#timer)
  }

  /** What changed here since it was last sent or taken in, for each computer kept in step; sent, then remembered. */
  async tick(): Promise<void> {
    if (this.#busy) return
    this.#busy = true
    try {
      let pairs: Array<{ peer: string; label: string; kinds: Kind[] }> = []
      try {
        pairs = await this.#d.pairs()
      } catch (e) {
        return this.#d.log(`in step: the pairs could not be read: ${(e as Error).message}`)
      }
      if (!pairs.length) return
      const all = await this.#d.move.collect({ secrets: false })
      const peers = this.#state()
      for (const p of pairs) {
        const kinds = p.kinds.filter((k) => (KINDS as readonly string[]).includes(k))
        const picked = onlyKinds(all, kinds)
        // What was taken in and waits for the next start counts as what is here, so it is not sent straight back.
        const mine = { ...picked, files: picked.files.map((f) => this.#d.move.readHere(f) ?? f) }
        const st: PeerState = peers[p.peer] ?? { known: {} }
        const changed = mine.files.filter((f) => !NOT_IN_STEP.test(f.rel) && st.known[keyOf(f)] !== fingerprint(f))
        if (!changed.length) continue
        try {
          await this.#d.push(p.peer, { ...mine, files: changed, secrets: [], sessions: mine.sessions })
          for (const f of changed) st.known[keyOf(f)] = fingerprint(f)
          peers[p.peer] = { ...st, lastAt: new Date().toISOString(), sent: changed.length, lastError: "" }
          this.#d.log(`in step: ${changed.length} changed file(s) sent to ${p.label}`)
        } catch (e) {
          peers[p.peer] = { ...st, lastError: (e as Error).message }
        }
      }
      await this.#save(peers)
    } finally {
      this.#busy = false
    }
  }

  /**
   * Files taken in from a computer kept in step (or held for you): remembered as they are here now, so they are not sent
   * straight back, and only a change made here afterwards goes to the other.
   */
  async received(peer: string, files: Array<Pick<MovedFile, "area" | "rel">>, here: (f: Pick<MovedFile, "area" | "rel">) => MovedFile | undefined): Promise<void> {
    const peers = this.#state()
    const st: PeerState = peers[peer] ?? { known: {} }
    for (const f of files) {
      const now = here(f)
      if (now) st.known[keyOf(f)] = fingerprint(now)
    }
    peers[peer] = st
    await this.#save(peers)
  }
}
