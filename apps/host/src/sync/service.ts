/**
 * E-003 (ADR 0040): keeps your rules in step with your other computers through Neighbourhood Watch. Every minute it
 * looks at CNW's sync box first: a newer version from another computer that only tightens is applied at once (through
 * the same checks as a save from the desktop); anything that could allow more waits as a proposal you accept (with
 * D-024's typed phrase when it would allow what was held) or discard. Then, if your rules changed here, it puts them.
 * Sealed with a key from your sync passphrase, which is kept only as that key, sealed for this user (DPAPI or the
 * Keychain); CNW and anyone between see ciphertext only. Off until you set a passphrase.
 */
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { parse as parseYaml } from "yaml"
import { checkUserRules, type UserRules } from "@gatehouse/policy"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { HostAudit } from "../hostaudit.js"

/** What applying synced rules gave (it was library-api's; R-506 S3 removes rules sync with the policy package). */
export type SaveResult =
  | { ok: true; hash: string | undefined; changed: string[]; audited: boolean }
  | { error: string; status: number; extra?: object }
import { MIN_PASSPHRASE, onlyTightens, openPayload, sealPayload, syncKey, type SyncKind } from "./sync-core.js"

export const SYNC_EVERY_MS = 60_000

interface Proposal {
  kind: SyncKind
  from: string
  changedAt: string
  content: string
}

interface State {
  on: boolean
  /** The newest version of each kind seen in CNW's box. */
  seen: Partial<Record<SyncKind, number>>
  /** The hash of each kind as last put or applied, so a change here is put once and an applied one is not put back. */
  synced: Partial<Record<SyncKind, string>>
  /** When the newest change applied or put was made, so an older one served again is refused. */
  changedAt: Partial<Record<SyncKind, string>>
  proposal?: Proposal
  lastAt?: string
  lastError?: string
}

export interface SyncDeps {
  dataDir: string
  cnw: {
    saved: () => { computerId: string; on: boolean } | undefined
    sync: (op: "put" | "get", kind: string, blob?: string) => Promise<{ status: number; json: Record<string, unknown> }>
  }
  seal: (plain: Buffer) => Promise<Buffer>
  open: (sealed: Buffer) => Promise<Buffer>
  /** Your rules file's text now (or given later by connect). */
  readRules?: () => string | undefined
  /** Saves rules through every check a save from the desktop has (or given later by connect). */
  applyRules?: ApplyRules
  audit: Pick<HostAudit, "record">
  log: (line: string) => void
  /** What this computer calls itself, for "from" on the other one. */
  name?: string
  now?: () => Date
}

export type ApplyRules = (rules: UserRules, confirm: unknown, from: { computer: string; auto: boolean }) => Promise<SaveResult>

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex")

function rulesOf(text: string | undefined): UserRules | undefined {
  try {
    const c = checkUserRules(text === undefined || text.trim() === "" ? { version: 1 } : parseYaml(text))
    return c.ok ? c.value : undefined
  } catch {
    return undefined
  }
}

export class SyncService {
  readonly #d: SyncDeps
  #timer: NodeJS.Timeout | undefined
  #busy = false
  #apply: ApplyRules | undefined
  #read: (() => string | undefined) | undefined

  constructor(d: SyncDeps) {
    this.#d = d
    this.#apply = d.applyRules
    this.#read = d.readRules
  }

  /** Given by the admin API, which holds what a save of your rules needs. Until then, nothing is looked at. */
  connect(apply: ApplyRules, read: () => string | undefined): void {
    this.#apply = apply
    this.#read = read
  }

  get #file() {
    return path.join(this.#d.dataDir, "sync.json")
  }
  get #keyFile() {
    return path.join(this.#d.dataDir, "sync.key")
  }
  #now = () => (this.#d.now ?? (() => new Date()))()

  #state(): State {
    try {
      const v = JSON.parse(fs.readFileSync(this.#file, "utf8")) as Partial<State>
      const p = v.proposal
      return {
        ...v,
        on: v.on === true,
        seen: v.seen && typeof v.seen === "object" ? v.seen : {},
        synced: v.synced && typeof v.synced === "object" ? v.synced : {},
        changedAt: v.changedAt && typeof v.changedAt === "object" ? v.changedAt : {},
        ...(p && p.kind === "rules" && typeof p.content === "string" && typeof p.from === "string" && typeof p.changedAt === "string" ? { proposal: p } : { proposal: undefined }),
      } as State
    } catch {
      return { on: false, seen: {}, synced: {}, changedAt: {} }
    }
  }

  async #save(s: State): Promise<void> {
    fs.mkdirSync(this.#d.dataDir, { recursive: true })
    // Kept tolerantly: what a newer version wrote and this one does not know stays.
    let old: Record<string, unknown> = {}
    try {
      old = JSON.parse(fs.readFileSync(this.#file, "utf8")) as Record<string, unknown>
    } catch {
      // none yet
    }
    const next: Record<string, unknown> = { ...old, ...s }
    if (!s.proposal) delete next.proposal
    if (!s.lastError) delete next.lastError
    await writeFileAtomic(this.#file, JSON.stringify(next, null, 2))
  }

  #record(event: string, input: Record<string, unknown>, reason: string, decidedBy: "human-desktop" | "rules" = "human-desktop") {
    return this.#d.audit
      .record({
        session: "desktop",
        event,
        channel: "desktop",
        tool: "sync",
        input,
        verdict: { outcome: "allow", ruleId: event.replace(/_/g, "-"), reason, risk: 0, decidedBy, policyHash: "" },
        latencyMs: 0,
      })
      .catch(() => false)
  }

  status(): { on: boolean; paired: boolean; lastAt?: string; lastError?: string; proposal?: { kind: SyncKind; from: string; changedAt: string; content: string } } {
    const s = this.#state()
    return {
      on: s.on,
      paired: Boolean(this.#d.cnw.saved()),
      ...(s.lastAt ? { lastAt: s.lastAt } : {}),
      ...(s.lastError ? { lastError: s.lastError } : {}),
      ...(s.proposal ? { proposal: s.proposal } : {}),
    }
  }

  /** Turns it on with your passphrase, the same on each computer. Only the key from it is kept, sealed. */
  async setPassphrase(passphrase: string): Promise<void> {
    if (passphrase.length < MIN_PASSPHRASE) throw new Error(`Use a passphrase of at least ${MIN_PASSPHRASE} characters, the same on each of your computers.`)
    if (!this.#d.cnw.saved()) throw new Error("Pair this computer with Neighbourhood Watch first.")
    const sealed = await this.#d.seal(syncKey(passphrase))
    fs.mkdirSync(this.#d.dataDir, { recursive: true })
    await writeFileAtomic(this.#keyFile, sealed)
    // Start afresh: look at what is in the box before putting anything.
    await this.#save({ on: true, seen: {}, synced: {}, changedAt: {} })
    await this.#record("sync_on", {}, "Keeping your rules in step through Neighbourhood Watch was turned on from the desktop.")
  }

  async turnOff(): Promise<void> {
    fs.rmSync(this.#keyFile, { force: true })
    await this.#save({ on: false, seen: {}, synced: {}, changedAt: {} })
    await this.#record("sync_off", {}, "Keeping your rules in step was turned off from the desktop; the key was deleted.")
  }

  start(): void {
    this.#timer = setInterval(() => void this.tick(), SYNC_EVERY_MS)
    this.#timer.unref?.()
    void this.tick()
  }

  stop(): void {
    if (this.#timer) clearInterval(this.#timer)
  }

  /** One look: what came from another computer first, then what changed here. Errors are kept for the screen. */
  async tick(): Promise<void> {
    if (this.#busy) return
    this.#busy = true
    try {
      const s = this.#state()
      const pairing = this.#d.cnw.saved()
      if (!s.on || !pairing?.on || !this.#apply || !this.#read) return
      let key: Buffer
      try {
        key = await this.#d.open(fs.readFileSync(this.#keyFile))
      } catch {
        return await this.#save({ ...s, lastError: "The sync key could not be opened here. Set your passphrase again." })
      }
      try {
        await this.#rules(s, key, pairing.computerId)
      } catch (e) {
        await this.#save({ ...this.#state(), lastError: (e as Error).message })
      }
    } finally {
      this.#busy = false
    }
  }

  async #rules(s: State, key: Buffer, me: string): Promise<void> {
    const kind = "rules" as const
    const got = await this.#d.cnw.sync("get", kind)
    if (got.status === 404) throw new Error("Neighbourhood Watch needs updating before it can keep your rules in step.")
    if (got.status !== 200) throw new Error(String(got.json.error ?? `Neighbourhood Watch answered ${got.status}.`))
    const seq = typeof got.json.seq === "number" ? got.json.seq : 0
    const at = this.#now().toISOString()
    if (seq > (s.seen[kind] ?? 0) && typeof got.json.blob === "string") {
      const p = openPayload(key, kind, got.json.blob)
      if (!p) throw new Error("Your other computer's rules could not be opened: is the sync passphrase the same on both?")
      const next: State = { ...s, seen: { ...s.seen, [kind]: seq }, lastAt: at, lastError: "" }
      const local = this.#read!()
      if (got.json.from === me || sha(p.content) === sha(local ?? "")) {
        await this.#save({ ...next, synced: { ...s.synced, [kind]: sha(p.content) } })
        return
      }
      // A version older than the newest one applied or put here is not taken, even with a higher number.
      if (s.changedAt[kind] && p.changedAt <= s.changedAt[kind]!) {
        await this.#save(next)
        return
      }
      const incoming = rulesOf(p.content)
      const mine = rulesOf(local)
      if (!incoming) throw new Error(`The rules from ${p.from} are not valid here, so nothing changed.`)
      if (mine && onlyTightens(mine, incoming)) {
        const r = await this.#apply!(incoming, undefined, { computer: p.from, auto: true })
        if ("ok" in r) {
          this.#d.log(`sync: rules from ${p.from} only tighten, applied`)
          await this.#save({ ...next, synced: { ...s.synced, [kind]: sha(p.content) }, changedAt: { ...s.changedAt, [kind]: p.changedAt }, proposal: undefined })
          return
        }
      }
      await this.#save({ ...next, proposal: { kind, from: p.from, changedAt: p.changedAt, content: p.content } })
      await this.#record("sync_proposed", { kind, from: p.from, changedAt: p.changedAt }, `Your rules from ${p.from} could allow more, so they wait for you on this computer.`, "rules")
      return
    }
    const local = this.#read!()
    if (local === undefined || sha(local) === s.synced[kind]) return void (await this.#save({ ...s, lastAt: at, lastError: "" }))
    const changedAt = at
    const blob = sealPayload(key, { kind, from: this.#d.name ?? os.hostname(), changedAt, content: local })
    const put = await this.#d.cnw.sync("put", kind, blob)
    if (put.status !== 200 || typeof put.json.seq !== "number") throw new Error(String(put.json.error ?? `Neighbourhood Watch answered ${put.status}.`))
    await this.#save({ ...s, seen: { ...s.seen, [kind]: put.json.seq }, synced: { ...s.synced, [kind]: sha(local) }, changedAt: { ...s.changedAt, [kind]: changedAt }, lastAt: at, lastError: "" })
  }

  /** You accept the waiting rules: saved through every check, D-024's typed phrase included when it asks for one. */
  async accept(confirm: unknown): Promise<SaveResult> {
    const s = this.#state()
    if (!s.proposal) return { status: 409, error: "Nothing is waiting." }
    if (!this.#apply) return { status: 503, error: "Codehouse is still starting. Try again in a moment." }
    const rules = rulesOf(s.proposal.content)
    if (!rules) return { status: 422, error: "Those rules are not valid here, so nothing changed." }
    const r = await this.#apply!(rules, confirm, { computer: s.proposal.from, auto: false })
    if ("ok" in r) await this.#save({ ...s, proposal: undefined, synced: { ...s.synced, rules: sha(s.proposal.content) }, changedAt: { ...s.changedAt, rules: s.proposal.changedAt } })
    return r
  }

  async discard(): Promise<void> {
    const s = this.#state()
    if (!s.proposal) return
    await this.#save({ ...s, proposal: undefined })
    await this.#record("sync_discarded", { kind: s.proposal.kind, from: s.proposal.from }, `Your rules from ${s.proposal.from} were discarded on this computer.`)
  }
}
