// O56, features 6 and 7 (owner, 25 Nov; ADR 0032): personal API tokens. Shown once, kept as a hash; "read" opens only the
// read routes, as its person; "metrics" opens only /metrics, counts only. A request with a Bearer header is judged by
// its token alone: never a cookie's power, never a computer's own API or its live connection, never a change, never
// managing tokens. A removed token, or one whose person was removed, opens nothing.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { checkToken, tokenFor } from "../src/tokens.js"
import { createCnw } from "../src/server.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-tokens-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe("token rules (O56)", () => {
  it("reads only our own token format, and checks what is asked for", () => {
    expect(tokenFor("Bearer cnwt_short", { tokens: [] })).toBeUndefined()
    expect(tokenFor("Basic abc", { tokens: [] })).toBeUndefined()
    expect(checkToken({ name: "Grafana" })).toEqual({ name: "Grafana", scopes: ["read"] })
    expect(checkToken({ name: "x", scopes: ["admin", "write"] })).toMatch(/Choose what it may do/)
    expect(checkToken({ scopes: ["read"] })).toMatch(/Give the token a name/)
  })
})

describe("API tokens in CNW (O56)", () => {
  it("reads as its person on the read routes only, opens /metrics with its scope, and nothing else", async () => {
    const lines: string[] = []
    const { app, hub } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none") })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    const made = await app.inject({ method: "POST", url: "/api/computers/code", headers: owner, payload: { label: "Laptop" } })
    const keys = crypto.generateKeyPairSync("ed25519")
    const id = (await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label: "Laptop" } })).json().computer as string
    const sock = {
      send: (d: string) => {
        const m = JSON.parse(d) as Record<string, unknown>
        if (m.type === "challenge") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: id, protocol: 2, signature: crypto.sign(null, Buffer.from(m.challenge as string), keys.privateKey).toString("base64url") })))
        if (m.type === "http") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "http_reply", id: m.id, status: 200, body: Buffer.from(JSON.stringify({ sessions: [{ id: "s1", state: "running", project: "billing" }], pending: [{ request: { id: "r1", toolName: "Bash", input: {}, project: "billing", verdict: { risk: 40 }, createdAt: new Date().toISOString() } }], health: {} })).toString("base64") })))
      },
      close: () => undefined,
    }
    hub.agentOpened(sock)
    await new Promise((r) => setTimeout(r, 10))

    const mk = async (scopes: string[]) => (await app.inject({ method: "POST", url: "/api/tokens", headers: owner, payload: { name: scopes.join("+"), scopes } })).json() as { secret: string; token: { id: string } }
    const reader = await mk(["read"])
    const meter = await mk(["metrics"])
    expect(reader.secret).toMatch(/^cnwt_/)
    // Shown once: never listed, never on disk.
    const listed = JSON.stringify((await app.inject({ method: "GET", url: "/api/tokens", headers: { cookie: owner.cookie } })).json())
    expect(listed).not.toContain(reader.secret)
    expect(fs.readFileSync(path.join(dir, "tokens.json"), "utf8")).not.toContain(reader.secret)

    const bearer = (t: string) => ({ authorization: `Bearer ${t}` })
    const board = await app.inject({ method: "GET", url: "/api/board", headers: bearer(reader.secret) })
    expect(board.statusCode).toBe(200)
    expect(JSON.stringify(board.json())).toContain("Laptop")
    expect((await app.inject({ method: "GET", url: "/api/usage?days=1", headers: bearer(reader.secret) })).statusCode).toBe(200)
    // Never a change, a server page, a computer's own API or its live connection, or managing tokens.
    expect((await app.inject({ method: "POST", url: "/api/inbox/answer", headers: { ...bearer(reader.secret), origin: "https://cnw.home.arpa" }, payload: { computer: id, requestId: "r1", decision: "allow" } })).statusCode).toBe(403)
    // A read route that also takes changes (budgets): never with a token, with or without a CSRF header.
    expect((await app.inject({ method: "POST", url: "/api/budgets", headers: { ...bearer(reader.secret), origin: "https://cnw.home.arpa" }, payload: { scope: "all", period: 1, usd: 5 } })).statusCode).toBeGreaterThanOrEqual(401)
    expect((await app.inject({ method: "POST", url: "/api/budgets", headers: { ...bearer(reader.secret), origin: "https://cnw.home.arpa", "x-csrf-token": "" }, payload: { scope: "all", period: 1, usd: 5 } })).statusCode).toBeGreaterThanOrEqual(401)
    expect((await app.inject({ method: "GET", url: "/api/budgets", headers: { cookie: owner.cookie } })).json().budgets).toEqual([])
    expect((await app.inject({ method: "GET", url: "/api/audit", headers: bearer(reader.secret) })).statusCode).toBe(401)
    expect((await app.inject({ method: "GET", url: `/c/${id}/api/state`, headers: bearer(reader.secret) })).statusCode).toBe(401)
    expect((await app.inject({ method: "GET", url: "/api/tokens", headers: bearer(reader.secret) })).statusCode).toBe(401)
    // A Bearer header is the token alone: a cookie alongside a bad one gives nothing.
    expect((await app.inject({ method: "GET", url: "/api/board", headers: { cookie: owner.cookie, authorization: "Bearer cnwt_not-a-real-token-at-all-0000" } })).statusCode).toBe(401)
    // The read token is not a metrics token, nor the other way round.
    expect((await app.inject({ method: "GET", url: "/metrics", headers: bearer(reader.secret) })).statusCode).toBe(401)
    expect((await app.inject({ method: "GET", url: "/api/board", headers: bearer(meter.secret) })).statusCode).toBe(401)
    const metrics = await app.inject({ method: "GET", url: "/metrics", headers: bearer(meter.secret) })
    expect(metrics.statusCode).toBe(200)
    expect(metrics.body).toContain('cnw_computers{state="online"} 1')
    expect(metrics.body).toContain("cnw_requests_waiting 1")
    expect(metrics.body).not.toMatch(/Laptop|billing/)

    // Removed: opens nothing.
    expect((await app.inject({ method: "DELETE", url: `/api/tokens/${reader.token.id}`, headers: owner })).statusCode).toBe(200)
    expect((await app.inject({ method: "GET", url: "/api/board", headers: bearer(reader.secret) })).statusCode).toBe(401)
    const audit = (await app.inject({ method: "GET", url: "/api/audit", headers: { cookie: owner.cookie } })).json().entries as Array<{ action: string }>
    expect(audit.map((e) => e.action)).toEqual(expect.arrayContaining(["token-made", "token-removed"]))
    await app.close()
  })
})
