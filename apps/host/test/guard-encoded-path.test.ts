// Review, 19 Dec (invariant 7): the token check read the path as sent, while the router decodes it before matching, so
// /%61pi/state reached /api/state and /%77s reached /ws without the token. Every spelling of a protected path needs it.
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { HostServer, type HostApp } from "../src/server.js"
import { checkHostRequest } from "../src/server-guard.js"
import { buildStack, type Stack } from "./stack.js"

const TOKEN = "e".repeat(20) + "-encoded-path-" + "q".repeat(10)
let s: Stack
let app: HostApp
beforeAll(async () => {
  s = await buildStack()
  app = {
    manager: s.manager,
    broker: s.broker,
    kill: s.kill,
    checkpoints: s.checkpoints,
    usage: s.usage,
    account: s.account,
    audit: s.audit,
    engine: s.deps.engine,
    policy: () => s.store.current,
    pwsh: undefined,
    health: () => ({
      approver: { state: "up", errors: [] },
      relay: { state: "not-configured", devices: 0 },
      signin: { signedIn: true, managedPolicy: "unknown", orgOk: true },
      killSwitch: { engaged: false, approverConfirmed: false },
      pwsh: { running: false },
    }),
    expectedOrg: () => "ACN - Premium",
    listHistory: async () => [],
    log: () => undefined,
  }
}, 60000)
afterAll(() => s.stop())

const SPELLINGS = ["/%61pi/state", "/a%70i/state", "/api%2Fstate", "//api/state", "/API/state", "/api;x/state", "/%77s", "/w%73", "/WS"]

describe("the token check and encoded paths", () => {
  it("asks for the token on every spelling of a protected path", () => {
    for (const url of SPELLINGS) {
      const r = checkHostRequest({ method: "GET", url, headers: { host: "127.0.0.1:47820" } }, { token: TOKEN, port: 47820 })
      expect(r.ok, url).toBe(false)
    }
  })

  it("is refused by the running Host, not answered", async () => {
    const server = new HostServer({ app, token: TOKEN, port: 0 })
    const port = await server.start()
    try {
      for (const p of ["/%61pi/state", "/a%70i/state"]) {
        const res = await fetch(`http://127.0.0.1:${port}${p}`)
        await res.arrayBuffer()
        expect(res.status, p).toBe(401)
      }
    } finally {
      await server.close()
    }
  })
})
