/**
 * Owner, 9 Dec (ADR 0088): the Linked sessions part of a session's Details panel. Behind the admin guard like every
 * route (invariant 7); each change is recorded (invariant 13). Links are made and removed here by you; a session makes
 * one only through suggest_link (you answer the card) or create_link (with your consent).
 */
import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { remoteOf } from "./remote-context.js"
import { endpointOf, type LinkService } from "./links-service.js"

export interface LinkRouteDeps {
  links: LinkService
  /** The open sessions, for the endpoints of a link. */
  session: (id: string) => Parameters<typeof endpointOf>[0] | undefined
  record: (e: { session: string; event: string; ruleId: string; reason: string; input: Record<string, unknown> }) => Promise<boolean>
}

const Make = z.object({ from: z.string().min(1).max(200), to: z.string().min(1).max(200), purpose: z.string().max(200).default("") })
const Change = z.object({ autoRequests: z.boolean() })
const Self = z.object({ session: z.string().min(1).max(200), on: z.boolean() })

export function registerLinkRoutes(app: FastifyInstance, d: LinkRouteDeps): void {
  // A session's links, each with its unread count and its thread; and whether it may link itself.
  app.get("/api/links", async (req, reply) => {
    const id = String((req.query as { session?: string }).session ?? "")
    const s = d.session(id)
    if (!s) return reply.code(404).send({ error: "That session is not open." })
    return { links: d.links.view(id), selfLinking: d.links.store.selfLinking(endpointOf(s)) }
  })

  app.post("/api/links", async (req, reply) => {
    const b = Make.safeParse(req.body)
    if (!b.success) return reply.code(400).send({ error: "Choose the two sessions, and say in a line what the link is for." })
    try {
      const link = d.links.linkByYou(b.data.from, b.data.to, b.data.purpose)
      return { link }
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message })
    }
  })

  app.delete("/api/links/:id", async (req, reply) => {
    const id = String((req.params as { id: string }).id)
    const by = String((req.query as { session?: string }).session ?? "desktop")
    const l = d.links.unlink(id, by)
    if (!l) return reply.code(404).send({ error: "There is no such link." })
    return { removed: id }
  })

  // Lets requests on this link through without asking you: at this computer, or (owner, 21 Dec) from Neighbourhood
  // Watch by someone signed in, recorded with who; never an allowed network alone.
  app.put("/api/links/:id", async (req, reply) => {
    const id = String((req.params as { id: string }).id)
    const b = Change.safeParse(req.body)
    if (!b.success) return reply.code(400).send({ error: "autoRequests is true or false." })
    const via = remoteOf(req.headers as Record<string, unknown>)
    if (b.data.autoRequests && via && !via.signedIn)
      return reply.code(403).send({ error: "Sign in to Neighbourhood Watch to let a link's requests through without asking." })
    const had = d.links.store.get(id)
    if (!had) return reply.code(404).send({ error: "There is no such link." })
    if (!(await d.record({ session: "desktop", event: "link_changed", ruleId: "link-by-you", reason: `Requests on the link "${had.a.title}" and "${had.b.title}" ${b.data.autoRequests ? "go through without asking you" : "ask you again"}${via ? `, set from Neighbourhood Watch by ${via.user}` : ""}.`, input: { link: id, autoRequests: b.data.autoRequests } })))
      return reply.code(503).send({ error: "It could not be recorded, so nothing changed." })
    return { link: d.links.store.setAutoRequests(id, b.data.autoRequests) }
  })

  app.post("/api/links/:id/seen", async (req) => {
    d.links.store.markSeen(String((req.params as { id: string }).id))
    return { ok: true }
  })

  // "Sessions may link themselves", for this session: at this computer, or (owner, 21 Dec: "when I click the details
  // menu of a session and try to ... allow session linking it doesn't work") from Neighbourhood Watch by someone
  // signed in, recorded with who; never an allowed network alone.
  app.put("/api/links/self", async (req, reply) => {
    const b = Self.safeParse(req.body)
    const s = b.success ? d.session(b.data.session) : undefined
    if (!b.success || !s) return reply.code(400).send({ error: "Name an open session, and on or off." })
    const via = remoteOf(req.headers as Record<string, unknown>)
    if (b.data.on && via && !via.signedIn) return reply.code(403).send({ error: "Sign in to Neighbourhood Watch to let a session link itself." })
    if (!(await d.record({ session: b.data.session, event: "link_self_setting", ruleId: "link-by-you", reason: `This session ${b.data.on ? "may link itself without asking you first" : "asks you before it links"}${via ? `, set from Neighbourhood Watch by ${via.user}` : ""}.`, input: { on: b.data.on } })))
      return reply.code(503).send({ error: "It could not be recorded, so nothing changed." })
    d.links.store.setSelfLinking(endpointOf(s), b.data.on)
    return { selfLinking: b.data.on }
  })

  // Lets a pair you declined be suggested again.
  app.post("/api/links/declined/clear", async () => {
    d.links.store.clearDeclined()
    await d.record({ session: "desktop", event: "link_declines_cleared", ruleId: "link-by-you", reason: "You cleared the pairs you said Don't link to; they may be suggested again.", input: {} })
    return { ok: true }
  })
}
