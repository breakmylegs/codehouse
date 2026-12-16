/**
 * ADR 0090 (owner, 15 Dec): Bring in from another computer, through CNW. Each paired computer gives CNW its encryption
 * key's public half (signed with its paired key). A transfer is started by the receiving computer (signed) or by an
 * owner on CNW's page; CNW asks the source computer to serve (through its connection, as an API call), and when the
 * source says its sealed parts are in the move box, asks the receiving computer to collect. CNW never holds a key that
 * opens a transfer: the parts are sealed to the receiving computer's key, which CNW vouches for, with a 6-character
 * check both computers and this page show. Secrets wait for an Allow on the source computer.
 */
import crypto from "node:crypto"
import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { verifyChallenge, type Computer } from "./pairing.js"
import { JsonStore } from "./store.js"

export const TRANSFER_KINDS = ["settings", "rules", "prompts", "projects", "memory", "skills", "mcp", "sessions"] as const
const SKEW_MS = 5 * 60_000

/** The text a signed /agent call is signed over; the same as Codehouse's agentSignText. */
export function agentSignText(route: string, r: { computer: string; at: number; nonce: string; payload: string }): string {
  return `cnw-agent:1|${route}|${r.computer}|${r.at}|${r.nonce}|${crypto.createHash("sha256").update(r.payload).digest("hex")}`
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
/** The same check Codehouse shows: from the receiving key and the transfer. */
export function matchCheck(toPublic: string, id: string): string {
  const h = crypto.createHash("sha256").update(`${toPublic}|${id}`).digest()
  return [...h.subarray(0, 6)].map((b) => ALPHABET[b & 31]).join("")
}

export interface Transfer {
  id: string
  from: string
  to: string
  kinds: string[]
  secrets: boolean
  check: string
  by: string
  at: string
  state: string
  error?: string
}

export interface TransferDeps {
  dataDir: string
  computers: () => Array<Computer & { encKey?: string }>
  setEncKey: (id: string, key: string) => void
  online: (id: string) => boolean
  http: (computerId: string, req: { method: string; path: string; body?: string; user: string; signedIn: boolean }) => Promise<{ status: number; body: Buffer }>
  record: (user: string, action: string, detail: string) => void
  now?: () => number
}

const Signed = z.object({ computer: z.string().max(100), at: z.number().int(), nonce: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/), payload: z.string().max(8192), sig: z.string().max(200) })

/** ADR 0090, second step: two computers kept in step, and what. */
export interface Pair {
  a: string
  b: string
  kinds: string[]
  by: string
  at: string
}

export function registerTransferRoutes(
  app: FastifyInstance,
  d: TransferDeps,
): {
  start: (t: { from: string; to: string; kinds: string[]; secrets: boolean; by: string }) => Promise<Transfer>
  list: () => Transfer[]
  pairs: () => Pair[]
  setPair: (a: string, b: string, kinds: string[], on: boolean, by: string) => void
} {
  const store = new JsonStore<{ transfers: Transfer[] }>(d.dataDir, "transfers", () => ({ transfers: [] }))
  const pairStore = new JsonStore<{ pairs: Pair[] }>(d.dataDir, "in-step", () => ({ pairs: [] }))
  const pairOf = (x: string, y: string) => pairStore.read().pairs.find((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x))
  /** Keeps two paired computers in step (the kinds), or stops. */
  function setPair(a: string, b: string, kinds: string[], on: boolean, by: string): void {
    const ca = d.computers().find((c) => c.id === a)
    const cb = d.computers().find((c) => c.id === b)
    if (!ca || !cb || a === b) throw new Error("Choose two different computers paired with this Neighbourhood Watch.")
    const k = kinds.filter((x) => (TRANSFER_KINDS as readonly string[]).includes(x))
    if (on && !k.length) throw new Error("Choose what to keep in step.")
    pairStore.update((f) => ({ pairs: [...f.pairs.filter((p) => !((p.a === a && p.b === b) || (p.a === b && p.b === a))), ...(on ? [{ a, b, kinds: k, by, at: new Date(now()).toISOString() }] : [])] }))
    d.record(by, on ? "in_step_on" : "in_step_off", on ? `${ca.label} and ${cb.label} kept in step: ${k.join(", ")}` : `${ca.label} and ${cb.label} no longer kept in step`)
  }
  const now = () => (d.now ?? Date.now)()
  const seen = new Map<string, number>()
  const label = (id: string) => d.computers().find((c) => c.id === id)?.label ?? id
  const save = (t: Transfer) => store.update((f) => ({ transfers: [t, ...f.transfers.filter((x) => x.id !== t.id)].slice(0, 100) }))
  const get = (id: string) => store.read().transfers.find((t) => t.id === id)

  /** A signed /agent call: the computer, or undefined (answered already). */
  const verify = (route: string, body: unknown): { computer: Computer & { encKey?: string }; payload: Record<string, unknown> } | { error: string; status: number } => {
    const b = Signed.safeParse(body)
    if (!b.success) return { error: "That is not a signed request.", status: 422 }
    const r = b.data
    const computer = d.computers().find((c) => c.id === r.computer)
    if (!computer || !verifyChallenge(computer, agentSignText(route, r), r.sig)) return { error: "Not signed by a paired computer.", status: 403 }
    const t = now()
    if (Math.abs(t - r.at) > SKEW_MS) return { error: "This computer's clock is too far from Neighbourhood Watch's.", status: 403 }
    for (const [n, at] of seen) if (t - at > 2 * SKEW_MS) seen.delete(n)
    if (seen.has(r.nonce)) return { error: "That request was already used.", status: 403 }
    seen.set(r.nonce, t)
    try {
      const payload = JSON.parse(r.payload) as unknown
      return { computer, payload: payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {} }
    } catch {
      return { error: "That is not a signed request.", status: 422 }
    }
  }

  const call = async (computerId: string, pathname: string, body: unknown) => {
    const r = await d.http(computerId, { method: "POST", path: pathname, body: JSON.stringify(body), user: "Neighbourhood Watch transfer", signedIn: true })
    let json: Record<string, unknown> = {}
    try {
      json = JSON.parse(r.body.toString("utf8")) as Record<string, unknown>
    } catch {
      json = {}
    }
    return { status: r.status, json }
  }

  /** Starts a transfer: both paired, the receiving one with a key, the source connected; the source is asked to serve. */
  async function start(o: { from: string; to: string; kinds: string[]; secrets: boolean; by: string }): Promise<Transfer> {
    const from = d.computers().find((c) => c.id === o.from)
    const to = d.computers().find((c) => c.id === o.to)
    if (!from || !to) throw new Error("Both computers must be paired with this Neighbourhood Watch.")
    if (from.id === to.id) throw new Error("Choose two different computers.")
    if (!to.encKey) throw new Error(`${to.label} has no key here yet: open Codehouse there (2.0.831 or later) once, then try again.`)
    if (!d.online(from.id)) throw new Error(`${from.label} is not connected. Open Codehouse there, then try again.`)
    const kinds = o.kinds.filter((k) => (TRANSFER_KINDS as readonly string[]).includes(k))
    if (!kinds.length && !o.secrets) throw new Error("Choose something to bring over.")
    const id = crypto.randomBytes(16).toString("base64url")
    const t: Transfer = { id, from: from.id, to: to.id, kinds, secrets: o.secrets, check: matchCheck(to.encKey, id), by: o.by, at: new Date(now()).toISOString(), state: "asking the source" }
    save(t)
    d.record(o.by, "transfer_started", `${from.label} to ${to.label}: ${kinds.join(", ")}${o.secrets ? ", and secrets if allowed on " + from.label : ""} (check ${t.check})`)
    const r = await call(from.id, "/api/transfer/serve", { id, to: to.id, toLabel: to.label, toKey: to.encKey, kinds, secrets: o.secrets, check: t.check }).catch((e: Error) => ({ status: 502, json: { error: e.message } }))
    const next = r.status === 200 ? { ...t, state: "being sent" } : { ...t, state: "failed", error: String(r.json.error ?? `${from.label} answered ${r.status}`) }
    save(next)
    return next
  }

  // A computer's encryption key's public half, signed with its paired key.
  app.post("/agent/enc-key", async (req, reply) => {
    const v = verify("/agent/enc-key", req.body)
    if ("error" in v) return reply.code(v.status).send({ error: v.error })
    const key = String(v.payload.publicKey ?? "")
    try {
      const k = crypto.createPublicKey({ key: Buffer.from(key, "base64url"), format: "der", type: "spki" })
      if (k.asymmetricKeyType !== "x25519") throw new Error("not x25519")
    } catch {
      return reply.code(422).send({ error: "That is not an encryption key." })
    }
    if (v.computer.encKey !== key) {
      d.setEncKey(v.computer.id, key)
      d.record(v.computer.label, "enc_key", "this computer's encryption key for transfers was set")
    }
    return { ok: true }
  })

  // The other computers paired here, for a computer's desktop to choose from.
  app.post("/agent/peers", async (req, reply) => {
    const v = verify("/agent/peers", req.body)
    if ("error" in v) return reply.code(v.status).send({ error: v.error })
    return { computers: d.computers().filter((c) => c.id !== v.computer.id).map((c) => ({ id: c.id, label: c.label, online: d.online(c.id), hasKey: Boolean(c.encKey), ...(pairOf(v.computer.id, c.id) ? { inStep: pairOf(v.computer.id, c.id)!.kinds } : {}) })) }
  })

  // The receiving computer asks for a transfer from another.
  app.post("/agent/transfer", async (req, reply) => {
    const v = verify("/agent/transfer", req.body)
    if ("error" in v) return reply.code(v.status).send({ error: v.error })
    try {
      const t = await start({ from: String(v.payload.from ?? ""), to: v.computer.id, kinds: Array.isArray(v.payload.kinds) ? v.payload.kinds.map(String) : [], secrets: v.payload.secrets === true, by: v.computer.label })
      if (t.state === "failed") return reply.code(409).send({ error: t.error })
      return { id: t.id, check: t.check, fromLabel: label(t.from) }
    } catch (e) {
      return reply.code(409).send({ error: (e as Error).message })
    }
  })

  // A computer keeps itself in step with another, or stops (from its desktop).
  app.post("/agent/in-step", async (req, reply) => {
    const v = verify("/agent/in-step", req.body)
    if ("error" in v) return reply.code(v.status).send({ error: v.error })
    try {
      setPair(v.computer.id, String(v.payload.peer ?? ""), Array.isArray(v.payload.kinds) ? v.payload.kinds.map(String) : [], v.payload.on === true, v.computer.label)
      return { ok: true }
    } catch (e) {
      return reply.code(409).send({ error: (e as Error).message })
    }
  })

  // A computer kept in step sends the other what changed: only between a pair, with the receiving key and a check.
  app.post("/agent/transfer-push", async (req, reply) => {
    const v = verify("/agent/transfer-push", req.body)
    if ("error" in v) return reply.code(v.status).send({ error: v.error })
    const to = d.computers().find((c) => c.id === String(v.payload.to ?? ""))
    const pair = to ? pairOf(v.computer.id, to.id) : undefined
    if (!to || !pair) return reply.code(403).send({ error: "These two computers are not kept in step." })
    if (!to.encKey) return reply.code(409).send({ error: `${to.label} has no key here yet.` })
    const id = crypto.randomBytes(16).toString("base64url")
    const t: Transfer = { id, from: v.computer.id, to: to.id, kinds: pair.kinds, secrets: false, check: matchCheck(to.encKey, id), by: "kept in step", at: new Date(now()).toISOString(), state: "being sent" }
    save(t)
    return { id, toKey: to.encKey, toLabel: to.label, check: t.check }
  })

  // The source says a sealed set is in the move box (or that secrets were not allowed); the receiving one is told.
  app.post("/agent/transfer-ready", async (req, reply) => {
    const v = verify("/agent/transfer-ready", req.body)
    if ("error" in v) return reply.code(v.status).send({ error: v.error })
    const t = get(String(v.payload.id ?? ""))
    if (!t || t.from !== v.computer.id) return reply.code(404).send({ error: "No such transfer from this computer." })
    const set = v.payload.set === "s" ? "s" : "a"
    if (v.payload.refused === true) {
      save({ ...t, state: `${t.state}; secrets not allowed on ${label(t.from)}` })
      d.record(label(t.from), "transfer_secrets_refused", `secrets for ${label(t.to)} were not allowed`)
      return { ok: true }
    }
    d.record(label(t.from), "transfer_ready", `${set === "s" ? "secrets" : t.kinds.join(", ")} for ${label(t.to)} ready (sealed; this server cannot read them)`)
    // Answered at once; the receiving computer is told in the background. It may be busy taking in a large first set,
    // and the source must not wait on it (owner, 16 Dec: the secrets' ready timed out on the source after an Allow).
    void call(t.to, "/api/transfer/collect", { id: t.id, set, eph: String(v.payload.eph ?? ""), parts: Number(v.payload.parts ?? 0), fromLabel: label(t.from), check: t.check, ...(t.by === "kept in step" ? { from: t.from } : {}) })
      .catch((e: Error) => ({ status: 502, json: { error: e.message } as Record<string, unknown> }))
      .then((r) => {
        const now = get(t.id) ?? t
        save({ ...now, state: r.status === 200 ? (set === "s" ? "secrets delivered" : "delivered") : `waiting for ${label(t.to)} to collect`, ...(r.status === 200 ? {} : { error: String(r.json.error ?? r.status) }) })
      })
    return { ok: true }
  })

  return { start, list: () => store.read().transfers, pairs: () => pairStore.read().pairs, setPair }
}
