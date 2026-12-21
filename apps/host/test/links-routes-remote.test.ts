// Owner, 21 Dec: "on CNW when I click the details menu of a session and try to ... allow session linking it doesn't
// work". Letting a session link itself, and a link's requests through without asking, is allowed from Neighbourhood
// Watch for someone signed in, recorded with who; never for an allowed network alone.
import Fastify from "fastify"
import { describe, expect, it } from "vitest"
import { registerLinkRoutes } from "../src/links-routes.js"
import { VIA_HEADER } from "../src/remote-context.js"

function setUp() {
  const app = Fastify()
  const records: string[] = []
  const changes: string[] = []
  const session = { id: "s1", cwd: "C:/dev/shop", info: () => ({ title: "Shop", project: "shop", state: "idle" }) }
  registerLinkRoutes(app, {
    links: {
      view: () => [],
      store: {
        selfLinking: () => false,
        setSelfLinking: (_e: unknown, on: boolean) => void changes.push(`self ${on}`),
        get: () => ({ a: { title: "Shop" }, b: { title: "Ops" } }),
        setAutoRequests: (id: string, on: boolean) => (changes.push(`auto ${id} ${on}`), {}),
      },
    } as never,
    session: (id) => (id === "s1" ? (session as never) : undefined),
    record: async (e) => (records.push(e.reason), true),
  })
  const via = (signedIn: boolean) => ({ [VIA_HEADER]: JSON.stringify({ user: signedIn ? "alex@example.com" : "allowed network", signedIn }) })
  return { app, records, changes, via }
}

describe("session linking settings from Neighbourhood Watch", () => {
  it("lets a session link itself for someone signed in, and records who", async () => {
    const t = setUp()
    const r = await t.app.inject({ method: "PUT", url: "/api/links/self", headers: t.via(true), payload: { session: "s1", on: true } })
    expect(r.statusCode).toBe(200)
    expect(t.changes).toEqual(["self true"])
    expect(t.records.at(-1)).toMatch(/set from Neighbourhood Watch by alex@example.com/)
  })

  it("refuses an allowed network alone, and changes nothing", async () => {
    const t = setUp()
    const self = await t.app.inject({ method: "PUT", url: "/api/links/self", headers: t.via(false), payload: { session: "s1", on: true } })
    expect(self.statusCode).toBe(403)
    expect(self.json().error).toMatch(/Sign in to Neighbourhood Watch/)
    const auto = await t.app.inject({ method: "PUT", url: "/api/links/l1", headers: t.via(false), payload: { autoRequests: true } })
    expect(auto.statusCode).toBe(403)
    expect(t.changes).toEqual([])
  })

  it("lets a link's requests through for someone signed in, and at the computer as before", async () => {
    const t = setUp()
    expect((await t.app.inject({ method: "PUT", url: "/api/links/l1", headers: t.via(true), payload: { autoRequests: true } })).statusCode).toBe(200)
    expect((await t.app.inject({ method: "PUT", url: "/api/links/self", payload: { session: "s1", on: true } })).statusCode).toBe(200)
    expect(t.changes).toEqual(["auto l1 true", "self true"])
    expect(t.records[0]).toMatch(/set from Neighbourhood Watch by alex@example.com/)
    expect(t.records[1]).not.toMatch(/Neighbourhood Watch/)
  })
})
