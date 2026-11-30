/**
 * E-003 (ADR 0040): the computers' sync box. Each paired computer may put and get one sealed blob per kind (only
 * "rules" for now). The blob is end to end encrypted with a key from the owner's sync passphrase, which never reaches
 * this server: CNW keeps ciphertext, who put it and a sequence number, nothing else. Each request is signed with the
 * computer's paired Ed25519 key over its time, a single-use nonce, the operation, the kind and the blob's hash, so
 * nobody without a paired computer's key can read the box's state or write to it, and a request cannot be replayed.
 */
import crypto from "node:crypto"
import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { verifyChallenge, type Computer } from "./pairing.js"
import { JsonStore } from "./store.js"

export const SYNC_KINDS = ["rules"] as const
export const MAX_BLOB = 512 * 1024
/** How far a request's clock may be from this server's. */
export const SKEW_MS = 5 * 60_000

interface Item {
  blob: string
  from: string
  at: string
  seq: number
}

type SyncFile = { items: Record<string, Item> }

/** The text a request is signed over; the same as Codehouse's syncSignText. */
export function signText(r: { computer: string; at: number; nonce: string; op: string; kind: string; blob?: string }): string {
  const h = crypto.createHash("sha256").update(r.blob ?? "").digest("hex")
  return `cnw-sync:1|${r.computer}|${r.at}|${r.nonce}|${r.op}|${r.kind}|${h}`
}

const Body = z.object({
  computer: z.string().max(100),
  at: z.number().int(),
  nonce: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  op: z.enum(["put", "get"]),
  kind: z.enum(SYNC_KINDS),
  blob: z.string().max(MAX_BLOB).regex(/^[A-Za-z0-9_-]*$/).optional(),
  sig: z.string().max(200),
})

export interface SyncDeps {
  dataDir: string
  computers: () => Computer[]
  now?: () => number
  record: (user: string, action: string, detail: string) => void
}

export function registerSyncRoutes(app: FastifyInstance, d: SyncDeps): void {
  const store = new JsonStore<SyncFile>(d.dataDir, "sync", () => ({ items: {} }))
  const now = () => (d.now ?? Date.now)()
  /** Nonces seen within the clock window; one seen again is a replay. */
  const seen = new Map<string, number>()

  app.post("/agent/sync", { bodyLimit: MAX_BLOB + 4096 }, async (req, reply) => {
    const b = Body.safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "That is not a sync request." })
    const r = b.data
    const computer = d.computers().find((c) => c.id === r.computer)
    // The same answer for an unknown computer and a bad signature, so neither can be probed.
    if (!computer || !verifyChallenge(computer, signText(r), r.sig)) return reply.code(403).send({ error: "Not signed by a paired computer." })
    const t = now()
    if (Math.abs(t - r.at) > SKEW_MS) return reply.code(403).send({ error: "This computer's clock is too far from Neighbourhood Watch's." })
    for (const [n, at] of seen) if (t - at > 2 * SKEW_MS) seen.delete(n)
    if (seen.has(r.nonce)) return reply.code(403).send({ error: "That request was already used." })
    seen.set(r.nonce, t)
    if (r.op === "get") {
      const item = store.read().items[r.kind]
      return item ? { blob: item.blob, seq: item.seq, from: item.from, at: item.at } : { seq: 0 }
    }
    if (!r.blob) return reply.code(422).send({ error: "Nothing to keep." })
    let seq = 0
    store.update((f) => {
      seq = (f.items[r.kind]?.seq ?? 0) + 1
      return { items: { ...f.items, [r.kind]: { blob: r.blob!, from: computer.id, at: new Date(t).toISOString(), seq } } }
    })
    d.record(computer.label, "sync_put", `${r.kind}, version ${seq} (encrypted; Neighbourhood Watch cannot read it)`)
    return { seq }
  })
}
