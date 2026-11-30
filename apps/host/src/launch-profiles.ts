/**
 * E-011 (enhancements rank 11, 30 Nov; ADR 0044): launch profiles, named set-ups you start a session from: its
 * folder, model, effort, mode, whether in a new worktree, and a first prompt with blanks ("Fix issue {url}"). Kept in
 * launch-profiles.json in the data folder, read tolerantly and changed only by adding (an update can be undone).
 *
 * A profile never carries Extreme approval or any mode above Auto, and starting one goes through create_session like
 * any start, so the project's autonomy cap (C-015), the limits and every check still apply. Changed at the computer
 * only, and recorded (invariant 13).
 */
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { HostAudit } from "./hostaudit.js"
import { remoteOf } from "./remote-context.js"

export const MAX_PROFILES = 50

export const Profile = z.object({
  name: z.string().trim().min(1).max(60),
  cwd: z.string().trim().min(1).max(4096),
  model: z.string().max(200).optional(),
  effort: z.enum(["low", "medium", "high", "xhigh", "max"]).optional(),
  /** Never Extreme approval, bypassPermissions or dontAsk (invariant 3). */
  mode: z.enum(["default", "plan", "acceptEdits", "auto"]).optional(),
  worktree: z.boolean().optional(),
  /** The first prompt; each {word} is a blank asked for when it starts. */
  prompt: z.string().max(8000).optional(),
})
export type LaunchProfile = z.infer<typeof Profile> & { id: string }

/** The blanks a prompt has, each once, in order: "Fix issue {url} in {area}" gives url and area. */
export function blanksOf(prompt: string | undefined): string[] {
  return [...new Set([...(prompt ?? "").matchAll(/\{([A-Za-z][\w -]{0,30})\}/g)].map((m) => m[1]!))]
}

export class LaunchProfiles {
  readonly #file: string
  constructor(dataDir: string) {
    this.#file = path.join(dataDir, "launch-profiles.json")
  }

  #raw(): { profiles: unknown[]; [k: string]: unknown } {
    try {
      const j = JSON.parse(fs.readFileSync(this.#file, "utf8")) as Record<string, unknown>
      return { ...j, profiles: Array.isArray(j.profiles) ? j.profiles : [] }
    } catch {
      return { profiles: [] }
    }
  }

  list(): LaunchProfile[] {
    return this.#raw().profiles.flatMap((p) => {
      const id = (p as { id?: unknown } | null)?.id
      const r = Profile.safeParse(p)
      return typeof id === "string" && r.success ? [{ ...r.data, id }] : []
    })
  }

  /** Adds one, or changes the one with this id; what it does not know of an entry is kept. */
  async save(p: z.infer<typeof Profile>, id?: string): Promise<LaunchProfile> {
    const raw = this.#raw()
    const i = id ? raw.profiles.findIndex((x) => (x as { id?: unknown } | null)?.id === id) : -1
    if (id && i < 0) throw new Error("There is no such profile.")
    if (!id && raw.profiles.length >= MAX_PROFILES) throw new Error(`Keep to ${MAX_PROFILES} profiles.`)
    const entry = { ...(i >= 0 ? (raw.profiles[i] as Record<string, unknown>) : {}), ...p, id: id ?? crypto.randomUUID() }
    // A field taken out of the form is taken out of the entry.
    for (const k of ["model", "effort", "mode", "worktree", "prompt"] as const) if (!(k in p)) delete (entry as Record<string, unknown>)[k]
    const profiles = [...raw.profiles]
    if (i >= 0) profiles[i] = entry
    else profiles.push(entry)
    fs.mkdirSync(path.dirname(this.#file), { recursive: true })
    await writeFileAtomic(this.#file, JSON.stringify({ ...raw, profiles }, null, 2))
    return this.list().find((x) => x.id === entry.id)!
  }

  async remove(id: string): Promise<boolean> {
    const raw = this.#raw()
    const profiles = raw.profiles.filter((x) => (x as { id?: unknown } | null)?.id !== id)
    if (profiles.length === raw.profiles.length) return false
    await writeFileAtomic(this.#file, JSON.stringify({ ...raw, profiles }, null, 2))
    return true
  }
}

export function registerLaunchProfileRoutes(app: FastifyInstance, d: { profiles: LaunchProfiles; audit: Pick<HostAudit, "record"> }): void {
  const record = (event: string, name: string) =>
    d.audit
      .record({
        session: "desktop",
        event,
        channel: "desktop",
        tool: "launch-profiles",
        input: { name },
        verdict: { outcome: "allow", ruleId: event.replace(/_/g, "-"), reason: `You did this in Codehouse, Sessions (${name}).`, risk: 0, decidedBy: "human-desktop", policyHash: "" },
        latencyMs: 0,
      })
      .catch(() => false)
  const here = (headers: unknown) => !remoteOf(headers as Record<string, unknown>)
  app.get("/api/launch-profiles", async () => ({ profiles: d.profiles.list().map((p) => ({ ...p, blanks: blanksOf(p.prompt) })) }))
  const save = async (body: unknown, id: string | undefined, headers: unknown) => {
    if (!here(headers)) return { status: 403, json: { error: "Launch profiles are changed at the computer itself." } }
    const b = Profile.safeParse(body)
    if (!b.success) return { status: 422, json: { error: "A name, a folder, and a mode of Manual, Plan, Accept edits or Auto." } }
    if (!(await record(id ? "launch_profile_changed" : "launch_profile_added", b.data.name))) return { status: 503, json: { error: "It could not be recorded, so nothing was saved." } }
    try {
      return { status: 200, json: await d.profiles.save(b.data, id) }
    } catch (e) {
      return { status: 409, json: { error: (e as Error).message } }
    }
  }
  app.post("/api/launch-profiles", async (req, reply) => {
    const r = await save(req.body, undefined, req.headers)
    return reply.code(r.status).send(r.json)
  })
  app.put("/api/launch-profiles/:id", async (req, reply) => {
    const r = await save(req.body, (req.params as { id: string }).id, req.headers)
    return reply.code(r.status).send(r.json)
  })
  app.delete("/api/launch-profiles/:id", async (req, reply) => {
    if (!here(req.headers)) return reply.code(403).send({ error: "Launch profiles are changed at the computer itself." })
    const id = (req.params as { id: string }).id
    const p = d.profiles.list().find((x) => x.id === id)
    if (!p) return reply.code(404).send({ error: "There is no such profile." })
    if (!(await record("launch_profile_removed", p.name))) return reply.code(503).send({ error: "It could not be recorded, so nothing was removed." })
    await d.profiles.remove(id)
    return { removed: id }
  })
}
