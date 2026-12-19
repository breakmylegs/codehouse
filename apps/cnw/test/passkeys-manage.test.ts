// Review, 19 Dec (CNW 6): your passkeys are listed and removable; adding or removing one wants a sign-in in the last five
// minutes, as a Severe allow does; and each change is recorded.
import Fastify from "fastify"
import { describe, expect, it } from "vitest"
import { registerPasskeyRoutes, type StoredPasskey } from "../src/passkeys.js"

function setUp() {
  const app = Fastify()
  let keys: StoredPasskey[] = [
    { id: "AAAAAAAAone", publicKey: "x", counter: 0, addedAt: "2026-12-01T10:00:00.000Z" },
    { id: "BBBBBBBBtwo", publicKey: "y", counter: 0 },
  ]
  let fresh = false
  const records: string[] = []
  registerPasskeyRoutes(app, {
    rpId: "cnw.home.arpa",
    origin: "https://cnw.home.arpa",
    passkeysOf: (u) => (u === "ana" ? keys : []),
    setPasskeys: (_u, k) => void (keys = k),
    ownerOf: () => undefined,
    signedIn: (req) => (req.headers["x-user"] as string | undefined) ?? undefined,
    startSession: () => "",
    throttleKey: () => "k",
    throttle: { wait: () => 0, failed: () => undefined, succeeded: () => undefined },
    log: () => undefined,
    recent: () => fresh,
    record: (user, kind, detail) => void records.push(`${user} ${kind} ${detail}`),
  })
  return { app, keys: () => keys, records, signIn: () => (fresh = true) }
}

describe("managing your passkeys", () => {
  it("lists only your own, with when each was added", async () => {
    const s = setUp()
    expect((await s.app.inject({ method: "GET", url: "/api/passkeys" })).statusCode).toBe(401)
    const list = (await s.app.inject({ method: "GET", url: "/api/passkeys", headers: { "x-user": "ana" } })).json()
    expect(list.passkeys).toEqual([{ id: "AAAAAAAAone", addedAt: "2026-12-01T10:00:00.000Z" }, { id: "BBBBBBBBtwo" }])
    expect((await s.app.inject({ method: "GET", url: "/api/passkeys", headers: { "x-user": "bo" } })).json().passkeys).toEqual([])
  })

  it("removes one only after a recent sign-in, and records it", async () => {
    const s = setUp()
    const remove = (user: string, id: string) => s.app.inject({ method: "POST", url: "/api/passkeys/remove", headers: { "x-user": user }, payload: { id } })
    expect((await remove("bo", "AAAAAAAAone")).statusCode).toBe(404)
    const stale = await remove("ana", "AAAAAAAAone")
    expect(stale.statusCode).toBe(428)
    expect(stale.json().reauth).toBe(true)
    expect(s.keys()).toHaveLength(2)
    s.signIn()
    expect((await remove("ana", "AAAAAAAAone")).statusCode).toBe(200)
    expect(s.keys().map((k) => k.id)).toEqual(["BBBBBBBBtwo"])
    expect(s.records).toEqual(["ana passkey-removed passkey AAAAAAAA"])
  })

  it("asks for a recent sign-in before starting to add one", async () => {
    const s = setUp()
    const add = () => s.app.inject({ method: "POST", url: "/api/passkey/register/options", headers: { "x-user": "ana" } })
    expect((await add()).statusCode).toBe(428)
    s.signIn()
    expect((await add()).statusCode).toBe(200)
  })
})
