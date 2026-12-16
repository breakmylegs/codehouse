// ADR 0090 (owner, 15 Dec): CNW's part in Bring in from another computer. A computer's encryption key only from a signed
// request, and only an X25519 key; peers are the other paired computers; a transfer asks the source to serve with the
// receiving computer's key and the check; ready asks the receiving computer to collect; only the source may say ready;
// on CNW's page, an owner, signed in within five minutes.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify from "fastify"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { Computer } from "../src/pairing.js"
import { createCnw } from "../src/server.js"
import { agentSignText, matchCheck, registerTransferRoutes } from "../src/transfer.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-transfer-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const newComputer = (id: string, label: string) => {
  const keys = crypto.generateKeyPairSync("ed25519")
  return { c: { id, label, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), pairedAt: "2026-12-15T10:00:00Z" } as Computer & { encKey?: string }, keys }
}
const encKey = () => crypto.generateKeyPairSync("x25519").publicKey.export({ format: "der", type: "spki" }).toString("base64url")

describe("CNW's transfers (ADR 0090)", () => {
  it("takes keys from signed requests, asks the source to serve and the receiving computer to collect", async () => {
    const now = Date.parse("2026-12-15T10:00:00Z")
    const old = newComputer("old-id", "Old laptop")
    const fresh = newComputer("new-id", "New laptop")
    const list = [old.c, fresh.c]
    const calls: Array<{ to: string; path: string; body: Record<string, unknown> }> = []
    const app = Fastify()
    registerTransferRoutes(app, {
      dataDir: dir,
      computers: () => list,
      setEncKey: (id, key) => void (list.find((c) => c.id === id)!.encKey = key),
      online: () => true,
      http: async (to, r) => (calls.push({ to, path: r.path, body: JSON.parse(r.body!) }), { status: 200, body: Buffer.from("{}") }),
      record: () => undefined,
      now: () => now,
    })
    const signed = (who: ReturnType<typeof newComputer>, route: string, payload: unknown, over: Record<string, unknown> = {}) => {
      const r = { computer: who.c.id, at: now, nonce: crypto.randomBytes(18).toString("base64url"), payload: JSON.stringify(payload), ...over }
      const sig = crypto.sign(null, Buffer.from(agentSignText(route, r as never)), who.keys.privateKey).toString("base64url")
      return { method: "POST" as const, url: route, payload: { ...r, sig } }
    }

    // A key: signed by the computer, and only an X25519 key.
    expect((await app.inject(signed(fresh, "/agent/enc-key", { publicKey: fresh.c.publicKey }))).statusCode).toBe(422)
    const key = encKey()
    const forged = signed(fresh, "/agent/enc-key", { publicKey: key })
    expect((await app.inject({ ...forged, payload: { ...forged.payload, computer: old.c.id } })).statusCode).toBe(403)
    expect((await app.inject(signed(fresh, "/agent/enc-key", { publicKey: key }))).statusCode).toBe(200)
    expect(fresh.c.encKey).toBe(key)
    const once = signed(fresh, "/agent/peers", {})
    expect((await app.inject(once)).json().computers).toEqual([{ id: "old-id", label: "Old laptop", online: true, hasKey: false }])
    expect((await app.inject(once)).statusCode).toBe(403)

    // The new laptop asks; the old one is asked to serve, with the new one's key and the check.
    const asked = (await app.inject(signed(fresh, "/agent/transfer", { from: "old-id", kinds: ["prompts", "bogus"], secrets: true }))).json()
    expect(asked.check).toBe(matchCheck(key, asked.id))
    expect(calls[0]).toMatchObject({ to: "old-id", path: "/api/transfer/serve", body: { toKey: key, kinds: ["prompts"], secrets: true, check: asked.check } })
    // Only the source may say ready; then the new one is asked to collect.
    expect((await app.inject(signed(fresh, "/agent/transfer-ready", { id: asked.id, set: "a", eph: "e", parts: 2 }))).statusCode).toBe(404)
    expect((await app.inject(signed(old, "/agent/transfer-ready", { id: asked.id, set: "a", eph: "e", parts: 2 }))).statusCode).toBe(200)
    expect(calls[1]).toMatchObject({ to: "new-id", path: "/api/transfer/collect", body: { id: asked.id, set: "a", eph: "e", parts: 2, check: asked.check } })
    // Secrets refused on the source: nothing collected.
    expect((await app.inject(signed(old, "/agent/transfer-ready", { id: asked.id, set: "s", refused: true }))).statusCode).toBe(200)
    expect(calls).toHaveLength(2)
    // A receiving computer without a key cannot be sent to.
    expect((await app.inject(signed(old, "/agent/transfer", { from: "new-id", kinds: ["prompts"], secrets: false }))).json().error).toMatch(/no key here yet/)
    await app.close()
  })

  it("answers the source's ready at once, even while the receiving computer is slow to answer", async () => {
    const now = Date.parse("2026-12-15T10:00:00Z")
    const old = newComputer("old-id", "Old laptop")
    const fresh = newComputer("new-id", "New laptop")
    fresh.c.encKey = encKey()
    let answer: (v: { status: number; body: Buffer }) => void = () => undefined
    const app = Fastify()
    const t = registerTransferRoutes(app, {
      dataDir: dir,
      computers: () => [old.c, fresh.c],
      setEncKey: () => undefined,
      online: () => true,
      http: async (_to, r) => (r.path === "/api/transfer/collect" ? new Promise((res) => (answer = res)) : { status: 200, body: Buffer.from("{}") }),
      record: () => undefined,
      now: () => now,
    })
    const signed = (who: ReturnType<typeof newComputer>, route: string, payload: unknown) => {
      const r = { computer: who.c.id, at: now, nonce: crypto.randomBytes(18).toString("base64url"), payload: JSON.stringify(payload) }
      const sig = crypto.sign(null, Buffer.from(agentSignText(route, r as never)), who.keys.privateKey).toString("base64url")
      return { method: "POST" as const, url: route, payload: { ...r, sig } }
    }
    const asked = (await app.inject(signed(fresh, "/agent/transfer", { from: "old-id", kinds: ["prompts"], secrets: true }))).json()
    const ready = await Promise.race([app.inject(signed(old, "/agent/transfer-ready", { id: asked.id, set: "s", eph: "e", parts: 1 })), new Promise<"waited">((r) => setTimeout(() => r("waited"), 2000))])
    expect(ready).not.toBe("waited")
    expect((ready as { statusCode: number }).statusCode).toBe(200)
    answer({ status: 200, body: Buffer.from("{}") })
    await new Promise((r) => setTimeout(r, 20))
    expect(t.list().find((x) => x.id === asked.id)?.state).toBe("secrets delivered")
    await app.close()
  })

  it("keeps two in step: a push only between a pair, with the receiving key, never secrets, collected with who sent it", async () => {
    const now = Date.parse("2026-12-15T10:00:00Z")
    const old = newComputer("old-id", "Old laptop")
    const fresh = newComputer("new-id", "New laptop")
    const other = newComputer("mac-id", "Mac")
    old.c.encKey = encKey()
    fresh.c.encKey = encKey()
    other.c.encKey = encKey()
    const list = [old.c, fresh.c, other.c]
    const calls: Array<{ to: string; path: string; body: Record<string, unknown> }> = []
    const app = Fastify()
    const t = registerTransferRoutes(app, {
      dataDir: dir,
      computers: () => list,
      setEncKey: () => undefined,
      online: () => true,
      http: async (to, r) => (calls.push({ to, path: r.path, body: JSON.parse(r.body!) }), { status: 200, body: Buffer.from("{}") }),
      record: () => undefined,
      now: () => now,
    })
    const signed = (who: ReturnType<typeof newComputer>, route: string, payload: unknown) => {
      const r = { computer: who.c.id, at: now, nonce: crypto.randomBytes(18).toString("base64url"), payload: JSON.stringify(payload) }
      const sig = crypto.sign(null, Buffer.from(agentSignText(route, r as never)), who.keys.privateKey).toString("base64url")
      return { method: "POST" as const, url: route, payload: { ...r, sig } }
    }

    // Not a pair: refused.
    expect((await app.inject(signed(old, "/agent/transfer-push", { to: "new-id" }))).statusCode).toBe(403)
    // The new laptop keeps itself in step with the old one; both see it in their peers.
    expect((await app.inject(signed(fresh, "/agent/in-step", { peer: "old-id", kinds: ["prompts", "memory", "bogus"], on: true }))).statusCode).toBe(200)
    expect(t.pairs()).toMatchObject([{ a: "new-id", b: "old-id", kinds: ["prompts", "memory"] }])
    const peers = (await app.inject(signed(old, "/agent/peers", {}))).json().computers
    expect(peers.find((c: { id: string }) => c.id === "new-id").inStep).toEqual(["prompts", "memory"])
    expect(peers.find((c: { id: string }) => c.id === "mac-id").inStep).toBeUndefined()
    // The old one pushes: the new one's key and a check; never secrets; ready makes the new one collect, naming the sender.
    const pushed = (await app.inject(signed(old, "/agent/transfer-push", { to: "new-id" }))).json()
    expect(pushed).toMatchObject({ toKey: fresh.c.encKey, toLabel: "New laptop", check: matchCheck(fresh.c.encKey!, pushed.id) })
    expect(t.list().find((x) => x.id === pushed.id)).toMatchObject({ from: "old-id", to: "new-id", secrets: false, kinds: ["prompts", "memory"] })
    expect((await app.inject(signed(old, "/agent/transfer-ready", { id: pushed.id, set: "a", eph: "e", parts: 1 }))).statusCode).toBe(200)
    expect(calls.at(-1)).toMatchObject({ to: "new-id", path: "/api/transfer/collect", body: { id: pushed.id, from: "old-id" } })
    // Not to a third computer, and not after it stops.
    expect((await app.inject(signed(old, "/agent/transfer-push", { to: "mac-id" }))).statusCode).toBe(403)
    expect((await app.inject(signed(old, "/agent/in-step", { peer: "new-id", kinds: [], on: false }))).statusCode).toBe(200)
    expect((await app.inject(signed(old, "/agent/transfer-push", { to: "new-id" }))).statusCode).toBe(403)
    await app.close()
  })

  it("on CNW's page: an owner only, signed in within five minutes", async () => {
    let now = Date.parse("2026-12-15T10:00:00Z")
    const lines: string[] = []
    const { app } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none"), now: () => now })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    expect((await app.inject({ method: "GET", url: "/api/transfers", headers: owner })).json()).toMatchObject({ transfers: [], computers: [] })
    expect((await app.inject({ method: "POST", url: "/api/transfers" })).statusCode).toBeGreaterThanOrEqual(401)
    now += 6 * 60_000
    const stale = await app.inject({ method: "POST", url: "/api/transfers", headers: owner, payload: { from: "a", to: "b", kinds: ["prompts"], secrets: false } })
    expect(stale.statusCode).toBe(428)
    expect(stale.json().reauth).toBe(true)
    const keep = await app.inject({ method: "PUT", url: "/api/transfers/in-step", headers: owner, payload: { a: "a", b: "b", kinds: ["prompts"], on: true } })
    expect(keep.statusCode).toBe(428)
    expect((await app.inject({ method: "PUT", url: "/api/transfers/in-step", payload: { a: "a", b: "b", kinds: ["prompts"], on: true } })).statusCode).toBeGreaterThanOrEqual(401)
    await app.close()
  })
})
