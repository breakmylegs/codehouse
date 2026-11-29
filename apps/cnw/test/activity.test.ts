// O56, feature 5 (owner, 25 Nov; ADR 0031): the activity feed keeps only metadata (when, computer, session, kind,
// project), for 30 days, whether or not anyone is told, and forgets it when switched off; each person sees the computers
// they see; the daily digest goes to the one channel chosen, counts only, once a day after its hour (UTC).
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { addActivity, dayCounts, digestDue, digestText, recent, type ActivityFile } from "../src/activity.js"
import { createCnw } from "../src/server.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-activity-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const NOW = Date.parse("2026-11-29T12:00:00Z")

describe("the activity feed's rules (O56, 5)", () => {
  it("keeps metadata only, for 30 days, nothing when switched off", () => {
    let f: ActivityFile = { entries: [{ at: "2026-10-01T00:00:00.000Z", computer: "c1", kind: "finished" }] }
    f = addActivity(f, [{ at: "2026-11-29T11:00:00.000Z", computer: "c1", kind: "pr", session: "s1", project: "billing", command: "rm -rf /" } as never], NOW)
    expect(f.entries).toEqual([{ at: "2026-11-29T11:00:00.000Z", computer: "c1", kind: "pr", session: "s1", project: "billing" }])
    expect(addActivity({ on: false, entries: [] }, [{ at: "x", computer: "c1", kind: "pr" }], NOW).entries).toEqual([])
    expect(recent(f, 7, NOW, (c) => c !== "c1")).toEqual([])
  })

  it("counts a day for the digest, names nothing, and is due once a day after its hour (UTC)", () => {
    const f: ActivityFile = {
      entries: [
        { at: "2026-11-28T09:00:00.000Z", computer: "c1", kind: "finished", project: "secret-client" },
        { at: "2026-11-28T10:00:00.000Z", computer: "c1", kind: "finished" },
        { at: "2026-11-28T11:00:00.000Z", computer: "c2", kind: "pr" },
        { at: "2026-11-29T01:00:00.000Z", computer: "c2", kind: "error" },
      ],
      digest: { channel: "k1", hour: 7 },
    }
    const text = digestText(dayCounts(f, "2026-11-28"))
    expect(text).toBe("2 sessions finished, 1 pull request opened.")
    expect(text).not.toContain("secret-client")
    expect(digestText(dayCounts(f, "2026-11-01"))).toMatch(/quiet day/)
    expect(digestDue(f, new Date("2026-11-29T06:59:00Z"))).toBeUndefined()
    expect(digestDue(f, new Date("2026-11-29T07:00:00Z"))).toBe("2026-11-28")
    expect(digestDue({ ...f, digestSent: "2026-11-28" }, new Date("2026-11-29T09:00:00Z"))).toBeUndefined()
    expect(digestDue({ ...f, on: false }, new Date("2026-11-29T09:00:00Z"))).toBeUndefined()
  })
})

describe("the activity feed in CNW (O56, 5)", () => {
  it("records what happened with nobody subscribed, shows it, forgets it when off, and sends the digest once", async () => {
    let now = NOW
    const lines: string[] = []
    const posts: Array<{ url: string; body: Buffer }> = []
    const { app, hub, pushLook, digestLook } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none"), now: () => now, post: async (url, init) => (posts.push({ url, body: init.body }), { status: 200 }) })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    const made = await app.inject({ method: "POST", url: "/api/computers/code", headers: owner, payload: { label: "Laptop" } })
    const keys = crypto.generateKeyPairSync("ed25519")
    const id = (await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label: "Laptop" } })).json().computer as string
    let sessions: unknown[] = [{ id: "s1", state: "running", project: "billing", title: "CSV export", activeAt: new Date(NOW).toISOString() }]
    let pending: unknown[] = []
    const sock = {
      send: (d: string) => {
        const m = JSON.parse(d) as Record<string, unknown>
        if (m.type === "challenge") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: id, protocol: 2, signature: crypto.sign(null, Buffer.from(m.challenge as string), keys.privateKey).toString("base64url") })))
        if (m.type === "http") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "http_reply", id: m.id, status: 200, body: Buffer.from(JSON.stringify({ sessions, pending, health: {} })).toString("base64") })))
      },
      close: () => undefined,
    }
    hub.agentOpened(sock)
    await new Promise((r) => setTimeout(r, 10))
    // Nobody subscribed and no channel: the looks still run for the feed.
    await pushLook()
    sessions = [{ id: "s1", state: "idle", project: "billing", title: "CSV export", activeAt: new Date(NOW).toISOString() }]
    pending = [{ request: { id: "r1", toolName: "Bash", input: { command: "cat secret" }, project: "billing", verdict: { risk: 50 }, createdAt: new Date(NOW).toISOString() } }]
    await pushLook()
    const got = (await app.inject({ method: "GET", url: "/api/activity?days=1", headers: { cookie: owner.cookie } })).json() as { on: boolean; entries: Array<Record<string, unknown>> }
    expect(got.on).toBe(true)
    expect(got.entries.map((e) => [e.kind, e.computerLabel, e.project])).toEqual([
      ["waiting", "Laptop", "billing"],
      ["finished", "Laptop", "billing"],
    ])
    expect(JSON.stringify(fs.readFileSync(path.join(dir, "activity.json"), "utf8"))).not.toMatch(/secret|CSV export|Bash/)
    // Someone who sees another computer only sees none of this.
    const inv = await app.inject({ method: "POST", url: "/api/people/invite", headers: owner, payload: { email: "bo@example.com", role: "viewer", computers: ["another"] } })
    const acc = await app.inject({ method: "POST", url: "/api/invite/accept", payload: { token: new URL(inv.json().link).hash.slice(8), password: "a long password here" } })
    const bo = String(acc.headers["set-cookie"]).split(";")[0]!
    expect((await app.inject({ method: "GET", url: "/api/activity?days=1", headers: { cookie: bo } })).json().entries).toEqual([])

    // The digest: counts only, to the one channel chosen, once.
    const ch = await app.inject({ method: "POST", url: "/api/channels", headers: owner, payload: { kind: "ntfy", url: "https://ntfy.sh/ana-day", rule: { minRisk: 85 } } })
    const channel = ch.json().channel.id as string
    expect((await app.inject({ method: "PUT", url: "/api/activity/settings", headers: owner, payload: { digest: { channel, hour: 7 } } })).statusCode).toBe(200)
    now = Date.parse("2026-11-30T08:00:00Z")
    expect(await digestLook()).toBe(true)
    expect(posts.map((p) => [p.url, p.body.toString()])).toEqual([["https://ntfy.sh/ana-day", "1 request waited on you, 1 session finished."]])
    expect(await digestLook()).toBe(false)

    // Switched off: what was kept is forgotten, and nothing more is kept (the clock back, within the sign-in).
    now = NOW
    expect((await app.inject({ method: "PUT", url: "/api/activity/settings", headers: owner, payload: { on: false } })).statusCode).toBe(200)
    expect((await app.inject({ method: "GET", url: "/api/activity?days=30", headers: { cookie: owner.cookie } })).json()).toMatchObject({ on: false, entries: [] })
    await app.close()
  })
})
