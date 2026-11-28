// O56, feature 2 (owner, 25 Nov; ADR 0025): beside a request newly waiting, Neighbourhood Watch tells of a session that
// finished, opened a pull request, stopped with an error or stalled, and of a computer gone offline or out of date, to
// each channel and device that chose that kind. One saved before these existed tells only of requests waiting.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { alertEvents, kindsOf, nextSnapshot, snapshotOf } from "../src/alerts.js"
import type { BoardRow, FleetSession } from "../src/board.js"
import { checkRule, ruleAllows, ruleAllowsAlert } from "../src/channels.js"
import { createCnw } from "../src/server.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-alerts-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const session = (id: string, state: FleetSession["state"], prs: FleetSession["prs"] = []): FleetSession => ({
  computer: "c1",
  computerLabel: "Laptop",
  sessionId: id,
  title: "CSV export",
  project: "billing",
  state,
  kind: "code",
  prs,
  waiting: 0,
})
const row = (fleet: FleetSession[] | undefined, more: Partial<BoardRow> = {}): BoardRow => ({ id: "c1", label: "Laptop", online: true, waiting: [], ...(fleet ? { fleet } : {}), ...more })

describe("what changed between two looks (O56)", () => {
  it("tells of finished, error, stalled and a new pull request, each opening its session or PR", () => {
    const before = snapshotOf(row([session("s1", "working"), session("s2", "working"), session("s3", "working"), session("s4", "idle")]))
    const pr = { url: "https://github.com/acme/billing/pull/42", number: 42 }
    const ev = alertEvents(before, row([session("s1", "idle"), session("s2", "error"), session("s3", "stalled"), session("s4", "idle", [pr]), session("s5", "idle")]))
    expect(ev.map((e) => [e.kind, e.tag])).toEqual([
      ["finished", "c1/s1/finished"],
      ["error", "c1/s2/error"],
      ["stalled", "c1/s3/stalled"],
      ["pr", "c1/s4/pr/42"],
    ])
    expect(ev[0]!.url).toBe("/app/?computer=c1&session=s1")
    expect(ev[3]!.url).toBe(pr.url)
  })

  it("tells nothing on the first look, of a session seen for the first time, or of one idle that stays idle", () => {
    expect(alertEvents(undefined, row([session("s1", "idle")]))).toEqual([])
    expect(alertEvents(snapshotOf(row([session("s1", "idle")])), row([session("s1", "idle"), session("s2", "idle")]))).toEqual([])
    // Ended, or a waiting session answered back to working, is not "finished".
    expect(alertEvents(snapshotOf(row([session("s1", "waiting")])), row([session("s1", "working")]))).toEqual([])
  })

  it("tells of a computer going offline or out of date once, and keeps the sessions of one that did not answer", () => {
    const first = snapshotOf(row([session("s1", "working")]))
    expect(alertEvents(first, row(undefined, { online: false })).map((e) => e.kind)).toEqual(["offline"])
    expect(alertEvents(first, row([session("s1", "working")], { needsUpdate: "codehouse" })).map((e) => e.kind)).toEqual(["outdated"])
    const silent = nextSnapshot(first, row(undefined))
    expect(alertEvents(silent, row([session("s1", "idle")])).map((e) => e.kind)).toEqual(["finished"])
    const outdated = nextSnapshot(first, row([session("s1", "working")], { needsUpdate: "codehouse" }))
    expect(alertEvents(outdated, row([session("s1", "working")], { needsUpdate: "codehouse" }))).toEqual([])
  })

  it("reads kinds tolerantly, and a rule saved before them tells of requests waiting only", () => {
    expect(kindsOf(undefined)).toEqual(["needs-me"])
    expect(kindsOf(["pr", "nonsense", "pr"])).toEqual(["pr"])
    expect(kindsOf(["nonsense"])).toEqual(["needs-me"])
    const old = checkRule({ minRisk: 0 }) as ReturnType<typeof checkRule> & object
    expect(old).toEqual({ minRisk: 0 })
    const now = new Date(2026, 10, 28, 12)
    expect(ruleAllows(old, { computer: "c1", risk: 10 }, now)).toBe(true)
    expect(ruleAllowsAlert(old, { kind: "finished", computer: "c1" }, now)).toBe(false)
    const chosen = checkRule({ minRisk: 70, kinds: ["finished"], quiet: { from: "22:00", to: "07:00" } }) as ReturnType<typeof checkRule> & object
    expect(ruleAllows(chosen, { computer: "c1", risk: 90 }, now)).toBe(false)
    // The risk floor is for requests; quiet hours hold every kind.
    expect(ruleAllowsAlert(chosen, { kind: "finished", computer: "c1" }, now)).toBe(true)
    expect(ruleAllowsAlert(chosen, { kind: "finished", computer: "c1" }, new Date(2026, 10, 28, 23))).toBe(false)
  })
})

describe("alerts sent by CNW (O56)", () => {
  it("tells a channel that chose finished and pull requests, and not one saved as before", async () => {
    const lines: string[] = []
    const posts: Array<{ url: string; body: Buffer }> = []
    const { app, hub, pushLook } = await createCnw({
      dataDir: dir,
      publicUrl: "https://cnw.home.arpa",
      log: (l) => void lines.push(l),
      webDir: path.join(dir, "none"),
      post: async (url, init) => (posts.push({ url, body: init.body }), { status: 200 }),
    })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const headers = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    expect((await app.inject({ method: "POST", url: "/api/channels", headers, payload: { kind: "ntfy", url: "https://ntfy.sh/ana-done", rule: { minRisk: 0, kinds: ["finished", "pr"] } } })).statusCode).toBe(200)
    expect((await app.inject({ method: "POST", url: "/api/channels", headers, payload: { kind: "ntfy", url: "https://ntfy.sh/ana-old", rule: { minRisk: 0 } } })).statusCode).toBe(200)
    const made = await app.inject({ method: "POST", url: "/api/computers/code", headers, payload: { label: "Laptop" } })
    const keys = crypto.generateKeyPairSync("ed25519")
    const id = (await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label: "Laptop" } })).json().computer as string
    let sessions: unknown[] = [{ id: "s1", state: "running", project: "billing", title: "CSV export", activeAt: new Date().toISOString() }]
    const sock = {
      send: (d: string) => {
        const m = JSON.parse(d) as Record<string, unknown>
        if (m.type === "challenge") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: id, protocol: 2, signature: crypto.sign(null, Buffer.from(m.challenge as string), keys.privateKey).toString("base64url") })))
        if (m.type === "http") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "http_reply", id: m.id, status: 200, body: Buffer.from(JSON.stringify({ sessions, pending: [], health: {} })).toString("base64") })))
      },
      close: () => undefined,
    }
    hub.agentOpened(sock)
    await new Promise((r) => setTimeout(r, 10))
    expect(await pushLook()).toBe(0)
    sessions = [{ id: "s1", state: "idle", project: "billing", title: "CSV export", activeAt: new Date().toISOString(), prs: [{ url: "https://github.com/acme/billing/pull/7", number: 7 }] }]
    expect(await pushLook()).toBe(2)
    expect(posts.map((p) => p.url)).toEqual(["https://ntfy.sh/ana-done", "https://ntfy.sh/ana-done"])
    expect(posts.map((p) => p.body.toString())).toEqual(["CSV export in billing", "CSV export in billing"])
    // Nothing new: nothing told again.
    expect(await pushLook()).toBe(0)
    await app.close()
  })
})
