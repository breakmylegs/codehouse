// O64 (30 Nov; ADR 0046): a dead pairing can be removed, and is revoked everywhere it could prove itself; pairings of
// the same name are told apart; and one that never connected while a newer pairing of the same computer has is removed
// by itself after the days set, and only then. End to end against a real CNW server.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createCnw } from "../src/server.js"
import { signText } from "../src/sync.js"
import { duePairings, newerOf, readStale, sameComputer, staleSince } from "../src/pairings.js"

const DAY = 24 * 60 * 60_000
let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-pairings-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

async function server() {
  const lines: string[] = []
  const clock = { now: Date.parse("2026-11-30T09:00:00Z") }
  const cnw = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none"), now: () => clock.now })
  const { app, hub, staleLook } = cnw
  const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
  const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
  const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
  const pairOne = async (label: string, machine?: string) => {
    clock.now += 60_000
    const made = await app.inject({ method: "POST", url: "/api/computers/code", headers: owner, payload: { label } })
    const keys = crypto.generateKeyPairSync("ed25519")
    const r = await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label, ...(machine ? { machine } : {}) } })
    return { id: r.json().computer as string, keys }
  }
  /** A computer's connection: its handshake, and how it was closed. */
  const connect = (who: { id: string; keys: crypto.KeyPairKeyObjectResult }) => {
    const closed: number[] = []
    const sock = {
      send: (d: string) => {
        const m = JSON.parse(d) as Record<string, unknown>
        if (m.type === "challenge") hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: who.id, protocol: 2, signature: crypto.sign(null, Buffer.from(m.challenge as string), who.keys.privateKey).toString("base64url") }))
      },
      close: (c?: number) => void closed.push(c ?? 0),
    }
    hub.agentOpened(sock)
    return { sock, closed }
  }
  const sync = (who: { id: string; keys: crypto.KeyPairKeyObjectResult }) => {
    const r = { computer: who.id, at: clock.now, nonce: crypto.randomBytes(18).toString("base64url"), op: "get" as const, kind: "rules" }
    return app.inject({ method: "POST", url: "/agent/sync", payload: { ...r, sig: crypto.sign(null, Buffer.from(signText(r)), who.keys.privateKey).toString("base64url") } })
  }
  const audit = async () => ((await app.inject({ method: "GET", url: "/api/audit", headers: owner })).json().entries ?? []) as Array<{ user: string; action: string; detail: string }>
  const row = (id: string) => hub.status().find((c) => c.id === id)
  return { app, hub, clock, owner, pairOne, connect, sync, audit, row, staleLook }
}

describe("telling pairings apart (O64)", () => {
  it("matches by machine identity when both have one, else by name, and finds the newer and the stale", () => {
    const c = (id: string, pairedAt: string, more: Record<string, string> = {}) => ({ id, label: "Laptop", publicKey: "k", pairedAt, ...more })
    expect(sameComputer(c("a", "1", { machine: "m1" }), c("b", "2", { machine: "m2" }))).toBe(false)
    expect(sameComputer(c("a", "1"), { ...c("b", "2"), label: " laptop " })).toBe(true)
    const old = c("a", "2026-11-01T00:00:00Z")
    const fresh = c("b", "2026-11-02T00:00:00Z", { firstSeenAt: "2026-11-02T01:00:00Z" })
    expect(newerOf(old, [old, fresh])?.id).toBe("b")
    expect(newerOf(fresh, [old, fresh])).toBeUndefined()
    const t = Date.parse("2026-11-02T01:00:00Z")
    expect(staleSince(old, [old, fresh], t + 6 * DAY, 7)).toEqual({ since: t, due: false })
    expect(staleSince(old, [old, fresh], t + 7 * DAY, 7)?.due).toBe(true)
    expect(duePairings([old, fresh], t + 8 * DAY, { on: false, days: 7 })).toEqual([])
    expect(readStale(undefined)).toEqual({ on: true, days: 7 })
    expect(readStale({ on: false, days: 0 })).toEqual({ on: false, days: 7 })
  })
})

describe("a dead pairing, end to end (O64)", () => {
  it("removes the pairing that never connected, keeps the live one and its history, refuses the old key everywhere, and records it", async () => {
    const x = await server()
    const first = await x.pairOne("Laptop", "machine-aaaa1111")
    const second = await x.pairOne("Laptop", "machine-aaaa1111")
    x.connect(second)
    expect(x.row(second.id)).toMatchObject({ online: true })
    expect(x.row(first.id)).toMatchObject({ online: false, newer: true, staleSince: expect.any(Number) })
    expect(x.row(first.id)).not.toHaveProperty("lastSeen")
    expect(x.row(second.id)?.newer).toBeUndefined()
    expect(x.hub.history(second.id)).toEqual([expect.objectContaining({ event: "connected" })])

    expect((await x.app.inject({ method: "DELETE", url: `/api/computers/${first.id}`, headers: x.owner })).statusCode).toBe(200)
    expect(x.row(first.id)).toBeUndefined()
    expect(x.row(second.id)).toMatchObject({ online: true })
    expect(x.hub.history(second.id)).toHaveLength(1)
    // The first pairing's key is refused on connecting and on sync.
    expect(x.connect(first).closed).toEqual([4401])
    expect((await x.sync(first)).statusCode).toBe(403)
    expect((await x.sync(second)).statusCode).toBe(200)
    const removed = (await x.audit()).find((e) => e.action === "computer-removed")
    expect(removed).toMatchObject({ user: "ana@example.com" })
    expect(removed?.detail).toContain(first.id)
    expect(removed?.detail).toContain("Laptop")
    expect(removed?.detail).toMatch(/paired 2026-11-30T09:01:00/)
    expect(removed?.detail).toContain("never connected")
    // Without a sign-in, nothing is removed.
    expect((await x.app.inject({ method: "DELETE", url: `/api/computers/${second.id}` })).statusCode).not.toBe(200)
    await x.app.close()
  })

  it("closes a connection that is open when its pairing is removed", async () => {
    const x = await server()
    const one = await x.pairOne("Desk")
    const live = x.connect(one)
    expect((await x.app.inject({ method: "DELETE", url: `/api/computers/${one.id}`, headers: x.owner })).statusCode).toBe(200)
    expect(live.closed).toContain(4403)
    await x.app.close()
  })

  it("removes a stale pairing by itself only after the days, and only when a newer pairing has connected", async () => {
    const x = await server()
    const old = await x.pairOne("Laptop", "machine-bbbb2222")
    const fresh = await x.pairOne("Laptop", "machine-bbbb2222")
    // Neither has connected: not stale, however long it waits.
    // The hourly look, run here (the owner's sign-in would not last the days the clock moves).
    const look = () => x.staleLook()
    expect((await x.app.inject({ method: "PUT", url: "/api/server/pairings", headers: x.owner, payload: { on: true, days: 7 } })).statusCode).toBe(200)
    x.clock.now += 30 * DAY
    look()
    expect(x.row(old.id)).toBeDefined()
    // It is the older pairing, but not stale until the newer one has connected.
    expect(x.row(old.id)?.newer).toBe(true)
    expect(x.row(old.id)?.staleSince).toBeUndefined()
    // The newer one connects: the old one is stale from then, removed only once 7 days have passed.
    x.connect(fresh)
    x.clock.now += 6 * DAY
    look()
    expect(x.row(old.id)).toBeDefined()
    x.clock.now += DAY
    look()
    expect(x.row(old.id)).toBeUndefined()
    expect(x.row(fresh.id)).toMatchObject({ online: true })
    // The audit log as kept (the owner's sign-in has run out while the clock moved).
    const kept = JSON.parse(fs.readFileSync(path.join(dir, "audit.json"), "utf8")) as { entries: Array<{ user: string; action: string; detail: string }> }
    const auto = kept.entries.find((e) => e.action === "computer-removed")
    expect(auto).toMatchObject({ user: "Neighbourhood Watch" })
    expect(auto?.detail).toContain(old.id)
    await x.app.close()
  })
})
