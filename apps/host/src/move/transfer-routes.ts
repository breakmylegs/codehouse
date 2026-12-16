/**
 * ADR 0090: the routes for Bring in from another computer. Asking, listing and accepting are at the desktop only. Serving
 * and collecting come only through Neighbourhood Watch (CNW asks the source to serve and the receiving computer to
 * collect), are answered at once, and run in the background; what they do is in the audit log.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { z } from "zod"
import { remoteOf } from "../remote-context.js"
import { KINDS } from "./transfer-core.js"
import type { TransferService } from "./transfer-service.js"

const Kinds = z.array(z.enum(KINDS)).max(KINDS.length)

export function registerTransferRoutes(app: FastifyInstance, t: TransferService, log: (line: string) => void, inStepStatus: () => Record<string, unknown> = () => ({})): void {
  const atDesk = (req: FastifyRequest, reply: FastifyReply) => {
    if (!remoteOf(req.headers as Record<string, unknown>)) return true
    void reply.code(403).send({ error: "This is done at the computer itself." })
    return false
  }
  const fromCnw = (req: FastifyRequest, reply: FastifyReply) => {
    if (remoteOf(req.headers as Record<string, unknown>)) return true
    void reply.code(403).send({ error: "Only Neighbourhood Watch asks for this." })
    return false
  }
  const fail = (reply: FastifyReply, e: unknown) => reply.code(409).send({ error: (e as Error).message })

  app.get("/api/transfer", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    let peers: unknown[] = []
    let peersError: string | undefined
    try {
      peers = await t.peers()
    } catch (e) {
      peersError = (e as Error).message
    }
    return { peers, ...(peersError ? { peersError } : {}), transfers: t.list(), proposals: await t.proposals(), kinds: KINDS, inStep: inStepStatus() }
  })

  app.post("/api/transfer/request", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    const b = z.object({ from: z.string().min(1).max(100), kinds: Kinds, secrets: z.boolean() }).safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "Choose the computer and what to bring in." })
    try {
      return await t.request(b.data)
    } catch (e) {
      return fail(reply, e)
    }
  })

  app.put("/api/transfer/in-step", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    const b = z.object({ peer: z.string().min(1).max(100), kinds: Kinds, on: z.boolean() }).safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "Choose the computer, what to keep in step, and on or off." })
    try {
      await t.setInStep(b.data.peer, b.data.kinds, b.data.on)
      return { ok: true }
    } catch (e) {
      return fail(reply, e)
    }
  })

  app.post("/api/transfer/serve", async (req, reply) => {
    if (!fromCnw(req, reply)) return reply
    const b = z
      .object({ id: z.string().regex(/^[A-Za-z0-9_-]{16,60}$/), to: z.string().max(100), toLabel: z.string().max(100), toKey: z.string().max(200), kinds: Kinds, secrets: z.boolean(), check: z.string().max(10) })
      .safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "That is not a transfer to serve." })
    void t.serve(b.data).catch((e: Error) => log(`transfer: not served: ${e.message}`))
    return { accepted: true }
  })

  app.post("/api/transfer/collect", async (req, reply) => {
    if (!fromCnw(req, reply)) return reply
    const b = z
      .object({ id: z.string().regex(/^[A-Za-z0-9_-]{16,60}$/), set: z.enum(["a", "s"]), eph: z.string().max(200), parts: z.number().int().min(1).max(900), fromLabel: z.string().max(100), check: z.string().max(10), from: z.string().max(100).optional() })
      .safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "That is not a transfer to collect." })
    void t.collect(b.data).catch((e: Error) => log(`transfer: not collected: ${e.message}`))
    return { accepted: true }
  })

  app.post("/api/transfer/proposals/:id/accept", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    const b = z.object({ kinds: Kinds.optional() }).safeParse(req.body ?? {})
    if (!b.success) return reply.code(422).send({ error: "Which kinds to accept." })
    try {
      return await t.accept((req.params as { id: string }).id, b.data.kinds)
    } catch (e) {
      return fail(reply, e)
    }
  })

  app.post("/api/transfer/proposals/:id/discard", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    await t.discard((req.params as { id: string }).id)
    return { ok: true }
  })
}
