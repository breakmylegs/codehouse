/**
 * ADR 0089 (owner, 15 Dec): the move box. A paired computer puts a move to another computer here in sealed parts; the
 * other computer, paired with this CNW too, gets them and deletes the move once applied. The parts are sealed end to
 * end under a one-time code shown only on the old computer's desktop: CNW keeps ciphertext, which computer put it and
 * when, and nothing it can read. Each request is signed with the computer's paired key over its time, a single-use
 * nonce, the operation, the move's id, the part, the number of parts and the part's hash, as the sync box's are. A
 * move nobody collects is deleted after a day. The move's id is a hash from the code, so knowing it opens nothing.
 */
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { verifyChallenge, type Computer } from "./pairing.js"

export const MOVE_PART_MAX = 600 * 1024
export const MOVE_MAX_PARTS = 900
export const MOVE_TTL_MS = 24 * 60 * 60_000
/** At most this many moves wait at once; a new one past it is refused. */
export const MOVE_MAX_WAITING = 4
const SKEW_MS = 5 * 60_000

/** The text a move request is signed over; the same as Codehouse's moveSignText. */
export function moveSignText(r: { computer: string; at: number; nonce: string; op: string; id: string; part: number; of?: number; blob?: string }): string {
  const h = crypto.createHash("sha256").update(r.blob ?? "").digest("hex")
  return `cnw-move:1|${r.computer}|${r.at}|${r.nonce}|${r.op}|${r.id}|${r.part}|${r.of ?? -1}|${h}`
}

const Body = z.object({
  computer: z.string().max(100),
  at: z.number().int(),
  nonce: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  op: z.enum(["put", "get", "delete"]),
  id: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  part: z.number().int().min(-1).max(MOVE_MAX_PARTS),
  of: z.number().int().min(1).max(MOVE_MAX_PARTS).optional(),
  blob: z.string().max(MOVE_PART_MAX).regex(/^[A-Za-z0-9_-]*$/).optional(),
  sig: z.string().max(200),
})

interface Meta {
  of: number
  from: string
  at: string
}

export interface MoveDeps {
  dataDir: string
  computers: () => Computer[]
  now?: () => number
  record: (user: string, action: string, detail: string) => void
}

export function registerMoveRoutes(app: FastifyInstance, d: MoveDeps): void {
  const root = path.join(d.dataDir, "moves")
  const now = () => (d.now ?? Date.now)()
  const seen = new Map<string, number>()
  const dirOf = (id: string) => path.join(root, id)
  const metaOf = (id: string): Meta | undefined => {
    try {
      return JSON.parse(fs.readFileSync(path.join(dirOf(id), "meta.json"), "utf8")) as Meta
    } catch {
      return undefined
    }
  }
  /** Moves older than a day are deleted; the number still waiting is returned. */
  const sweep = (): number => {
    let waiting = 0
    let ids: string[] = []
    try {
      ids = fs.readdirSync(root)
    } catch {
      return 0
    }
    for (const id of ids) {
      const m = metaOf(id)
      if (!m || now() - Date.parse(m.at) > MOVE_TTL_MS) {
        fs.rmSync(dirOf(id), { recursive: true, force: true })
        if (m) d.record("Neighbourhood Watch", "move_expired", `a move from ${m.from} nobody collected was deleted after a day`)
      } else waiting++
    }
    return waiting
  }

  app.post("/agent/move", { bodyLimit: MOVE_PART_MAX + 4096 }, async (req, reply) => {
    const b = Body.safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "That is not a move request." })
    const r = b.data
    const computer = d.computers().find((c) => c.id === r.computer)
    if (!computer || !verifyChallenge(computer, moveSignText(r), r.sig)) return reply.code(403).send({ error: "Not signed by a paired computer." })
    const t = now()
    if (Math.abs(t - r.at) > SKEW_MS) return reply.code(403).send({ error: "This computer's clock is too far from Neighbourhood Watch's." })
    for (const [n, at] of seen) if (t - at > 2 * SKEW_MS) seen.delete(n)
    if (seen.has(r.nonce)) return reply.code(403).send({ error: "That request was already used." })
    seen.set(r.nonce, t)
    const waiting = sweep()
    const dir = dirOf(r.id)
    if (r.op === "delete") {
      const m = metaOf(r.id)
      fs.rmSync(dir, { recursive: true, force: true })
      if (m) d.record(computer.label, "move_deleted", `the move from ${m.from} was deleted (collected, or withdrawn)`)
      return { ok: true }
    }
    if (r.op === "get") {
      const m = metaOf(r.id)
      if (!m || r.part < 0 || r.part >= m.of) return reply.code(404).send({ error: "No such move, or no such part." })
      try {
        return { blob: fs.readFileSync(path.join(dir, `${r.part}.part`), "utf8"), of: m.of, from: m.from, at: m.at }
      } catch {
        return reply.code(404).send({ error: "That part of the move is not here." })
      }
    }
    // put
    if (!r.blob || r.of === undefined || r.part < 0 || r.part >= r.of) return reply.code(422).send({ error: "A part, its number and how many there are." })
    let m = metaOf(r.id)
    if (r.part === 0) {
      if (!m && waiting >= MOVE_MAX_WAITING) return reply.code(409).send({ error: "Too many moves are waiting to be collected. Collect or withdraw one first." })
      if (m && m.from !== computer.label) return reply.code(409).send({ error: "Another computer's move has that id." })
      fs.rmSync(dir, { recursive: true, force: true })
      fs.mkdirSync(dir, { recursive: true })
      m = { of: r.of, from: computer.label, at: new Date(t).toISOString() }
      fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify(m))
    } else if (!m || m.of !== r.of || m.from !== computer.label) return reply.code(409).send({ error: "Put the move's first part first." })
    fs.writeFileSync(path.join(dir, `${r.part}.part`), r.blob)
    if (r.part === r.of - 1) d.record(computer.label, "move_put", `a move of ${r.of} sealed part(s) waits to be collected (encrypted; Neighbourhood Watch cannot read it)`)
    return { ok: true }
  })
}
