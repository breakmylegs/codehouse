// ADR 0086 (owner, 6 Dec): the Host's side of secret exceptions: made and revoked from the desktop only, recorded first;
// claimed by the session that uses one and ended with it; the output of an approved use masked (a known value by its
// hash, and long high-entropy strings) before Claude or the transcript sees it; every use recorded.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify from "fastify"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { VIA_HEADER } from "../src/remote-context.js"
import { registerSecretExceptionRoutes } from "../src/secret-exceptions-routes.js"
import { maskOutput, SecretExceptionsService } from "../src/secret-exceptions-service.js"
import crypto from "node:crypto"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-secret-svc-"))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex")
const KEY = "hk_live_9fQ2xLmZ7vB4nR8tW1yE6uP3sD5aG0cJ"
const NOW = Date.parse("2026-12-06T12:00:00Z")

let dataDir: string
let events: Array<{ event: string; input: Record<string, unknown> }>
let recordOk: boolean
const audit = { record: async (e: { event: string; input?: unknown }) => (recordOk ? (events.push({ event: e.event, input: (e.input ?? {}) as Record<string, unknown> }), true) : false) }
const entry = (o: Record<string, unknown> = {}) => ({
  id: "home-ops-keys",
  project: "C:\\dev\\home-services",
  paths: ["/root/homarr/api.key", "/root/gameyfin/api.key"],
  via: ["ssh pve"],
  allow: ["reference", "pipe"],
  ...o,
})

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(root, "d-"))
  events = []
  recordOk = true
})

describe("ADR 0086: masking an approved use's output", () => {
  it("masks a known value by its hash, and a long high-entropy string, and keeps hex digests and plain words", () => {
    const known = new Set([sha(`${KEY}\n`)])
    const digest = sha("anything")
    const other = "Zx8Qp2Lr7Vn4Kt1Wm9Hs3Fd6Gj0Bc5Ny"
    const out = maskOutput(`key=${KEY}\n${digest}  /root/homarr/api.key\nother ${other}\nSuccess! Data written to: secret/homarr`, known)
    expect(out.text).toBe(`key=[REDACTED:secret-exception]\n${digest}  /root/homarr/api.key\nother [REDACTED:high-entropy]\nSuccess! Data written to: secret/homarr`)
    expect(out.masked).toBe(2)
  })
})

describe("ADR 0086: the service", () => {
  it("makes one with a 24-hour default, refuses a broad one or a second of the same name, and revokes", async () => {
    const s = new SecretExceptionsService({ dataDir, audit, log: () => undefined, now: () => NOW })
    const made = await s.create(entry())
    expect(made).toMatchObject({ ok: true, value: { id: "home-ops-keys", expires: new Date(NOW + 24 * 3600_000).toISOString(), endsWithSession: true } })
    expect(await s.create(entry())).toMatchObject({ ok: false, errors: [expect.stringMatching(/already/)] })
    expect(await s.create(entry({ id: "wide", paths: ["**/*.key"] }))).toMatchObject({ ok: false })
    expect(await s.create(entry({ id: "short", hours: 2 }))).toMatchObject({ ok: true, value: { expires: new Date(NOW + 2 * 3600_000).toISOString() } })
    expect(s.list().exceptions.map((e) => `${e.id}:${e.state}`)).toEqual(["home-ops-keys:active", "short:active"])
    expect(await s.revoke("short")).toBe(true)
    expect(await s.revoke("short")).toBe(false)
    expect(s.list().exceptions.find((e) => e.id === "short")).toMatchObject({ state: "revoked", revokedWhy: "revoked on the desktop" })
  })

  it("expires by time and ends with the session that claimed it on its first approved use", async () => {
    let now = NOW
    const s = new SecretExceptionsService({ dataDir, audit, log: () => undefined, now: () => now, sshHashes: async () => new Map([["/root/homarr/api.key", sha(`${KEY}\n`)]]) })
    await s.create(entry())
    await s.approved({ sessionId: "s1", toolUseId: "t1", exceptionIds: ["home-ops-keys"], uses: [{ path: "/root/homarr/api.key", use: "pipe", where: "pve" }], channel: "desktop", cwd: root })
    expect(s.list().exceptions[0]).toMatchObject({ claimedBy: "s1", state: "claimed" })
    expect(await s.sessionEnded("s2")).toEqual([])
    expect(await s.sessionEnded("s1")).toEqual(["home-ops-keys"])
    expect(s.list().exceptions[0]).toMatchObject({ state: "revoked", revokedWhy: "the session that used it ended" })
    await s.create(entry({ id: "later" }))
    now = NOW + 25 * 3600_000
    expect(s.list().exceptions.find((e) => e.id === "later")?.state).toBe("expired")
  })

  it("masks the approved call's output with the hashes it took, and records the use", async () => {
    const s = new SecretExceptionsService({ dataDir, audit, log: () => undefined, now: () => NOW, sshHashes: async (host, paths) => new Map(paths.map((p) => [p, sha(`${KEY}\n`)] as const)) })
    await s.create(entry())
    await s.approved({ sessionId: "s1", toolUseId: "t1", exceptionIds: ["home-ops-keys"], uses: [{ path: "/root/homarr/api.key", use: "pipe", where: "pve" }], channel: "desktop", cwd: root })
    expect(s.has("t1")).toBe(true)
    const out = await s.output({ sessionId: "s1", toolUseId: "t1", tool: "Bash", input: { command: 'ssh pve "bao kv put x v=- < /root/homarr/api.key"' }, response: { stdout: `stored ${KEY}`, stderr: "" }, cwd: root })
    expect(out).toContain("[REDACTED:secret-exception]")
    expect(out).not.toContain(KEY)
    expect(s.has("t1")).toBe(false)
    expect(events.map((e) => e.event)).toEqual(["secret_exception_hashed", "secret_exception_used"])
    expect(events[1]!.input).toMatchObject({
      command: 'ssh pve "bao kv put x v=- < /root/homarr/api.key"',
      exceptions: ["home-ops-keys"],
      uses: [{ path: "/root/homarr/api.key", use: "pipe", where: "pve" }],
      approvedBy: "human-desktop",
      masked: 1,
    })
    expect(JSON.stringify(events)).not.toContain(KEY)
  })
})

describe("ADR 0086: the Policy page's routes", () => {
  it("makes one only at the computer, recorded first, and revokes", async () => {
    const s = new SecretExceptionsService({ dataDir, audit, log: () => undefined, now: () => NOW })
    const app = Fastify()
    registerSecretExceptionRoutes(app, { service: s, audit, records: () => [] })
    const remote = await app.inject({ method: "POST", url: "/api/secret-exceptions", headers: { [VIA_HEADER]: JSON.stringify({ user: "ana", signedIn: true }) }, payload: entry() })
    expect(remote.statusCode).toBe(403)
    recordOk = false
    expect((await app.inject({ method: "POST", url: "/api/secret-exceptions", payload: entry() })).statusCode).toBe(503)
    expect(s.list().exceptions).toEqual([])
    recordOk = true
    const bad = await app.inject({ method: "POST", url: "/api/secret-exceptions", payload: entry({ paths: ["*.key"] }) })
    expect(bad.statusCode).toBe(400)
    expect((await app.inject({ method: "POST", url: "/api/secret-exceptions", payload: entry() })).statusCode).toBe(200)
    expect((await app.inject({ method: "GET", url: "/api/secret-exceptions" })).json().exceptions).toHaveLength(1)
    expect((await app.inject({ method: "POST", url: "/api/secret-exceptions/home-ops-keys/revoke", payload: {} })).statusCode).toBe(200)
    expect(events.map((e) => e.event)).toEqual(["secret_exception_created", "secret_exception_created", "secret_exception_revoked"])
    await app.close()
  })
})
