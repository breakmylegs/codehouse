import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { FastifyInstance } from "fastify"
import { z } from "zod"
import type { HostAudit } from "../hostaudit.js"
import type { RemoteVia } from "../server.js"
import { syncSignText } from "../sync/sync-core.js"
import { moveSignText } from "../move/move-core.js"

/** ADR 0090: the text a signed /agent call is signed over; the same as CNW's agentSignText. */
export function agentSignText(route: string, r: { computer: string; at: number; nonce: string; payload: string }): string {
  return `cnw-agent:1|${route}|${r.computer}|${r.at}|${r.nonce}|${crypto.createHash("sha256").update(r.payload).digest("hex")}`
}
import { CnwConnector, type ConnectorOptions, type VirtualSocket } from "./connector.js"
import { checkUrl, pair, pinnedPost, verifiedPost, type Pairing } from "./pairing.js"
import { checkRootPem, grouped, pemSha256, trustFor, type Trust } from "./trust.js"

/**
 * O41: Neighbourhood Watch in Codehouse: the pairing kept in the data folder (the address, this computer's id and the
 * pinned certificate), the private key sealed for this Windows user, and the connector, started when paired and on.
 * Pairing, turning it on or off, and unpairing are recorded, from the desktop only (the admin API).
 */
interface Saved extends Pairing {
  on: boolean
}

/** A trust as kept, checked; undefined for anything else (a file from a newer version keeps it, an older drops it). */
function readTrust(v: unknown): Trust | undefined {
  const t = v as Partial<{ kind: string; pem: string; sha256: string }> | undefined
  if (t?.kind === "public") return { kind: "public" }
  if (t?.kind === "root" && typeof t.pem === "string") {
    const pem = checkRootPem(t.pem)
    return typeof pem === "string" ? { kind: "root", pem, sha256: pemSha256(pem) } : undefined
  }
  return undefined
}

export interface CnwDeps {
  dataDir: string
  version: string
  audit: Pick<HostAudit, "record">
  /** DPAPI on Windows (the Mac's Keychain on a Mac): seals and opens the private key for this user. */
  seal: (plain: Buffer) => Promise<Buffer>
  open: (sealed: Buffer) => Promise<Buffer>
  log: (line: string) => void
  /** For tests. */
  trustFor?: (u: URL) => Promise<Trust | undefined>
  /** For tests: how a sync request is posted. */
  post?: (u: URL, body: unknown) => Promise<{ status: number; json: Record<string, unknown> }>
  /** For tests: the waits between tries at opening the key, and between rounds of tries. */
  openWaitsMs?: readonly number[]
  openRetryMs?: number
}

/** Tries at opening the sealed key straight after a start, when Windows' data protection is often slow to answer. */
const OPEN_WAITS_MS = [1_000, 3_000, 10_000]
/** After those, the key is tried again this often, for as long as the pairing is there and on. */
const OPEN_RETRY_MS = 2 * 60_000

export class CnwService {
  readonly #d: CnwDeps
  #attach: ((s: VirtualSocket, via: RemoteVia) => void) | undefined
  #localHttp: ConnectorOptions["localHttp"]
  #conn: CnwConnector | undefined
  #retry: NodeJS.Timeout | undefined
  #gen = 0

  constructor(d: CnwDeps) {
    this.#d = d
  }

  get #file() {
    return path.join(this.#d.dataDir, "neighbourhood-watch.json")
  }
  get #keyFile() {
    return path.join(this.#d.dataDir, "neighbourhood-watch.key")
  }

  saved(): Saved | undefined {
    try {
      const v = JSON.parse(fs.readFileSync(this.#file, "utf8")) as Partial<Saved>
      return typeof v.url === "string" && typeof v.computerId === "string" && typeof v.certSha256 === "string"
        ? (() => {
            const trust = readTrust(v.trust)
            return { url: v.url, computerId: v.computerId, certSha256: v.certSha256, ...(trust ? { trust } : {}), on: v.on !== false }
          })()
        : undefined
    } catch {
      return undefined
    }
  }

  #save(s: Saved | undefined): void {
    if (!s) return void fs.rmSync(this.#file, { force: true })
    const tmp = `${this.#file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(s, null, 2))
    fs.renameSync(tmp, this.#file)
  }

  status(): { paired: boolean; on: boolean; url?: string; state: CnwConnector["status"]; refusal?: "removed" | "certificate"; needsUpdate?: "cnw" | "codehouse"; trust?: Trust["kind"]; root?: string } {
    const s = this.saved()
    const refusal = this.#conn?.status === "refused" ? this.#conn.refusal : undefined
    const needsUpdate = this.#conn?.status === "connected" ? this.#conn.needsUpdate : undefined
    const trust = s?.trust ?? (s ? ({ kind: "leaf", sha256: s.certSha256 } as const) : undefined)
    return {
      paired: Boolean(s),
      on: s?.on ?? false,
      ...(s ? { url: s.url } : {}),
      state: this.#conn?.status ?? "off",
      ...(refusal ? { refusal } : {}),
      ...(needsUpdate ? { needsUpdate } : {}),
      ...(trust ? { trust: trust.kind } : {}),
      ...(trust?.kind === "root" ? { root: grouped(trust.sha256) } : {}),
    }
  }

  /**
   * ADR 0020: what "Trust CNW's certificate again" would trust, looked at now: CNW's root as it gives it, checked
   * against its own certificate (chain and address), with its fingerprint for you to compare with CNW's Server page.
   * Nothing is kept until you confirm that fingerprint.
   */
  async candidate(): Promise<{ kind: Trust["kind"]; root?: string }> {
    const s = this.saved()
    if (!s) throw new Error("This computer is not paired with Neighbourhood Watch.")
    const t = await (this.#d.trustFor ?? trustFor)(checkUrl(s.url))
    if (!t) throw new Error("This Neighbourhood Watch gives no root certificate. Update it, or pair again.")
    return { kind: t.kind, ...(t.kind === "root" ? { root: grouped(t.sha256) } : {}) }
  }

  /** Trusts CNW's certificate again, keeping this computer's id and key, once you confirm the fingerprint you saw. */
  async trustAgain(fingerprint: string): Promise<void> {
    const s = this.saved()
    if (!s) throw new Error("This computer is not paired with Neighbourhood Watch.")
    const t = await (this.#d.trustFor ?? trustFor)(checkUrl(s.url))
    if (!t) throw new Error("This Neighbourhood Watch gives no root certificate. Update it, or pair again.")
    const seen = t.kind === "root" ? grouped(t.sha256) : "public"
    if (fingerprint.replace(/\s+/g, "").toUpperCase() !== seen.replace(/\s+/g, "").toUpperCase())
      throw new Error("CNW's certificate is not the one you confirmed, so nothing changed. Look again.")
    const next: Saved = { ...s, trust: t }
    this.#save(next)
    await this.#record("cnw_trusted_again", { url: s.url, computer: s.computerId, trust: t.kind, ...(t.kind === "root" ? { root: t.sha256 } : {}) }, "Neighbourhood Watch's certificate was trusted again from the desktop.")
    if (next.on) await this.#connect(next)
  }

  /** Called once the Host's server is up: CNW's commands join it as clients. */
  async start(attach: (s: VirtualSocket, via: RemoteVia) => void, localHttp?: NonNullable<ConnectorOptions["localHttp"]>): Promise<void> {
    this.#attach = attach
    this.#localHttp = localHttp
    const s = this.saved()
    if (s?.on) await this.#connect(s)
  }

  /**
   * Owner, 30 Dec: "the 2nd time in 24 hours that CNW pairing has stopped working". Each Host start after an update
   * logged "this computer's key could not be opened": Windows' data protection did not answer on a busy computer, and
   * one failure left Codehouse off CNW until it was paired again. The key is tried again a few times, then every two
   * minutes while the pairing is there and on; nothing about the pairing is changed or dropped meanwhile.
   */
  async #openKey(gen: number): Promise<Buffer | undefined> {
    const waits = this.#d.openWaitsMs ?? OPEN_WAITS_MS
    for (let i = 0; ; i++) {
      if (gen !== this.#gen) return undefined
      try {
        return await this.#d.open(fs.readFileSync(this.#keyFile))
      } catch (e) {
        if (i >= waits.length) {
          this.#d.log(`neighbourhood watch: this computer's key could not be opened (${(e as Error).message}); trying again`)
          return undefined
        }
        await new Promise((r) => setTimeout(r, waits[i]))
      }
    }
  }

  /**
   * REV-015 M2 (QA-006, 30 Dec): every connect, turning off, unpairing and stopping starts a new generation. A connect
   * that finds the generation changed after any wait gives up, so only the newest can make a connection, and turning
   * off or unpairing during a slow key open or a retry wait leaves nothing connected that cannot be stopped.
   */
  #cancel(): number {
    if (this.#retry) clearTimeout(this.#retry)
    this.#retry = undefined
    this.#conn?.stop()
    this.#conn = undefined
    return ++this.#gen
  }

  /** The pairing is still this one, still there and still on. */
  #still(s: Saved): Saved | undefined {
    const now = this.saved()
    return now?.on && now.computerId === s.computerId && fs.existsSync(this.#keyFile) ? now : undefined
  }

  async #connect(s: Saved): Promise<void> {
    const gen = this.#cancel()
    if (!this.#attach) return
    const key = await this.#openKey(gen)
    // Checked again after the wait: a newer connect, turning off or unpairing wins.
    if (gen !== this.#gen || !this.#still(s)) return
    if (!key) {
      this.#retry = setTimeout(() => {
        this.#retry = undefined
        const now = gen === this.#gen ? this.#still(s) : undefined
        if (now) void this.#connect(now).catch(() => undefined)
      }, this.#d.openRetryMs ?? OPEN_RETRY_MS)
      this.#retry.unref?.()
      return
    }
    this.#conn = new CnwConnector({
      url: s.url,
      computerId: s.computerId,
      privateKey: key,
      certSha256: s.certSha256,
      ...(s.trust ? { trust: s.trust } : {}),
      version: this.#d.version,
      attach: this.#attach,
      // O56 (30 Nov): the API tunnel, answered by this computer's own server (declared in O41, never passed until now).
      ...(this.#localHttp ? { localHttp: this.#localHttp } : {}),
      log: this.#d.log,
    })
    // ADR 0020: a leaf-pinned pairing moved to CNW's root by itself: kept, and recorded.
    this.#conn.on("trust", (t: Trust) => {
      const now = this.saved()
      if (!now || now.computerId !== s.computerId) return
      this.#save({ ...now, trust: t })
      void this.#record("cnw_trust_moved", { url: now.url, computer: now.computerId, trust: t.kind, ...(t.kind === "root" ? { root: t.sha256 } : {}) }, "Neighbourhood Watch's pairing moved from its certificate to its root certificate, while the certificate still matched.")
    })
    this.#conn.start()
  }

  #record(event: string, input: Record<string, unknown>, reason: string) {
    return this.#d.audit.record({
      session: "desktop",
      event,
      channel: "desktop",
      tool: "neighbourhood-watch",
      input,
      verdict: { outcome: "allow", ruleId: event.replace(/_/g, "-"), reason, risk: 0, decidedBy: "human-desktop", policyHash: "" },
      latencyMs: 0,
    })
  }

  /**
   * O64: this machine's identity for CNW, a random id made once and kept in the data folder (not a secret, and nothing
   * about the computer), so each new pairing of this computer carries the same one.
   */
  machineId(): string {
    const file = path.join(this.#d.dataDir, "machine-id")
    try {
      const v = fs.readFileSync(file, "utf8").trim()
      if (/^[A-Za-z0-9_-]{8,64}$/.test(v)) return v
    } catch {
      // none yet
    }
    const id = crypto.randomBytes(18).toString("base64url")
    fs.mkdirSync(this.#d.dataDir, { recursive: true })
    fs.writeFileSync(file, id)
    return id
  }

  async pair(url: string, code: string, label: string): Promise<void> {
    let sealedKey: Buffer | undefined
    // 30 Dec: a pairing at 08:04 saved a key that never opened, on this or any later start (Windows' data protection
    // opens other things fine). The sealed key is opened again before anything is kept, and must give back what was
    // sealed, so a pairing that would not work fails now, with nothing saved, instead of later.
    const seal = async (k: Buffer) => {
      const sealed = await this.#d.seal(k)
      const back = sealed.length ? await this.#d.open(sealed).catch(() => undefined) : undefined
      if (!back || !Buffer.from(back).equals(Buffer.from(k)))
        throw new Error("This computer's key could not be sealed so it opens again. Nothing was paired; try again.")
      sealedKey = sealed
    }
    const p = await pair(url, code, label, { seal, machine: this.machineId() })
    fs.mkdirSync(this.#d.dataDir, { recursive: true })
    fs.writeFileSync(this.#keyFile, sealedKey!, { mode: 0o600 })
    this.#save({ ...p, on: true })
    await this.#record("cnw_paired", { url: p.url, computer: p.computerId }, "This computer was paired with Neighbourhood Watch from the desktop.")
    await this.#connect({ ...p, on: true })
  }

  async setOn(on: boolean): Promise<void> {
    const s = this.saved()
    if (!s) throw new Error("This computer is not paired with Neighbourhood Watch.")
    this.#save({ ...s, on })
    await this.#record(on ? "cnw_on" : "cnw_off", { url: s.url }, `Neighbourhood Watch was turned ${on ? "on" : "off"} from the desktop.`)
    if (on) await this.#connect({ ...s, on })
    else this.#cancel()
  }

  async unpair(): Promise<void> {
    const s = this.saved()
    this.#cancel()
    this.#save(undefined)
    fs.rmSync(this.#keyFile, { force: true })
    if (s) await this.#record("cnw_unpaired", { url: s.url }, "This computer was unpaired from Neighbourhood Watch from the desktop.")
  }

  stop(): void {
    this.#cancel()
  }

  /**
   * E-003 (ADR 0040): one request to CNW's sync box, signed with this computer's paired key over its time, a fresh
   * nonce, the operation, the kind and the blob's hash, over the same verified connection as pairing. The label is the
   * one this computer was paired under, for "from" in what the other computer is shown.
   */
  async sync(op: "put" | "get", kind: string, blob?: string): Promise<{ status: number; json: Record<string, unknown> }> {
    const s = this.saved()
    if (!s) throw new Error("This computer is not paired with Neighbourhood Watch.")
    if (!s.on) throw new Error("Neighbourhood Watch is turned off on this computer.")
    const key = crypto.createPrivateKey({ key: await this.#d.open(fs.readFileSync(this.#keyFile)), format: "der", type: "pkcs8" })
    const r = { computer: s.computerId, at: Date.now(), nonce: crypto.randomBytes(18).toString("base64url"), op, kind, ...(blob !== undefined ? { blob } : {}) }
    const sig = crypto.sign(null, Buffer.from(syncSignText(r)), key).toString("base64url")
    const url = new URL("/agent/sync", checkUrl(s.url))
    return await (this.#d.post ?? ((u, b) => (s.trust ? verifiedPost(u, b, s.trust) : pinnedPost(u, b, s.certSha256))))(url, { ...r, sig })
  }

  /**
   * ADR 0090: a signed call to one of CNW's /agent routes, with its content as a JSON string: signed with this computer's
   * paired key over the route, the computer, the time, a single-use nonce and the content's hash (agentSignText).
   */
  async agent(route: string, payload: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
    const s = this.saved()
    if (!s) throw new Error("This computer is not paired with Neighbourhood Watch.")
    if (!s.on) throw new Error("Neighbourhood Watch is turned off on this computer.")
    const key = crypto.createPrivateKey({ key: await this.#d.open(fs.readFileSync(this.#keyFile)), format: "der", type: "pkcs8" })
    const r = { computer: s.computerId, at: Date.now(), nonce: crypto.randomBytes(18).toString("base64url"), payload: JSON.stringify(payload) }
    const sig = crypto.sign(null, Buffer.from(agentSignText(route, r)), key).toString("base64url")
    const url = new URL(route, checkUrl(s.url))
    return await (this.#d.post ?? ((u, b) => (s.trust ? verifiedPost(u, b, s.trust) : pinnedPost(u, b, s.certSha256))))(url, { ...r, sig })
  }

  /** This computer's id in Neighbourhood Watch, when paired. */
  computerId(): string | undefined {
    return this.saved()?.computerId
  }

  /** ADR 0089: one part of a move in CNW's move box, signed with this computer's paired key as sync requests are. */
  async move(op: "put" | "get" | "delete", id: string, part: number, extra: { blob?: string; of?: number } = {}): Promise<{ status: number; json: Record<string, unknown> }> {
    const s = this.saved()
    if (!s) throw new Error("This computer is not paired with Neighbourhood Watch.")
    if (!s.on) throw new Error("Neighbourhood Watch is turned off on this computer.")
    const key = crypto.createPrivateKey({ key: await this.#d.open(fs.readFileSync(this.#keyFile)), format: "der", type: "pkcs8" })
    const r = { computer: s.computerId, at: Date.now(), nonce: crypto.randomBytes(18).toString("base64url"), op, id, part, ...(extra.of !== undefined ? { of: extra.of } : {}), ...(extra.blob !== undefined ? { blob: extra.blob } : {}) }
    const sig = crypto.sign(null, Buffer.from(moveSignText(r)), key).toString("base64url")
    const url = new URL("/agent/move", checkUrl(s.url))
    return await (this.#d.post ?? ((u, b) => (s.trust ? verifiedPost(u, b, s.trust) : pinnedPost(u, b, s.certSha256))))(url, { ...r, sig })
  }
}

/** GET /api/cnw, POST /api/cnw/pair, POST /api/cnw/on, DELETE /api/cnw: the desktop's Settings, Neighbourhood Watch. */
export function registerCnwRoutes(app: FastifyInstance, cnw: CnwService): void {
  app.get("/api/cnw", async () => cnw.status())
  app.post("/api/cnw/pair", async (req, reply) => {
    const b = z.object({ url: z.string().max(300), code: z.string().max(20), label: z.string().max(60).optional() }).safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "Neighbourhood Watch's address and the code it shows." })
    try {
      await cnw.pair(b.data.url, b.data.code, b.data.label ?? "")
      return cnw.status()
    } catch (e) {
      return reply.code(409).send({ error: (e as Error).message })
    }
  })
  app.post("/api/cnw/on", async (req, reply) => {
    try {
      await cnw.setOn((req.body as { on?: unknown })?.on === true)
      return cnw.status()
    } catch (e) {
      return reply.code(409).send({ error: (e as Error).message })
    }
  })
  // ADR 0020: Trust CNW's certificate again, in two steps: look (its root's fingerprint), then confirm it.
  app.get("/api/cnw/trust-again", async (_req, reply) => {
    try {
      return await cnw.candidate()
    } catch (e) {
      return reply.code(409).send({ error: (e as Error).message })
    }
  })
  app.post("/api/cnw/trust-again", async (req, reply) => {
    const b = z.object({ fingerprint: z.string().min(1).max(200) }).safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "Confirm the fingerprint you were shown." })
    try {
      await cnw.trustAgain(b.data.fingerprint)
      return cnw.status()
    } catch (e) {
      return reply.code(409).send({ error: (e as Error).message })
    }
  })
  app.delete("/api/cnw", async () => {
    await cnw.unpair()
    return cnw.status()
  })
}
