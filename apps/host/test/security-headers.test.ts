import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { HostServer, SECURITY_HEADERS, type HostApp } from "../src/server.js"
import { buildStack, type Stack } from "./stack.js"

const TOKEN = "h".repeat(20) + "-headers-token-" + "z".repeat(10)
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

// UX audit, 18 Dec: the page and the API answered with no security headers at all.
describe("security headers on every answer", () => {
  it("are sent with the page, the API and a refusal, and framing is only by this origin", async () => {
    const server = new HostServer({ app, token: TOKEN, port: 0 })
    const port = await server.start()
    try {
      const base = `http://127.0.0.1:${port}`
      for (const res of [
        await fetch(`${base}/`),
        await fetch(`${base}/api/state`, { headers: { Authorization: `Bearer ${TOKEN}` } }),
        await fetch(`${base}/api/state`),
      ]) {
        for (const [name, value] of SECURITY_HEADERS) expect(res.headers.get(name), `${res.url} ${name}`).toBe(value)
        await res.arrayBuffer()
      }
      const csp = SECURITY_HEADERS.find(([n]) => n === "content-security-policy")![1]
      expect(csp).toContain("frame-ancestors 'self'")
      expect(csp).toContain("object-src 'none'")
      // Persona round, 20 Dec: scripts from the page's own address only.
      expect(csp).toContain("script-src 'self'")
    } finally {
      await server.close()
    }
  })
})
