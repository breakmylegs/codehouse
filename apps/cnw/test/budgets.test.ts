// O56, feature 4 (owner, 25 Nov; ADR 0030): budgets that alert. A budget for every computer, one computer or a project,
// over today, 7 or 30 days, tells the channels that chose "Budget reached" once a period when the spend reaches it, and
// never stops anything. Anyone who looks sees them; only an owner or admin sets them.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { budgetsReached, checkBudget, type BudgetFile } from "../src/budgets.js"
import { createCnw } from "../src/server.js"
import type { FleetUsage } from "../src/usage.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-budget-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const usage = (from: string, total: number, computers: Array<[string, number]>, projects: Array<[string, number]>): FleetUsage => ({
  from,
  to: "2026-11-29",
  total: { costUsd: total, tokens: 0 },
  byComputer: computers.map(([key, costUsd]) => ({ key, label: key, costUsd, tokens: 0 })),
  byProject: projects.map(([key, costUsd]) => ({ key, label: key, costUsd, tokens: 0 })),
  byModel: [],
  unsplit: { costUsd: 0, tokens: 0 },
  missing: [],
  plans: [],
})

describe("budgets (O56, 4)", () => {
  it("checks a budget as typed", () => {
    expect(checkBudget({ scope: "all", period: 30, usd: 100.456 }, [])).toEqual({ scope: "all", period: 30, usd: 100.46 })
    expect(checkBudget({ scope: "computer:c1", period: 7, usd: 5 }, ["c1"])).toMatchObject({ scope: "computer:c1" })
    expect(checkBudget({ scope: "computer:gone", period: 7, usd: 5 }, ["c1"])).toMatch(/Say what the budget is for/)
    expect(checkBudget({ scope: "all", period: 14, usd: 5 }, [])).toMatch(/today, 7 days or 30 days/)
    expect(checkBudget({ scope: "all", period: 1, usd: 0 }, [])).toMatch(/over \$0/)
    expect(checkBudget({ scope: "project:billing", period: 1, usd: 2 }, [])).toMatchObject({ scope: "project:billing" })
  })

  it("is reached by its own scope's spend in its own period, and told once a period", () => {
    const file: BudgetFile = {
      budgets: [
        { id: "a", scope: "all", period: 30, usd: 100 },
        { id: "c", scope: "computer:c1", period: 7, usd: 10 },
        { id: "p", scope: "project:billing", period: 7, usd: 50 },
      ],
    }
    const u = { 30: usage("2026-10-31", 120, [], []), 7: usage("2026-11-23", 60, [["c1", 12]], [["billing", 40]]) }
    expect(budgetsReached(file, u).map((r) => [r.budget.id, r.spent])).toEqual([
      ["a", 120],
      ["c", 12],
    ])
    // Told about this period already: not again until the next.
    file.told = { a: "2026-10-31", c: "2026-11-23" }
    expect(budgetsReached(file, u)).toEqual([])
    expect(budgetsReached(file, { ...u, 30: usage("2026-11-01", 130, [], []) }).map((r) => r.budget.id)).toEqual(["a"])
  })
})

describe("budgets in CNW (O56, 4)", () => {
  it("sets budgets for an owner, not a viewer, and tells a channel that chose them once a period", async () => {
    const lines: string[] = []
    const posts: Array<{ url: string; body: Buffer }> = []
    const { app, hub, budgetLook } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none"), now: () => Date.parse("2026-11-29T12:00:00Z"), post: async (url, init) => (posts.push({ url, body: init.body }), { status: 200 }) })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    const made = await app.inject({ method: "POST", url: "/api/computers/code", headers: owner, payload: { label: "Laptop" } })
    const keys = crypto.generateKeyPairSync("ed25519")
    const id = (await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label: "Laptop" } })).json().computer as string
    const t = (costUsd: number) => ({ costUsd, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, turns: 1, durationMs: 1, results: 1 })
    let spend = 30
    const sock = {
      send: (d: string) => {
        const m = JSON.parse(d) as Record<string, unknown>
        if (m.type === "challenge") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: id, protocol: 2, signature: crypto.sign(null, Buffer.from(m.challenge as string), keys.privateKey).toString("base64url") })))
        if (m.type === "http") {
          const body = String(m.path).startsWith("/api/usage/report") ? { days: { "2026-11-29": { s1: { project: "billing", total: t(spend), models: {} } } }, daysWithoutCells: {} } : { usage: null }
          queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "http_reply", id: m.id, status: 200, body: Buffer.from(JSON.stringify(body)).toString("base64") })))
        }
      },
      close: () => undefined,
    }
    hub.agentOpened(sock)
    await new Promise((r) => setTimeout(r, 10))
    // A channel that chose budgets only.
    expect((await app.inject({ method: "POST", url: "/api/channels", headers: owner, payload: { kind: "ntfy", url: "https://ntfy.sh/ana-money", rule: { minRisk: 0, kinds: ["budget"] } } })).statusCode).toBe(200)
    expect((await app.inject({ method: "POST", url: "/api/budgets", headers: owner, payload: { scope: `computer:${id}`, period: 1, usd: 25 } })).statusCode).toBe(200)
    // A viewer sees them and cannot add one.
    const inv = await app.inject({ method: "POST", url: "/api/people/invite", headers: owner, payload: { email: "vi@example.com", role: "viewer" } })
    const acc = await app.inject({ method: "POST", url: "/api/invite/accept", payload: { token: new URL(inv.json().link).hash.slice(8), password: "a long password here" } })
    const vi = { cookie: String(acc.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": acc.json().csrf as string }
    expect((await app.inject({ method: "GET", url: "/api/budgets", headers: { cookie: vi.cookie } })).json().budgets).toEqual([expect.objectContaining({ for: "Laptop", usd: 25, period: 1 })])
    expect((await app.inject({ method: "POST", url: "/api/budgets", headers: vi, payload: { scope: "all", period: 1, usd: 5 } })).statusCode).toBe(403)

    expect(await budgetLook()).toBe(1)
    expect(posts.map((p) => p.url)).toEqual(["https://ntfy.sh/ana-money"])
    expect(posts[0]!.body.toString()).toBe("Laptop has spent $30.00 today, at API prices.")
    // Once a period.
    spend = 40
    expect(await budgetLook()).toBe(0)
    expect(posts).toHaveLength(1)
    await app.close()
  })
})
