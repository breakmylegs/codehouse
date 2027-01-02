/**
 * N38 (Everworld FI-208): the relay's routes on 127.0.0.1, behind its own per-launch token (server-guard.ts). Read only:
 * the live stream of HQ-managed sessions and the list of them. Nothing here changes a session.
 */
import type { FastifyInstance } from "fastify"
import type { HqInbox } from "./hq-input.js"
import { parseAfter, type HqLine, type HqStream } from "./hq-stream.js"

/** A line every so often when nothing else is sent, so the relay and any proxy keep the connection open. */
export const HQ_PING_MS = 15_000

export function registerHqRoutes(app: FastifyInstance, stream: HqStream, pingMs = HQ_PING_MS, inbox?: HqInbox): void {
  // N39: the CEO's messages from HQ, each delivered once (hq-input.ts).
  if (inbox)
    app.post("/node/v1/input", { bodyLimit: 512 * 1024 }, async (req, reply) => {
      const a = await inbox.take(req.body)
      // Always 200: the answer says delivered or not, and why, for the relay to pass to HQ as it is.
      return reply.header("cache-control", "no-store").send(a)
    })

  app.get("/node/v1/sessions", async (_req, reply) => reply.header("cache-control", "no-store").send({ epoch: stream.epoch, sessions: stream.sessions() }))

  app.get("/node/v1/stream", (req, reply) => {
    const after = parseAfter((req.query as Record<string, unknown> | undefined)?.after)
    reply.hijack()
    const res = reply.raw
    res.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" })
    const send = (l: HqLine | { type: "ping"; epoch: string; ts: string }) => res.write(`${JSON.stringify(l)}\n`)
    // Subscribed before the catch-up is read, so no line falls between them; a line in both is sent twice, which HQ
    // drops by (sessionId, epoch, seq).
    const queued: HqLine[] = []
    let live = false
    const onLine = (l: HqLine) => (live ? send(l) : queued.push(l))
    stream.on("line", onLine)
    for (const l of stream.catchUp(after)) send(l)
    for (const l of queued) send(l)
    live = true
    const ping = setInterval(() => send({ type: "ping", epoch: stream.epoch, ts: new Date().toISOString() }), pingMs)
    ping.unref?.()
    const end = () => {
      clearInterval(ping)
      stream.off("line", onLine)
    }
    req.raw.on("close", end)
    res.on("error", end)
  })
}
