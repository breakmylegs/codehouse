// O56, feature 2b (owner, 25 Nov; ADR 0028): Approve and Deny on a Web Push notification. A push for a request newly
// waiting carries single-use codes, inside the encrypted push only: Deny always, Approve only under High. A code answers
// exactly what CNW issued it for, once (its sibling goes with it), only for someone whose role still answers, and Approve
// is refused if the request is High or over when it is used. Someone whose role only looks gets no buttons.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { PushCodes } from "../src/push-codes.js"
import { createCnw } from "../src/server.js"
import type { Subscription } from "../src/webpush.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-pushact-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

/** A browser's subscription: its own key pair and auth secret, as PushManager.subscribe makes them (webpush.test.ts). */
function browser(endpoint = "https://fcm.googleapis.com/fcm/send/abc123") {
  const ecdh = crypto.createECDH("prime256v1")
  ecdh.generateKeys()
  const auth = crypto.randomBytes(16)
  const sub: Subscription = { endpoint, keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } }
  /** RFC 8291, the receiving side. */
  const decrypt = (body: Buffer): string => {
    const salt = body.subarray(0, 16)
    const idlen = body.readUInt8(20)
    const asPublic = body.subarray(21, 21 + idlen)
    const shared = ecdh.computeSecret(asPublic)
    const h = (k: Buffer, d: Buffer) => crypto.createHmac("sha256", k).update(d).digest()
    const ikm = h(h(auth, shared), Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), asPublic, Buffer.from([1])])).subarray(0, 32)
    const prk = h(salt, ikm)
    const cek = h(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0"), Buffer.from([1])])).subarray(0, 16)
    const nonce = h(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0"), Buffer.from([1])])).subarray(0, 12)
    const rest = body.subarray(21 + idlen)
    const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce)
    d.setAuthTag(rest.subarray(rest.length - 16))
    const plain = Buffer.concat([d.update(rest.subarray(0, rest.length - 16)), d.final()])
    return plain.subarray(0, plain.length - 1).toString("utf8")
  }
  return { sub, decrypt }
}

describe("push codes (O56, 2b)", () => {
  it("issues Deny always and Approve only under High, each used once with its sibling, and none after ten minutes", () => {
    let now = 0
    const codes = new PushCodes(() => now)
    const low = codes.issue("ana", "c1", "r1", 50)
    expect(low.allow).toBeTruthy()
    expect(codes.issue("ana", "c1", "r2", 70).allow).toBeUndefined()
    expect(codes.use(low.allow!)).toMatchObject({ user: "ana", computer: "c1", requestId: "r1", decision: "allow" })
    expect(codes.use(low.allow!)).toBeUndefined()
    expect(codes.use(low.deny)).toBeUndefined()
    const late = codes.issue("ana", "c1", "r3", 10)
    now = 10 * 60_000 + 1
    expect(codes.use(late.deny)).toBeUndefined()
    expect(codes.use("nonsense")).toBeUndefined()
  })
})

type Told = { tag: string; actions?: Array<{ action: string }>; codes?: { allow?: string; deny: string } }

describe("Approve and Deny from a notification (O56, 2b)", () => {
  it("answers once, as the person it was for, with the risk read again, and gives a viewer no buttons", async () => {
    const lines: string[] = []
    const posts: Array<{ url: string; body: Buffer }> = []
    const { app, hub, pushLook } = await createCnw({
      dataDir: dir,
      publicUrl: "https://cnw.home.arpa",
      log: (l) => void lines.push(l),
      webDir: path.join(dir, "none"),
      post: async (url, init) => (posts.push({ url, body: init.body }), { status: 201 }),
    })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    const made = await app.inject({ method: "POST", url: "/api/computers/code", headers: owner, payload: { label: "Laptop" } })
    const keys = crypto.generateKeyPairSync("ed25519")
    const id = (await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label: "Laptop" } })).json().computer as string
    let waiting: unknown[] = []
    const commands: Array<Record<string, unknown>> = []
    const sock = {
      send: (d: string) => {
        const m = JSON.parse(d) as Record<string, unknown>
        if (m.type === "challenge") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: id, protocol: 2, signature: crypto.sign(null, Buffer.from(m.challenge as string), keys.privateKey).toString("base64url") })))
        if (m.type === "http") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "http_reply", id: m.id, status: 200, body: Buffer.from(JSON.stringify({ sessions: [], pending: waiting, health: {} })).toString("base64") })))
        if (m.type === "command") commands.push(m)
      },
      close: () => undefined,
    }
    hub.agentOpened(sock)
    await new Promise((r) => setTimeout(r, 10))
    const req = (rid: string, risk: number) => ({ request: { id: rid, toolName: "Bash", input: { command: "ls" }, project: "billing", verdict: { risk }, createdAt: new Date().toISOString() } })
    const a = browser()
    expect((await app.inject({ method: "POST", url: "/api/push/subscribe", headers: owner, payload: { subscription: a.sub } })).statusCode).toBe(200)
    // A viewer who sees every computer.
    const v = browser("https://updates.push.services.mozilla.com/wpush/v2/vi")
    const inv = await app.inject({ method: "POST", url: "/api/people/invite", headers: owner, payload: { email: "vi@example.com", role: "viewer" } })
    const acc = await app.inject({ method: "POST", url: "/api/invite/accept", payload: { token: new URL(inv.json().link).hash.slice(8), password: "a long password here" } })
    const vi = { cookie: String(acc.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": acc.json().csrf as string }
    expect((await app.inject({ method: "POST", url: "/api/push/subscribe", headers: vi, payload: { subscription: v.sub } })).statusCode).toBe(200)

    await pushLook()
    waiting = [req("r1", 50), req("r2", 80)]
    await pushLook()
    const told = (sub: Subscription, dec: (b: Buffer) => string): Told[] => posts.filter((p) => p.url === sub.endpoint).map((p) => JSON.parse(dec(p.body)) as Told)
    const mine = told(a.sub, a.decrypt)
    const r1 = mine.find((x) => x.tag.endsWith("/r1"))!
    const r2 = mine.find((x) => x.tag.endsWith("/r2"))!
    expect(r1.actions?.map((x) => x.action)).toEqual(["allow", "deny"])
    expect(r2.actions?.map((x) => x.action)).toEqual(["deny"])
    expect(r2.codes?.allow).toBeUndefined()
    // The viewer is told, with no buttons.
    const theirs = told(v.sub, v.decrypt)
    expect(theirs.length).toBeGreaterThan(0)
    expect(theirs.every((x) => !x.actions && !x.codes)).toBe(true)

    // Approve, from the service worker: no cookie and no CSRF token, the code alone.
    const act = (c: string, origin = "https://cnw.home.arpa") => app.inject({ method: "POST", url: "/api/push/act", headers: { origin }, payload: { code: c } })
    expect((await act(r1.codes!.allow!)).statusCode).toBe(200)
    expect(commands).toEqual([{ type: "command", from: "ana@example.com", signedIn: false, data: { command: { type: "approve", requestId: "r1" } } }])
    expect((await act(r1.codes!.allow!)).statusCode).toBe(410)
    expect((await act(r1.codes!.deny)).statusCode).toBe(410)
    // Another site's page cannot use one.
    expect((await act(r2.codes!.deny, "https://evil.example")).statusCode).toBe(403)
    expect((await act(r2.codes!.deny)).statusCode).toBe(200)
    expect(commands.at(-1)).toMatchObject({ data: { command: { type: "deny", requestId: "r2" } } })

    // A request that rose to High after its push: Approve is refused, whatever the code says.
    waiting = [req("r1", 50), req("r2", 80), req("r3", 40)]
    await pushLook()
    const r3 = told(a.sub, a.decrypt).find((x) => x.tag.endsWith("/r3"))!
    waiting = [req("r3", 75)]
    expect((await act(r3.codes!.allow!)).statusCode).toBe(403)
    expect(commands).toHaveLength(2)
    // Each answer is in the audit log, as from a notification.
    const audit = (await app.inject({ method: "GET", url: "/api/audit", headers: { cookie: owner.cookie } })).json().entries as Array<{ action: string; detail: string }>
    expect(audit.filter((e) => e.action === "push-allow" || e.action === "push-deny").map((e) => e.action)).toEqual(["push-deny", "push-allow"])
    expect(audit.find((e) => e.action === "push-allow")!.detail).toMatch(/from a notification/)
    await app.close()
  })
})
