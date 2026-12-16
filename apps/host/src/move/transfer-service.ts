/**
 * ADR 0090 (owner, 15 Dec): Bring in from another computer, without toggles. The receiving computer asks (from its
 * desktop) or an owner asks in CNW; CNW asks the source computer, which serves by itself: it gathers the kinds asked for
 * (move-service's collect, from ADR 0089's fixed list), seals them to the receiving computer's public key, and puts
 * them in CNW's move box. Secrets wait for one Allow on the source computer's approval card (desktop or the passkey
 * phone only). The receiving computer collects as soon as CNW says the parts are there: what cannot add capability
 * applies by itself; MCP servers, skills, settings that could loosen safety and rules that could allow more wait as a
 * proposal on its desktop. Never the Claude sign-in.
 */
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { HostAudit } from "../hostaudit.js"
import type { BrokerRequestSpec } from "../broker.js"
import type { MoveBundle, MovedFile } from "./move-core.js"
import type { MoveService } from "./move-service.js"
import {
  KINDS,
  kindOf,
  matchCheck,
  mergeSettings,
  newEncKey,
  onlyKinds,
  openFrom,
  PROPOSAL_KINDS,
  rulesOnlyTighten,
  sealTo,
  settingsLoosen,
  type Kind,
} from "./transfer-core.js"

export interface TransferDeps {
  dataDir: string
  move: MoveService
  cnw: {
    computerId: () => string | undefined
    agent: (route: string, payload: unknown) => Promise<{ status: number; json: Record<string, unknown> }>
    move: (op: "put" | "get" | "delete", id: string, part: number, extra?: { blob?: string; of?: number }) => Promise<{ status: number; json: Record<string, unknown> }>
  }
  seal: (plain: Buffer) => Promise<Buffer>
  open: (sealed: Buffer) => Promise<Buffer>
  /** Raises an approval card (desktop and phone) and waits for the answer. */
  ask?: (spec: BrokerRequestSpec) => Promise<{ outcome: string; channel?: string }>
  /** A line in the tray or the Mac's notifications. */
  tell?: (title: string, body: string) => void
  audit: Pick<HostAudit, "record">
  log: (line: string) => void
  name: string
  /** The rules file here, for "only tightens". */
  readRules?: () => string | undefined
  /** Files taken in from a computer kept in step, for it not to send them straight back (InStepService). */
  received?: (peer: string, files: Array<Pick<MovedFile, "area" | "rel">>) => Promise<void>
}

export interface ServeRequest {
  id: string
  to: string
  toLabel: string
  toKey: string
  kinds: Kind[]
  secrets: boolean
  check: string
}
export interface CollectRequest {
  id: string
  set: "a" | "s"
  eph: string
  parts: number
  fromLabel: string
  check: string
  /** The sending computer, when it is kept in step with this one. */
  from?: string
}

export interface Proposal {
  id: string
  from: string
  at: string
  items: Array<{ kind: Kind; what: string; files: MovedFile[] }>
}

interface Record_ {
  id: string
  direction: "in" | "out"
  other: string
  kinds: Kind[]
  secrets: boolean
  check: string
  state: string
  at: string
  note?: string
}

const isKind = (k: unknown): k is Kind => (KINDS as readonly string[]).includes(String(k))

export class TransferService {
  readonly #d: TransferDeps
  constructor(d: TransferDeps) {
    this.#d = d
  }

  get #keyFile() {
    return path.join(this.#d.dataDir, "transfer.key")
  }
  get #pubFile() {
    return path.join(this.#d.dataDir, "transfer.pub")
  }
  get #stateFile() {
    return path.join(this.#d.dataDir, "transfers.json")
  }
  get #proposalDir() {
    return path.join(this.#d.dataDir, "transfer-proposals")
  }

  /** This computer's public key, made (and its private half sealed) the first time, and given to CNW each time. */
  async ensureKey(): Promise<string> {
    let pub: string | undefined
    try {
      pub = fs.readFileSync(this.#pubFile, "utf8").trim()
      if (!fs.existsSync(this.#keyFile)) pub = undefined
    } catch {
      pub = undefined
    }
    if (!pub) {
      const k = newEncKey()
      fs.mkdirSync(this.#d.dataDir, { recursive: true })
      await writeFileAtomic(this.#keyFile, await this.#d.seal(k.privateDer))
      await writeFileAtomic(this.#pubFile, k.publicKey)
      pub = k.publicKey
    }
    const r = await this.#d.cnw.agent("/agent/enc-key", { publicKey: pub })
    if (r.status === 404) throw new Error("Neighbourhood Watch needs updating before computers can bring things in from each other.")
    if (r.status !== 200) throw new Error(String(r.json.error ?? `Neighbourhood Watch answered ${r.status}.`))
    return pub
  }

  #records(): Record_[] {
    try {
      const v = JSON.parse(fs.readFileSync(this.#stateFile, "utf8")) as { transfers?: Record_[] }
      return Array.isArray(v.transfers) ? v.transfers : []
    } catch {
      return []
    }
  }
  async #note(r: Record_): Promise<void> {
    const list = [r, ...this.#records().filter((x) => x.id !== r.id)].slice(0, 50)
    fs.mkdirSync(this.#d.dataDir, { recursive: true })
    await writeFileAtomic(this.#stateFile, JSON.stringify({ transfers: list }, null, 2))
  }
  #update(id: string, change: Partial<Record_>): Promise<void> {
    const r = this.#records().find((x) => x.id === id)
    return r ? this.#note({ ...r, ...change }) : Promise.resolve()
  }

  /** The other computers paired with the same CNW. */
  async peers(): Promise<Array<{ id: string; label: string; online: boolean; hasKey: boolean; inStep?: Kind[] }>> {
    if (!this.#d.cnw.computerId()) return []
    const r = await this.#d.cnw.agent("/agent/peers", {})
    if (r.status === 404) throw new Error("Neighbourhood Watch needs updating before computers can bring things in from each other.")
    if (r.status !== 200) throw new Error(String(r.json.error ?? `Neighbourhood Watch answered ${r.status}.`))
    return Array.isArray(r.json.computers) ? (r.json.computers as Array<{ id: string; label: string; online: boolean; hasKey: boolean; inStep?: Kind[] }>) : []
  }

  /** Keeps this computer in step with another (the kinds), or stops; at the desktop. CNW records the pair. */
  async setInStep(peer: string, kinds: Kind[], on: boolean): Promise<void> {
    await this.ensureKey()
    const r = await this.#d.cnw.agent("/agent/in-step", { peer, kinds: kinds.filter(isKind), on })
    if (r.status !== 200) throw new Error(String(r.json.error ?? `Neighbourhood Watch answered ${r.status}.`))
    await this.#record(on ? "in_step_on" : "in_step_off", { peer, kinds }, on ? `This computer is kept in step with another: ${kinds.join(", ")}.` : "This computer is no longer kept in step with another.")
  }

  /** Sends a computer kept in step with this one what changed here (InStepService), sealed to its key. */
  async push(peer: string, bundle: MoveBundle): Promise<void> {
    const r = await this.#d.cnw.agent("/agent/transfer-push", { to: peer })
    if (r.status !== 200 || typeof r.json.id !== "string" || typeof r.json.toKey !== "string") throw new Error(String(r.json.error ?? `Neighbourhood Watch answered ${r.status}.`))
    const q: ServeRequest = { id: r.json.id, to: peer, toLabel: String(r.json.toLabel ?? peer), toKey: r.json.toKey, kinds: [], secrets: false, check: String(r.json.check ?? "") }
    if (q.check !== matchCheck(q.toKey, q.id)) throw new Error("The transfer's check does not match its key.")
    await this.#put(q, "a", { ...bundle, secrets: [] })
  }

  /** The receiving computer's desktop asks: CNW asks the source, which serves by itself. */
  async request(o: { from: string; kinds: Kind[]; secrets: boolean }): Promise<{ id: string; check: string }> {
    const kinds = o.kinds.filter(isKind)
    if (!kinds.length && !o.secrets) throw new Error("Choose something to bring in.")
    await this.ensureKey()
    const r = await this.#d.cnw.agent("/agent/transfer", { from: o.from, kinds, secrets: o.secrets })
    if (r.status !== 200 || typeof r.json.id !== "string") throw new Error(String(r.json.error ?? `Neighbourhood Watch answered ${r.status}.`))
    const id = r.json.id
    const check = String(r.json.check ?? "")
    await this.#note({ id, direction: "in", other: String(r.json.fromLabel ?? o.from), kinds, secrets: o.secrets, check, state: "asked", at: new Date().toISOString() })
    await this.#record("transfer_requested", { id, from: o.from, kinds, secrets: o.secrets }, `This computer asked for ${kinds.join(", ")}${o.secrets ? " and secrets" : ""} from another computer.`)
    return { id, check }
  }

  /** The source computer serves (asked through CNW): what was asked for, sealed to the receiving key; secrets on Allow. */
  async serve(q: ServeRequest): Promise<{ ok: true }> {
    const kinds = q.kinds.filter(isKind)
    if (q.check !== matchCheck(q.toKey, q.id)) throw new Error("The transfer's check does not match its key.")
    await this.#note({ id: q.id, direction: "out", other: q.toLabel, kinds, secrets: q.secrets, check: q.check, state: "sending", at: new Date().toISOString() })
    if (kinds.length) {
      const bundle = onlyKinds(await this.#d.move.collect({ secrets: false }), kinds)
      await this.#put(q, "a", bundle)
    }
    await this.#record("transfer_served", { id: q.id, to: q.toLabel, kinds, secrets: q.secrets }, `${kinds.join(", ") || "nothing but secrets"} sent to ${q.toLabel}, sealed to its key (check ${q.check}).`)
    // Secrets wait for one Allow on this computer, never by themselves.
    if (q.secrets) void this.#serveSecrets(q)
    else await this.#update(q.id, { state: "sent" })
    return { ok: true }
  }

  async #put(q: ServeRequest, set: "a" | "s", bundle: MoveBundle): Promise<void> {
    const boxId = `${q.id}-${set}`
    const { parts, eph } = sealTo(q.toKey, boxId, bundle)
    for (const [n, blob] of parts.entries()) {
      const r = await this.#d.cnw.move("put", boxId, n, { blob, of: parts.length })
      if (r.status !== 200) throw new Error(String(r.json.error ?? `Neighbourhood Watch did not take the transfer (${r.status}).`))
    }
    const ready = await this.#d.cnw.agent("/agent/transfer-ready", { id: q.id, set, eph, parts: parts.length })
    if (ready.status !== 200) throw new Error(String(ready.json.error ?? `Neighbourhood Watch answered ${ready.status}.`))
  }

  async #serveSecrets(q: ServeRequest): Promise<void> {
    const ask = this.#d.ask
    let allowed = false
    if (ask) {
      const r = await ask({
        kind: "permission",
        sessionId: "desktop",
        toolUseId: `transfer-secrets-${crypto.randomBytes(6).toString("hex")}`,
        toolName: "Send secrets to another computer",
        input: { to: q.toLabel, check: q.check, secrets: "Slack, ntfy, the update and command line tokens, the GitHub command line sign-in, and the SSH keys your built MCP servers use" },
        cwd: this.#d.dataDir,
        project: "Codehouse",
        verdict: {
          outcome: "escalate",
          ruleId: "transfer-secrets",
          reason: `${q.toLabel} asked for this computer's secrets, sealed to its key. Allow only if you asked for this; the check on both computers is ${q.check}. Never your Claude sign-in.`,
          risk: 90,
          decidedBy: "rules",
          policyHash: "",
        },
        defaultToNo: true,
      } as BrokerRequestSpec).catch(() => ({ outcome: "deny", channel: "error" }))
      // The desktop or the passkey phone only: a code from ntfy or Slack carries no passkey.
      allowed = r.outcome === "allow" && (r.channel === "desktop" || r.channel === "phone")
    }
    try {
      if (!allowed) {
        await this.#d.cnw.agent("/agent/transfer-ready", { id: q.id, set: "s", refused: true })
        await this.#update(q.id, { state: "sent, secrets refused" })
        await this.#record("transfer_secrets_refused", { id: q.id, to: q.toLabel }, `Secrets were not sent to ${q.toLabel}: not allowed on this computer.`)
        return
      }
      const all = await this.#d.move.collect({ secrets: true })
      await this.#put(q, "s", { ...all, files: [], sessions: [] })
      await this.#update(q.id, { state: "sent, with secrets" })
      await this.#record("transfer_secrets_sent", { id: q.id, to: q.toLabel, secrets: all.secrets.map((s) => s.name) }, `Secrets were sent to ${q.toLabel} after your Allow (check ${q.check}).`)
    } catch (e) {
      this.#d.log(`transfer: secrets for ${q.toLabel} not sent: ${(e as Error).message}`)
    }
  }

  /** The receiving computer collects (asked through CNW): applies what cannot add capability; the rest is a proposal. */
  async collect(q: CollectRequest): Promise<{ applied: number; proposed: number; secrets: string[] }> {
    const boxId = `${q.id}-${q.set}`
    const parts: string[] = []
    for (let n = 0; n < q.parts; n++) {
      const r = await this.#d.cnw.move("get", boxId, n)
      if (r.status !== 200 || typeof r.json.blob !== "string") throw new Error("A part of the transfer is missing.")
      parts.push(r.json.blob)
    }
    const priv = await this.#d.open(fs.readFileSync(this.#keyFile))
    const bundle = openFrom(priv, q.eph, boxId, parts)
    if (!bundle) throw new Error("The transfer could not be opened with this computer's key.")
    await this.#d.cnw.move("delete", boxId, -1).catch(() => undefined)

    if (q.set === "s") {
      const done = await this.#d.move.applyBundle({ ...bundle, files: [], sessions: [] }, bundle.secrets.map((s) => s.name))
      await this.#update(q.id, { state: "secrets in" })
      await this.#record("transfer_secrets_applied", { id: q.id, from: q.fromLabel, secrets: done.secrets }, `Secrets from ${q.fromLabel} were sealed again for this computer.`)
      this.#d.tell?.("Secrets brought in", `From ${q.fromLabel}: ${done.secrets.join(", ") || "none"}.`)
      return { applied: 0, proposed: 0, secrets: done.secrets }
    }

    const { auto, proposal } = this.split(bundle)
    const done = await this.#d.move.applyBundle({ ...bundle, files: auto, secrets: [] }, [])
    if (proposal.length) await this.#propose(q.id, q.fromLabel, proposal)
    // From a computer kept in step: what came is remembered as it is here now, so it is not sent straight back.
    if (q.from) await this.#d.received?.(q.from, bundle.files.map((f) => ({ area: f.area, rel: f.rel }))).catch(() => undefined)
    await this.#update(q.id, { state: proposal.length ? "in, some waiting for you" : "in" })
    await this.#record("transfer_applied", { id: q.id, from: q.fromLabel, files: done.files, proposed: proposal.length }, `${done.files} file(s) from ${q.fromLabel} were brought in${proposal.length ? `; ${proposal.length} wait for you in Settings, System` : ""}.`)
    this.#d.tell?.("Brought in from " + q.fromLabel, `${done.files} file(s) in.${proposal.length ? " Some wait for you in Settings, System: MCP servers, skills or settings to accept." : ""} Restart Codehouse to take the settings and sessions in.`)
    return { applied: done.files, proposed: proposal.length, secrets: [] }
  }

  /** What applies by itself and what waits: MCP servers, skills, settings that could loosen and rules that could allow more wait. */
  split(bundle: MoveBundle): { auto: MovedFile[]; proposal: Proposal["items"] } {
    const auto: MovedFile[] = []
    const items = new Map<Kind, { kind: Kind; what: string; files: MovedFile[] }>()
    const wait = (kind: Kind, what: string, f: MovedFile) => {
      const it = items.get(kind) ?? { kind, what, files: [] }
      it.files.push(f)
      items.set(kind, it)
    }
    for (const f of bundle.files) {
      const kind = kindOf(f)
      if (!kind) continue
      if (PROPOSAL_KINDS.has(kind)) wait(kind, kind === "mcp" ? "MCP servers" : "Skills", f)
      else if (kind === "settings" && f.rel === "config.json") {
        let local: Record<string, unknown> = {}
        try {
          local = JSON.parse(fs.readFileSync(path.join(this.#d.dataDir, "config.json"), "utf8")) as Record<string, unknown>
        } catch {
          local = {}
        }
        let incoming: Record<string, unknown>
        try {
          incoming = JSON.parse(Buffer.from(f.b64, "base64").toString("utf8")) as Record<string, unknown>
        } catch {
          continue
        }
        const merged = { ...f, b64: Buffer.from(JSON.stringify(mergeSettings(local, incoming), null, 2)).toString("base64") }
        const loosen = settingsLoosen(local, incoming)
        if (loosen.length) wait("settings", `Settings that could loosen safety or send to a new place: ${loosen.join(", ")}`, merged)
        else auto.push(merged)
      } else if (kind === "rules") {
        if (f.area === "rules" && f.rel === "rules.user.yaml" && rulesOnlyTighten(this.#d.readRules?.(), Buffer.from(f.b64, "base64").toString("utf8"))) auto.push(f)
        else wait("rules", "Rules that could allow more", f)
      } else auto.push(f)
    }
    return { auto, proposal: [...items.values()] }
  }

  async #propose(id: string, from: string, items: Proposal["items"]): Promise<void> {
    const p: Proposal = { id, from, at: new Date().toISOString(), items }
    fs.mkdirSync(this.#proposalDir, { recursive: true })
    await writeFileAtomic(path.join(this.#proposalDir, `${id}.sealed`), await this.#d.seal(Buffer.from(JSON.stringify(p))))
  }

  /** What waits for you, without the files. */
  async proposals(): Promise<Array<{ id: string; from: string; at: string; items: Array<{ kind: Kind; what: string; files: string[] }> }>> {
    let names: string[] = []
    try {
      names = fs.readdirSync(this.#proposalDir).filter((n) => n.endsWith(".sealed"))
    } catch {
      return []
    }
    const out = []
    for (const n of names) {
      try {
        const p = JSON.parse((await this.#d.open(fs.readFileSync(path.join(this.#proposalDir, n)))).toString("utf8")) as Proposal
        out.push({ id: p.id, from: p.from, at: p.at, items: p.items.map((i) => ({ kind: i.kind, what: i.what, files: i.files.map((f) => `${f.area}/${f.rel}`) })) })
      } catch {
        /* one that cannot be opened here is left */
      }
    }
    return out
  }

  /** Accept a proposal (all of it, or the kinds named), at the desktop. */
  async accept(id: string, kinds?: Kind[]): Promise<{ files: number; failed: string[] }> {
    const file = path.join(this.#proposalDir, `${id.replace(/[^A-Za-z0-9_-]/g, "")}.sealed`)
    if (!fs.existsSync(file)) throw new Error("Nothing waits with that name.")
    const p = JSON.parse((await this.#d.open(fs.readFileSync(file))).toString("utf8")) as Proposal
    const take = p.items.filter((i) => !kinds || kinds.includes(i.kind))
    const done = await this.#d.move.applyBundle({ v: 1, from: p.from, at: p.at, files: take.flatMap((i) => i.files), sessions: [], secrets: [], skipped: [] }, [])
    const left = p.items.filter((i) => !take.includes(i))
    if (left.length) await writeFileAtomic(file, await this.#d.seal(Buffer.from(JSON.stringify({ ...p, items: left }))))
    else fs.rmSync(file, { force: true })
    await this.#record("transfer_proposal_accepted", { id, from: p.from, kinds: take.map((i) => i.kind), files: done.files }, `You accepted ${take.map((i) => i.what).join("; ")} from ${p.from}.`)
    return { files: done.files, failed: done.failed }
  }

  async discard(id: string): Promise<void> {
    fs.rmSync(path.join(this.#proposalDir, `${id.replace(/[^A-Za-z0-9_-]/g, "")}.sealed`), { force: true })
    await this.#record("transfer_proposal_discarded", { id }, "You discarded what waited from another computer.")
  }

  list(): Record_[] {
    return this.#records()
  }

  async #record(event: string, input: Record<string, unknown>, reason: string): Promise<void> {
    await this.#d.audit
      .record({ session: "desktop", event, channel: "desktop", tool: "transfer", input, verdict: { outcome: "allow", ruleId: "transfer", reason, risk: 0, decidedBy: "rules", policyHash: "" }, latencyMs: 0 })
      .catch(() => undefined)
    this.#d.log(`transfer: ${reason}`)
  }
}
