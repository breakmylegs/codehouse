// Owner, 11 Dec: "I dont see a way to be able to change my password in CNW." Changed on You, signed in, with the
// password you have now (and a code from your app with a second factor); every other device is signed out, this one
// stays; tries are throttled like signing in; and it is in the account's activity.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createCnw } from "../src/server.js"
import { codeAt, unbase32 } from "../src/totp.js"

const ORIGIN = "https://192.168.1.225"
const PW = "a long password here"
const NEW = "another long password"
let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-pw-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

async function setUp(now: () => number = Date.now) {
  const lines: string[] = []
  const { app } = await createCnw({ dataDir: dir, publicUrl: ORIGIN, log: (l) => void lines.push(l), webDir: path.join(dir, "none"), now })
  const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
  const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: PW } })
  const headers = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
  return { app, headers, lines }
}
const signIn = (app: Awaited<ReturnType<typeof setUp>>["app"], password: string) =>
  app.inject({ method: "POST", url: "/api/login", payload: { login: "ana@example.com", password } })

describe("changing your password on You (owner, 11 Dec)", () => {
  it("needs the password you have now, keeps this device signed in and signs every other out", async () => {
    const { app, headers, lines } = await setUp()
    const other = await signIn(app, PW)
    const otherHeaders = { cookie: String(other.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": other.json().csrf as string }
    const change = (payload: Record<string, unknown>, h = headers) => app.inject({ method: "POST", url: "/api/account/password", headers: h, payload })

    expect((await change({ current: "not my password", password: NEW })).statusCode).toBe(403)
    expect((await change({ current: PW, password: "short" })).statusCode).toBe(422)
    expect((await change({ current: PW, password: PW })).statusCode).toBe(422)
    expect((await change({ current: PW, password: NEW })).statusCode).toBe(200)

    // The old password no longer signs in; the new one does.
    expect((await signIn(app, PW)).statusCode).toBe(401)
    expect((await signIn(app, NEW)).statusCode).toBe(200)
    // This device is still signed in; the other one is not.
    expect((await app.inject({ method: "GET", url: "/api/me", headers })).json()).toMatchObject({ access: "user" })
    expect((await app.inject({ method: "GET", url: "/api/me", headers: otherHeaders })).json().access).not.toBe("user")
    expect(lines.join("\n")).toContain("Password changed for")
    await app.close()
  })

  it("is for a signed-in person only, with the page's own token", async () => {
    const { app, headers } = await setUp()
    expect((await app.inject({ method: "POST", url: "/api/account/password", payload: { current: PW, password: NEW } })).statusCode).toBeGreaterThanOrEqual(401)
    expect((await app.inject({ method: "POST", url: "/api/account/password", headers: { cookie: headers.cookie }, payload: { current: PW, password: NEW } })).statusCode).toBe(403)
    expect((await signIn(app, PW)).statusCode).toBe(200)
    await app.close()
  })

  it("stops guessing after five wrong passwords, as signing in does", async () => {
    const { app, headers } = await setUp()
    for (let i = 0; i < 5; i++)
      expect((await app.inject({ method: "POST", url: "/api/account/password", headers, payload: { current: `wrong ${i}`, password: NEW } })).statusCode).toBe(403)
    expect((await app.inject({ method: "POST", url: "/api/account/password", headers, payload: { current: PW, password: NEW } })).statusCode).toBe(429)
    await app.close()
  })

  it("wants a code from your app as well, with a second factor", async () => {
    let now = Date.parse("2026-12-11T10:00:00Z")
    const { app, headers } = await setUp(() => now)
    const start = (await app.inject({ method: "POST", url: "/api/totp/start", headers })).json()
    const secret = unbase32(start.key)
    const step = () => Math.floor(now / 30_000)
    expect((await app.inject({ method: "POST", url: "/api/totp/confirm", headers, payload: { code: codeAt(secret, step()) } })).statusCode).toBe(200)
    now += 30_000
    expect((await app.inject({ method: "POST", url: "/api/account/password", headers, payload: { current: PW, password: NEW } })).statusCode).toBe(403)
    expect((await app.inject({ method: "POST", url: "/api/account/password", headers, payload: { current: PW, password: NEW, code: codeAt(secret, step()) } })).statusCode).toBe(200)
    await app.close()
  })
})
