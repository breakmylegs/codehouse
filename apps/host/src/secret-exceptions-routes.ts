/**
 * ADR 0086 (owner, 6 Dec): the Policy page's routes for secret exceptions. Behind the admin guard like every route
 * (invariant 7). Making one is desktop only: refused through Neighbourhood Watch, and the phone has no admin API.
 * Revoking only tightens, so it works from there too. Each change is recorded first; one that cannot be is not made.
 */
import type { FastifyInstance } from "fastify"
import type { AuditRecord } from "@gatehouse/shared/audit"
import type { HostAudit } from "./hostaudit.js"
import { remoteOf } from "./remote-context.js"
import type { SecretExceptionsService } from "./secret-exceptions-service.js"

export interface SecretRouteDeps {
  service: SecretExceptionsService
  audit: Pick<HostAudit, "record">
  /** The audit records of the last days, for the uses list. */
  records: (sinceMs: number) => AuditRecord[]
}

const EVENTS = new Set(["secret_exception_created", "secret_exception_revoked", "secret_exception_used", "secret_exception_hashed"])

export function registerSecretExceptionRoutes(app: FastifyInstance, d: SecretRouteDeps): void {
  const record = (event: string, input: Record<string, unknown>, reason: string) =>
    d.audit
      .record({
        session: "desktop",
        event,
        channel: "desktop",
        tool: "secret-exceptions",
        cwd: "",
        input,
        verdict: { outcome: "allow", ruleId: "secret-exception", reason, risk: 0, decidedBy: "human-desktop", policyHash: "" },
        latencyMs: 0,
      })
      .catch(() => false)

  app.get("/api/secret-exceptions", async () => d.service.list())

  app.post("/api/secret-exceptions", async (req, reply) => {
    if (remoteOf(req.headers as Record<string, unknown>)) return reply.code(403).send({ error: "Make a secret exception at the computer itself." })
    const body = (req.body ?? {}) as Record<string, unknown>
    // Checked before it is recorded, so the record is of what is kept.
    const shown = { id: body.id, project: body.project, paths: body.paths, via: body.via, allow: body.allow, hours: body.hours, endsWithSession: body.endsWithSession }
    if (!(await record("secret_exception_created", shown, "You made a secret exception on the desktop's Policy page.")))
      return reply.code(503).send({ error: "It could not be recorded, so it was not made." })
    const made = await d.service.create(body)
    if (!made.ok) return reply.code(400).send({ error: made.errors.join(" "), errors: made.errors })
    return made.value
  })

  app.post("/api/secret-exceptions/:id/revoke", async (req, reply) => {
    const id = String((req.params as { id?: unknown }).id ?? "")
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id)) return reply.code(404).send({ error: "There is no such exception." })
    if (!(await record("secret_exception_revoked", { id }, "You revoked a secret exception.")))
      return reply.code(503).send({ error: "It could not be recorded, so it was not revoked." })
    if (!(await d.service.revoke(id))) return reply.code(404).send({ error: "There is no such exception, or it was already revoked." })
    return { revoked: id }
  })

  // Each use, and each exception made and revoked, in the last 30 days, newest first.
  app.get("/api/secret-exceptions/uses", async () => ({
    uses: d
      .records(Date.now() - 30 * 86_400_000)
      .filter((r) => EVENTS.has(r.event))
      .reverse()
      .slice(0, 500)
      .map((r) => {
        let input: Record<string, unknown> = {}
        try {
          input = JSON.parse(r.inputJson ?? "{}") as Record<string, unknown>
        } catch {
          // unreadable: shown without detail
        }
        return { at: r.ts, event: r.event, session: r.session, tool: r.tool, ...input }
      }),
  }))
}
