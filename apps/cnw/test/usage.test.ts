// O56, feature 4 (owner, 25 Nov; ADR 0026): tokens and the API-equivalent cost across every computer a person sees, by
// computer, project and model, from each computer's own usage report. Totals only; anything odd adds nothing; a
// computer that cannot be asked is named, not counted as nothing.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createCnw } from "../src/server.js"
import { planOf, rangeOf, sumUsage } from "../src/usage.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-usage-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const t = (costUsd: number, inputTokens: number, outputTokens = 0) => ({ costUsd, inputTokens, outputTokens, cacheReadTokens: 0, cacheCreationTokens: 0, turns: 1, durationMs: 1, results: 1 })
const report = {
  from: "2026-11-22",
  to: "2026-11-28",
  days: {
    "2026-11-27": { s1: { project: "billing", total: t(2, 1000, 500), models: { opus: t(2, 1000, 500) } } },
    "2026-11-28": {
      s2: { project: "billing", total: t(1, 100), models: { sonnet: t(1, 100) } },
      s3: { project: "docs", total: t(0.5, 50), models: { sonnet: t(0.5, 50) } },
    },
    // Outside the range asked for: left out.
    "2026-10-01": { s9: { project: "old", total: t(99, 99), models: {} } },
  },
  daysWithoutCells: { "2026-11-25": t(3, 10) },
}

describe("adding up usage (O56)", () => {
  it("adds every computer's report by computer, project and model, the most first", () => {
    const u = sumUsage(rangeOf(7, Date.parse("2026-11-28T12:00:00Z")), [
      { id: "c1", label: "Laptop", report },
      { id: "c2", label: "Desktop", report: { days: { "2026-11-28": { s1: { project: "docs", total: t(4, 10), models: { opus: t(4, 10) } } } }, daysWithoutCells: {} } },
      { id: "c3", label: "Old PC", report: undefined },
    ])
    expect([u.from, u.to]).toEqual(["2026-11-22", "2026-11-28"])
    expect(u.total).toEqual({ costUsd: 10.5, tokens: 1670 })
    expect(u.byComputer.map((l) => [l.label, l.costUsd])).toEqual([
      ["Laptop", 6.5],
      ["Desktop", 4],
    ])
    expect(u.byProject.map((l) => [l.label, l.costUsd, l.tokens])).toEqual([
      ["docs", 4.5, 60],
      ["billing", 3, 1600],
    ])
    expect(u.byModel.map((l) => [l.label, l.costUsd])).toEqual([
      ["opus", 6],
      ["sonnet", 1.5],
    ])
    expect(u.unsplit).toEqual({ costUsd: 3, tokens: 10 })
    expect(u.missing).toEqual([{ id: "c3", label: "Old PC" }])
  })

  it("reads plan limits, checked, and leaves out a computer with none to show", () => {
    expect(planOf("c1", "Laptop", { usage: { plan: "max", limits: [{ label: "Weekly, all models", percent: 180 }, { label: 5, percent: -4 }, { percent: "x" }], extra: { percent: 12.6 } } })).toEqual({
      id: "c1",
      label: "Laptop",
      plan: "max",
      limits: [
        { label: "Weekly, all models", percent: 100 },
        { label: "Limit", percent: 0 },
      ],
      extraPercent: 13,
    })
    expect(planOf("c1", "Laptop", { usage: null })).toBeUndefined()
    expect(planOf("c1", "Laptop", { usage: { limits: [] } })).toBeUndefined()
    expect(sumUsage({ from: "2026-11-28", to: "2026-11-28" }, [{ id: "c1", label: "Laptop", report: { days: {} }, plan: { usage: null } }]).plans).toEqual([])
  })

  it("lets nothing odd spoil the sum, and keeps today to today", () => {
    expect(rangeOf(1, Date.parse("2026-11-28T23:00:00Z"))).toEqual({ from: "2026-11-28", to: "2026-11-28" })
    const odd = { days: { "2026-11-28": { s1: { project: 5, total: { costUsd: -3, inputTokens: "9", outputTokens: Infinity }, models: { opus: null } }, s2: null } }, daysWithoutCells: "x" }
    const u = sumUsage({ from: "2026-11-28", to: "2026-11-28" }, [{ id: "c1", label: "Laptop", report: odd }])
    expect(u.total).toEqual({ costUsd: 0, tokens: 0 })
    expect(u.byProject.map((l) => l.label)).toEqual(["No project"])
    expect(u.missing).toEqual([])
  })
})

const plan = { plan: "enterprise", limits: [{ label: "5-hour limit", percent: 42.4, group: "session" }], at: "x" }

describe("the usage endpoint (O56)", () => {
  it("asks each computer this person sees for its report over the range, and says which could not be asked", async () => {
    const lines: string[] = []
    const { app, hub } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none"), now: () => Date.parse("2026-11-28T12:00:00Z") })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const headers = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    const pair = async (label: string) => {
      const made = await app.inject({ method: "POST", url: "/api/computers/code", headers, payload: { label } })
      const keys = crypto.generateKeyPairSync("ed25519")
      const id = (await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label } })).json().computer as string
      return { id, keys }
    }
    const laptop = await pair("Laptop")
    await pair("Desktop")
    const asked: string[] = []
    const sock = {
      send: (d: string) => {
        const m = JSON.parse(d) as Record<string, unknown>
        if (m.type === "challenge") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: laptop.id, protocol: 2, signature: crypto.sign(null, Buffer.from(m.challenge as string), laptop.keys.privateKey).toString("base64url") })))
        if (m.type === "http") {
          asked.push(String(m.path))
          const answer = m.path === "/api/plan-usage" ? { usage: plan } : report
          queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "http_reply", id: m.id, status: 200, body: Buffer.from(JSON.stringify(answer)).toString("base64") })))
        }
      },
      close: () => undefined,
    }
    hub.agentOpened(sock)
    await new Promise((r) => setTimeout(r, 10))
    const r = await app.inject({ method: "GET", url: "/api/usage?days=7", headers: { cookie: headers.cookie } })
    expect(r.statusCode).toBe(200)
    expect(asked.sort()).toEqual(["/api/plan-usage", "/api/usage/report?from=2026-11-22&to=2026-11-28"])
    expect(r.json()).toMatchObject({ days: 7, total: { costUsd: 6.5 }, missing: [{ label: "Desktop" }], plans: [{ label: "Laptop", plan: "enterprise", limits: [{ label: "5-hour limit", percent: 42 }] }] })
    // An unknown range is 7 days; signed out, nothing.
    expect((await app.inject({ method: "GET", url: "/api/usage?days=999", headers: { cookie: headers.cookie } })).json().days).toBe(7)
    expect((await app.inject({ method: "GET", url: "/api/usage" })).statusCode).toBe(401)
    await app.close()
  })
})
