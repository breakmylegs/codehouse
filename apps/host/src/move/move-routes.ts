/**
 * ADR 0089: the desktop's routes for moving Codehouse to another computer (Settings, Move to another computer). Each is
 * refused through Neighbourhood Watch: a move is sent, received and applied at the computers' own desktops only.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { z } from "zod"
import { remoteOf } from "../remote-context.js"
import type { MoveService } from "./move-service.js"

export function registerMoveRoutes(app: FastifyInstance, move: MoveService, restarter: () => (() => void) | undefined = () => undefined): void {
  const atDesk = (req: FastifyRequest, reply: FastifyReply) => {
    if (!remoteOf(req.headers as Record<string, unknown>)) return true
    void reply.code(403).send({ error: "A move is sent, received and applied at the computer itself, never through Neighbourhood Watch." })
    return false
  }
  const fail = (reply: FastifyReply, e: unknown) => reply.code(409).send({ error: (e as Error).message })

  app.post("/api/move/send", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    const b = z.object({ secrets: z.boolean() }).safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "Say whether secrets go too." })
    try {
      return await move.send({ secrets: b.data.secrets })
    } catch (e) {
      return fail(reply, e)
    }
  })
  app.post("/api/move/receive", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    const b = z.object({ code: z.string().max(60) }).safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "The code the other computer shows." })
    try {
      return await move.receive(b.data.code)
    } catch (e) {
      return fail(reply, e)
    }
  })
  app.get("/api/move", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    return { pending: move.summary() ?? null, canRestart: Boolean(restarter()) }
  })
  app.post("/api/move/apply", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    const b = z.object({ secrets: z.array(z.string().max(120)).max(50) }).safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "Say which secrets to put here (none is fine)." })
    try {
      return await move.apply({ secrets: b.data.secrets })
    } catch (e) {
      return fail(reply, e)
    }
  })
  app.post("/api/move/discard", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    move.discard()
    return { ok: true }
  })
  app.post("/api/move/restart", async (req, reply) => {
    if (!atDesk(req, reply)) return reply
    const restart = restarter()
    if (!restart) return reply.code(409).send({ error: "Close Codehouse and open it again to take the move in." })
    setTimeout(restart, 300)
    return { ok: true }
  })
}
