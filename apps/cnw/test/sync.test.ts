// E-003 (30 Nov; ADR 0040): the computers' sync box. Only a request signed by a paired computer's key reads or writes
// it, each request once and within five minutes, and CNW keeps the sealed blob, who put it and a number: nothing it
// could read.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createCnw } from "../src/server.js"
import { signText } from "../src/sync.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-sync-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe("the computers' sync box (E-003)", () => {
  it("takes and gives a sealed blob only for a paired computer's signed, fresh, unused request", async () => {
    const lines: string[] = []
    let now = Date.parse("2026-11-30T10:00:00Z")
    const { app } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none"), now: () => now })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    const pairOne = async (label: string) => {
      const made = await app.inject({ method: "POST", url: "/api/computers/code", headers: owner, payload: { label } })
      const keys = crypto.generateKeyPairSync("ed25519")
      const id = (await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label } })).json().computer as string
      return { id, keys }
    }
    const pc = await pairOne("PC")
    const mac = await pairOne("Mac")
    const stranger = crypto.generateKeyPairSync("ed25519")
    const req = (who: { id: string; keys: crypto.KeyPairKeyObjectResult }, op: "put" | "get", blob?: string, over: Record<string, unknown> = {}) => {
      const r = { computer: who.id, at: now, nonce: crypto.randomBytes(18).toString("base64url"), op, kind: "rules", ...(blob ? { blob } : {}), ...over }
      const sig = crypto.sign(null, Buffer.from(signText(r as never)), who.keys.privateKey).toString("base64url")
      return { method: "POST" as const, url: "/agent/sync", payload: { ...r, sig } }
    }

    expect((await app.inject(req(mac, "get"))).json()).toEqual({ seq: 0 })
    expect((await app.inject(req(pc, "put", "c2VhbGVk"))).json()).toEqual({ seq: 1 })
    const got = (await app.inject(req(mac, "get"))).json()
    expect(got).toMatchObject({ blob: "c2VhbGVk", seq: 1, from: pc.id })

    // Not a paired computer's key, or signed over something else: refused alike.
    expect((await app.inject(req({ id: pc.id, keys: stranger }, "put", "eA"))).statusCode).toBe(403)
    const forged = req(pc, "put", "c2VhbGVk")
    expect((await app.inject({ ...forged, payload: { ...forged.payload, blob: "b3RoZXI" } })).statusCode).toBe(403)
    expect((await app.inject(req({ id: "no-such", keys: pc.keys }, "get"))).statusCode).toBe(403)
    // Once only, and fresh.
    const once = req(pc, "get")
    expect((await app.inject(once)).statusCode).toBe(200)
    expect((await app.inject(once)).statusCode).toBe(403)
    const stale = req(pc, "get", undefined, { at: now - 6 * 60_000 })
    expect((await app.inject(stale)).statusCode).toBe(403)
    now += 1000
    // What it keeps is the ciphertext, who put it and a number.
    const kept = JSON.parse(fs.readFileSync(path.join(dir, "sync.json"), "utf8")) as { items: Record<string, Record<string, unknown>> }
    expect(Object.keys(kept.items.rules!).sort()).toEqual(["at", "blob", "from", "seq"])
    // A computer that is unpaired can no longer use it.
    await app.inject({ method: "DELETE", url: `/api/computers/${mac.id}`, headers: owner })
    expect((await app.inject(req(mac, "get"))).statusCode).toBe(403)
    await app.close()
  })
})
