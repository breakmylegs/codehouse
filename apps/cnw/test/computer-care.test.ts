// O56, feature 3 (owner, 25 Nov; ADR 0029): an out-of-date computer is told to update through its own in-app updater,
// getting the update ready unless "now" is chosen, by an owner or an admin only; and a person is signed out on every
// device, by themselves or by an owner or admin (only an owner signs an owner out).
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createCnw } from "../src/server.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-care-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

async function setup() {
  const lines: string[] = []
  const { app, hub } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none") })
  const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
  const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
  const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
  const invite = async (email: string, role: string) => {
    const inv = await app.inject({ method: "POST", url: "/api/people/invite", headers: owner, payload: { email, role } })
    const acc = await app.inject({ method: "POST", url: "/api/invite/accept", payload: { token: new URL(inv.json().link).hash.slice(8), password: "a long password here" } })
    return { cookie: String(acc.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": acc.json().csrf as string }
  }
  return { app, hub, owner, invite }
}

describe("telling a computer to update (O56, 3)", () => {
  it("gets the update ready by default, updates now when asked, and is for an owner or an admin only", async () => {
    const { app, hub, owner, invite } = await setup()
    const made = await app.inject({ method: "POST", url: "/api/computers/code", headers: owner, payload: { label: "Laptop" } })
    const keys = crypto.generateKeyPairSync("ed25519")
    const id = (await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label: "Laptop" } })).json().computer as string
    const calls: Array<{ method: string; path: string; body?: string }> = []
    let status = { canInstall: true, available: true, latest: { version: "2.0.700" } }
    const sock = {
      send: (d: string) => {
        const m = JSON.parse(d) as Record<string, unknown>
        if (m.type === "challenge") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: id, protocol: 2, signature: crypto.sign(null, Buffer.from(m.challenge as string), keys.privateKey).toString("base64url") })))
        if (m.type === "http") {
          calls.push({ method: String(m.method), path: String(m.path), ...(m.body ? { body: String(m.body) } : {}) })
          const answer = m.path === "/api/update/check" ? status : { phase: "preparing" }
          queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "http_reply", id: m.id, status: 200, body: Buffer.from(JSON.stringify(answer)).toString("base64") })))
        }
      },
      close: () => undefined,
    }
    hub.agentOpened(sock)
    await new Promise((r) => setTimeout(r, 10))
    const update = (h: Record<string, string>, now?: boolean) => app.inject({ method: "POST", url: `/api/computers/${id}/update`, headers: h, payload: now === undefined ? {} : { now } })

    const ready = await update(owner)
    expect(ready.statusCode).toBe(200)
    expect(ready.json().sent).toMatch(/getting 2\.0\.700 ready/)
    expect(calls.map((c) => c.path)).toEqual(["/api/update/check", "/api/update/prepare"])
    expect(JSON.parse(calls[1]!.body!)).toEqual({ version: "2.0.700" })
    calls.length = 0
    expect((await update(owner, true)).json().sent).toMatch(/updating to 2\.0\.700 and will restart/)
    expect(calls.map((c) => c.path)).toEqual(["/api/update/check", "/api/update/install"])
    // Nothing newer: nothing taken.
    calls.length = 0
    status = { canInstall: true, available: false, latest: { version: "2.0.700" } }
    expect((await update(owner)).json().sent).toMatch(/has the newest/)
    expect(calls.map((c) => c.path)).toEqual(["/api/update/check"])
    // An approver or a viewer cannot.
    for (const role of ["approver", "viewer"]) {
      const h = await invite(`${role}@example.com`, role)
      expect((await update(h)).statusCode).toBe(403)
    }
    const audit = (await app.inject({ method: "GET", url: "/api/audit", headers: { cookie: owner.cookie } })).json().entries as Array<{ action: string }>
    expect(audit.map((e) => e.action)).toEqual(expect.arrayContaining(["computer-update-ready", "computer-update-now"]))
    await app.close()
  })
})

describe("signing a person out everywhere (O56, 3)", () => {
  it("lets you sign yourself out everywhere, an admin sign others out, and only an owner sign an owner out", async () => {
    const { app, owner, invite } = await setup()
    const admin = await invite("ad@example.com", "admin")
    const bo = await invite("bo@example.com", "approver")
    const board = (h: Record<string, string>) => app.inject({ method: "GET", url: "/api/board", headers: { cookie: h.cookie } })
    const signout = (h: Record<string, string>, who: string) => app.inject({ method: "POST", url: `/api/people/${encodeURIComponent(who)}/signout`, headers: h })
    // An approver cannot sign someone else out.
    expect((await signout(bo, "ad@example.com")).statusCode).toBe(403)
    // An admin cannot sign an owner out; an owner can sign an admin out.
    expect((await signout(admin, "ana@example.com")).statusCode).toBe(403)
    expect((await board(owner)).statusCode).toBe(200)
    expect((await signout(owner, "ad@example.com")).statusCode).toBe(200)
    expect((await board(admin)).statusCode).toBe(401)
    // Anyone signs themselves out everywhere.
    expect((await signout(bo, "bo@example.com")).statusCode).toBe(200)
    expect((await board(bo)).statusCode).toBe(401)
    const audit = (await app.inject({ method: "GET", url: "/api/audit", headers: { cookie: owner.cookie } })).json().entries as Array<{ action: string; detail: string }>
    expect(audit.filter((e) => e.action === "signed-out-everywhere").map((e) => e.detail)).toEqual(["themselves, on every device", "ad@example.com, on every device"])
    await app.close()
  })
})
