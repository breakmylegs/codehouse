/**
 * E-003 (ADR 0040): Settings, Neighbourhood Watch, "Keep your rules in step". Behind the admin guard like every route
 * (invariant 7), and at this computer only: nothing here can be done through Neighbourhood Watch, since accepting
 * rules can allow more and the passphrase is the end-to-end key.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { z } from "zod"
import { remoteOf } from "../remote-context.js"
import type { SyncService } from "./service.js"

export function registerSyncRoutes(app: FastifyInstance, sync: SyncService): void {
  const local = (req: FastifyRequest, reply: FastifyReply) => {
    if (!remoteOf(req.headers as Record<string, unknown>)) return true
    void reply.code(403).send({ error: "Keeping your rules in step is changed at the computer itself." })
    return false
  }
  app.get("/api/sync", async () => sync.status())
  app.put("/api/sync", async (req, reply) => {
    if (!local(req, reply)) return
    const b = z.object({ passphrase: z.string().max(500) }).safeParse(req.body)
    if (!b.success) return reply.code(422).send({ error: "Your sync passphrase." })
    try {
      await sync.setPassphrase(b.data.passphrase)
    } catch (e) {
      return reply.code(409).send({ error: (e as Error).message })
    }
    void sync.tick()
    return sync.status()
  })
  app.delete("/api/sync", async (req, reply) => {
    if (!local(req, reply)) return
    await sync.turnOff()
    return sync.status()
  })
  app.post("/api/sync/now", async (req, reply) => {
    if (!local(req, reply)) return
    await sync.tick()
    return sync.status()
  })
  app.post("/api/sync/accept", async (req, reply) => {
    if (!local(req, reply)) return
    const confirm = (req.body as { confirm?: unknown } | null)?.confirm
    const r = await sync.accept(confirm)
    if ("error" in r) return reply.code(r.status).send({ error: r.error, ...r.extra })
    return { ...sync.status(), changed: r.changed }
  })
  app.post("/api/sync/discard", async (req, reply) => {
    if (!local(req, reply)) return
    await sync.discard()
    return sync.status()
  })
}
