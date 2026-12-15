// ADR 0089 (owner, 15 Dec): CNW's move box. A paired computer puts a move in sealed parts; another paired computer gets
// them and deletes the move; only signed, fresh, unused requests from paired computers; a move nobody collects goes
// after a day; few may wait at once; one computer cannot overwrite another's. CNW keeps ciphertext only.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { MOVE_MAX_WAITING, MOVE_TTL_MS, moveSignText } from "../src/move.js"
import { createCnw } from "../src/server.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-move-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

async function setUp(now: () => number) {
  const lines: string[] = []
  const { app } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none"), now })
  const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
  const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
  const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
  const pairOne = async (label: string) => {
    const made = await app.inject({ method: "POST", url: "/api/computers/code", headers: owner, payload: { label } })
    const keys = crypto.generateKeyPairSync("ed25519")
    const id = (await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label } })).json().computer as string
    return { id, keys }
  }
  return { app, pairOne }
}

type Who = { id: string; keys: crypto.KeyPairKeyObjectResult }
const req = (now: number, who: Who, op: "put" | "get" | "delete", id: string, part: number, extra: { blob?: string; of?: number } = {}, over: Record<string, unknown> = {}) => {
  const r = { computer: who.id, at: now, nonce: crypto.randomBytes(18).toString("base64url"), op, id, part, ...extra, ...over }
  const sig = crypto.sign(null, Buffer.from(moveSignText(r as never)), who.keys.privateKey).toString("base64url")
  return { method: "POST" as const, url: "/agent/move", payload: { ...r, sig } }
}
const ID = "moveid-0123456789abcdef"

describe("CNW's move box (ADR 0089)", () => {
  it("keeps a paired computer's sealed parts for another paired computer, which deletes them once collected", async () => {
    let now = Date.parse("2026-12-15T10:00:00Z")
    const { app, pairOne } = await setUp(() => now)
    const old = await pairOne("Old laptop")
    const fresh = await pairOne("New laptop")
    expect((await app.inject(req(now, old, "put", ID, 0, { blob: "cGFydDA", of: 2 }))).statusCode).toBe(200)
    expect((await app.inject(req(now, old, "put", ID, 1, { blob: "cGFydDE", of: 2 }))).statusCode).toBe(200)
    expect((await app.inject(req(now, fresh, "get", ID, 0))).json()).toMatchObject({ blob: "cGFydDA", of: 2, from: "Old laptop" })
    expect((await app.inject(req(now, fresh, "get", ID, 1))).json()).toMatchObject({ blob: "cGFydDE" })
    expect((await app.inject(req(now, fresh, "get", ID, 2))).statusCode).toBe(404)
    // What it keeps: the ciphertext, the count, who and when; nothing else.
    expect(fs.readdirSync(path.join(dir, "moves", ID)).sort()).toEqual(["0.part", "1.part", "meta.json"])
    expect(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, "moves", ID, "meta.json"), "utf8"))).sort()).toEqual(["at", "from", "of"])
    expect((await app.inject(req(now, fresh, "delete", ID, -1))).statusCode).toBe(200)
    expect((await app.inject(req(now, fresh, "get", ID, 0))).statusCode).toBe(404)
    now += 1
  })

  it("answers only a paired computer's signed, fresh, unused request", async () => {
    const now = Date.parse("2026-12-15T10:00:00Z")
    const { app, pairOne } = await setUp(() => now)
    const old = await pairOne("Old laptop")
    const stranger = { id: old.id, keys: crypto.generateKeyPairSync("ed25519") }
    expect((await app.inject(req(now, stranger, "put", ID, 0, { blob: "eA", of: 1 }))).statusCode).toBe(403)
    const forged = req(now, old, "put", ID, 0, { blob: "eA", of: 1 })
    expect((await app.inject({ ...forged, payload: { ...forged.payload, blob: "eQ" } })).statusCode).toBe(403)
    expect((await app.inject({ ...forged, payload: { ...forged.payload, of: 2 } })).statusCode).toBe(403)
    const once = req(now, old, "put", ID, 0, { blob: "eA", of: 1 })
    expect((await app.inject(once)).statusCode).toBe(200)
    expect((await app.inject(once)).statusCode).toBe(403)
    expect((await app.inject(req(now - 6 * 60_000, old, "get", ID, 0))).statusCode).toBe(403)
  })

  it("deletes a move nobody collects after a day, lets few wait, and never lets another computer overwrite one", async () => {
    let now = Date.parse("2026-12-15T10:00:00Z")
    const { app, pairOne } = await setUp(() => now)
    const old = await pairOne("Old laptop")
    const other = await pairOne("Another")
    expect((await app.inject(req(now, old, "put", ID, 0, { blob: "eA", of: 1 }))).statusCode).toBe(200)
    expect((await app.inject(req(now, other, "put", ID, 0, { blob: "eQ", of: 1 }))).statusCode).toBe(409)
    expect((await app.inject(req(now, other, "put", ID, 1, { blob: "eQ", of: 2 }))).statusCode).toBe(409)
    for (let i = 1; i < MOVE_MAX_WAITING; i++) expect((await app.inject(req(now, old, "put", `moveid-waiting-${i}-abcdef`, 0, { blob: "eA", of: 1 }))).statusCode).toBe(200)
    expect((await app.inject(req(now, old, "put", "moveid-one-too-many-abcdef", 0, { blob: "eA", of: 1 }))).statusCode).toBe(409)
    now += MOVE_TTL_MS + 60_000
    expect((await app.inject(req(now, other, "get", ID, 0))).statusCode).toBe(404)
    expect(fs.readdirSync(path.join(dir, "moves"))).toEqual([])
  })
})
