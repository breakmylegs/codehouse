import type { FastifyInstance } from "fastify"
import { ConflictError, type LocalModelsService } from "./local-models-service.js"
import { RuntimeError } from "./ollama-managed.js"

/**
 * ADR 0091: the runtime for local models, on the desktop's admin API only (never the phone, a push channel or CNW,
 * which have no route here). Install answers at once and reports progress as `local_runtime` messages.
 */
export function registerLocalModelsRoutes(app: FastifyInstance, svc: LocalModelsService): void {
  app.get("/api/local-runtime", async () => svc.status())

  const fail = (e: unknown, reply: { code: (n: number) => { send: (b: unknown) => unknown } }) => {
    if (e instanceof ConflictError) return reply.code(409).send({ error: e.message, replace: true })
    if (e instanceof RuntimeError) return reply.code(e.message.startsWith("It could not be recorded") ? 503 : 422).send({ error: e.message })
    throw e
  }

  app.post("/api/local-runtime/install", async (_req, reply) => {
    try {
      await svc.beginInstall()
      return reply.code(202).send(svc.status())
    } catch (e) {
      return fail(e, reply)
    }
  })

  app.post("/api/local-runtime/start", async (req, reply) => {
    const replace = (req.body as { replace?: unknown } | undefined)?.replace === true
    try {
      return await svc.start({ replace })
    } catch (e) {
      return fail(e, reply)
    }
  })

  app.post("/api/local-runtime/pull", async (req, reply) => {
    const model = (req.body as { model?: unknown } | undefined)?.model
    try {
      await svc.beginPull(typeof model === "string" ? model.trim() : "")
      return reply.code(202).send(svc.status())
    } catch (e) {
      return fail(e, reply)
    }
  })

  app.post("/api/local-runtime/pull/stop", async () => {
    svc.stopPull()
    return svc.status()
  })

  app.post("/api/local-runtime/remove", async (req, reply) => {
    const model = (req.body as { model?: unknown } | undefined)?.model
    try {
      return await svc.removeModel(typeof model === "string" ? model : "")
    } catch (e) {
      return fail(e, reply)
    }
  })

  // Owner, 18 Dec: where it runs, on this computer or in Podman; and Podman looked at again (after starting its machine).
  app.post("/api/local-runtime/via", async (req, reply) => {
    const via = (req.body as { via?: unknown } | undefined)?.via
    if (via !== "native" && via !== "podman") return reply.code(400).send({ error: "via is native or podman" })
    try {
      return await svc.useRuntime(via)
    } catch (e) {
      return fail(e, reply)
    }
  })

  app.post("/api/local-runtime/podman/check", async () => {
    await svc.refreshPodman()
    return svc.status()
  })

  app.post("/api/local-runtime/stop", async (_req, reply) => {
    try {
      return await svc.stop()
    } catch (e) {
      return fail(e, reply)
    }
  })
}
