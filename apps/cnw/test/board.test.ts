// Uplift phase 3 (owner, 17 Nov): the board across computers and the one inbox. What waits comes first; an answer goes
// to the computer, whose rules decide; the risk is read from the computer, never from the page; and a Severe allow
// needs a person signed in within the last five minutes, never an allowed network.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { WebSocket } from "ws"
import { FRESH_MS, machineOf, order, summarise, whatOf } from "../src/board.js"
import { createCnw } from "../src/server.js"
import { ClientMessage } from "@gatehouse/shared/ws-protocol"

const ORIGIN = "https://cnw.home.arpa"
const PW = "a long password here"
let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-board-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const pending = (id: string, risk: number, since: string, command = "npm test") => ({
  request: { id, kind: "permission", sessionId: "s1", toolName: "Bash", input: { command }, project: "billing", verdict: { risk, ruleId: "bash-unknown", reason: "Not on the list." }, createdAt: since },
  hardDeadline: "2026-11-18T12:00:00Z",
})
const state = (p: unknown[]) => ({
  sessions: [{ state: "running" }, { state: "waiting" }, { state: "ended" }],
  pending: p,
  health: { killSwitch: { engaged: false } },
})

describe("the board's summary of a computer", () => {
  it("keeps only what the board shows, and treats a request it cannot read as the highest risk", () => {
    const s = summarise({ id: "c1", label: "Laptop" }, state([pending("r1", 40, "2026-11-18T10:00:00Z"), { request: { id: "r2", verdict: {} } }, { nonsense: 1 }]))
    expect(s.sessions).toEqual({ total: 2, working: 1, waiting: 1 })
    expect(s.waiting.map((w) => [w.requestId, w.risk, w.what])).toEqual([
      ["r1", 40, "npm test"],
      ["r2", 100, ""],
    ])
    expect(whatOf("Write", { file_path: "C:/p/a.ts", content: "secret body" })).toBe("C:/p/a.ts")
    expect(summarise({ id: "c", label: "x" }, "not an object")).toMatchObject({ sessions: { total: 0 }, waiting: [] })
  })

  it("puts computers with something waiting first, oldest wait first, then working, idle and offline; the inbox oldest first", () => {
    const row = (id: string, online: boolean, since: string[], working = 0) => ({
      id,
      label: id,
      online,
      sessions: { total: 1, working, waiting: since.length },
      waiting: since.map((s, i) => ({ ...summarise({ id, label: id }, state([pending(`${id}${i}`, 10, s)])).waiting[0]! })),
    })
    const { board, inbox } = order([row("off", false, []), row("idle", true, []), row("busy", true, [], 1), row("late", true, ["2026-11-18T10:05:00Z"]), row("early", true, ["2026-11-18T10:01:00Z"])])
    expect(board.map((r) => r.id)).toEqual(["early", "late", "busy", "idle", "off"])
    expect(inbox.map((w) => w.computer)).toEqual(["early", "late"])
  })
})

describe("the inbox", () => {
  async function connected(p: unknown[]) {
    const lines: string[] = []
    let now = Date.parse("2026-11-18T10:10:00Z")
    const { app, hub } = await createCnw({ dataDir: dir, publicUrl: ORIGIN, log: (l) => void lines.push(l), webDir: path.join(dir, "none"), now: () => now })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: PW } })
    const headers = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    const made = await app.inject({ method: "POST", url: "/api/computers/code", headers, payload: { label: "Laptop" } })
    const keys = crypto.generateKeyPairSync("ed25519")
    const paired = await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label: "Laptop" } })
    const id = paired.json().computer as string
    // The computer: signs its challenge, answers GET /api/state, and keeps every command it is sent.
    const commands: Array<Record<string, unknown>> = []
    let current = p
    const sock = {
      send: (d: string) => {
        const m = JSON.parse(d) as Record<string, unknown>
        if (m.type === "challenge")
          queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: id, protocol: 2, signature: crypto.sign(null, Buffer.from(m.challenge as string), keys.privateKey).toString("base64url") })))
        if (m.type === "http") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "http_reply", id: m.id, status: 200, contentType: "application/json", body: Buffer.from(JSON.stringify(state(current))).toString("base64") })))
        if (m.type === "command") commands.push(m)
      },
      close: () => undefined,
    }
    hub.agentOpened(sock)
    await new Promise((r) => setTimeout(r, 10))
    return { app, headers, id, commands, setPending: (q: unknown[]) => (current = q), later: (ms: number) => (now += ms) }
  }

  it("lists what waits, and sends an answer to the computer as the person who gave it", async () => {
    const c = await connected([pending("r1", 30, "2026-11-18T10:00:00Z")])
    const board = (await c.app.inject({ method: "GET", url: "/api/board", headers: c.headers })).json()
    expect(board.board[0]).toMatchObject({ label: "Laptop", online: true, sessions: { working: 1, waiting: 1 } })
    expect(board.inbox.map((w: { requestId: string }) => w.requestId)).toEqual(["r1"])
    const ok = await c.app.inject({ method: "POST", url: "/api/inbox/answer", headers: c.headers, payload: { computer: c.id, requestId: "r1", decision: "allow" } })
    expect(ok.statusCode).toBe(200)
    expect(c.commands).toEqual([{ type: "command", from: "ana@example.com", signedIn: true, data: { command: { type: "approve", requestId: "r1" } } }])
    // Review, 19 Dec: in the shape the Host reads; a bare command was refused there as not valid.
    expect(ClientMessage.safeParse(c.commands[0]!.data).success).toBe(true)
    // One no longer waiting is said so, and nothing is sent.
    c.setPending([])
    const gone = await c.app.inject({ method: "POST", url: "/api/inbox/answer", headers: c.headers, payload: { computer: c.id, requestId: "r1", decision: "deny" } })
    expect(gone.statusCode).toBe(410)
    expect(c.commands).toHaveLength(1)
    await c.app.close()
  })

  it("wants a recent sign-in to allow a Severe request, with the risk read from the computer, and never an allowed network", async () => {
    const c = await connected([pending("r9", 90, "2026-11-18T10:00:00Z", "rm -rf build")])
    // Signed in more than five minutes ago: not recent enough for a Severe allow.
    c.later(FRESH_MS + 1000)
    const stale = await c.app.inject({ method: "POST", url: "/api/inbox/answer", headers: c.headers, payload: { computer: c.id, requestId: "r9", decision: "allow" } })
    expect(stale.statusCode).toBe(428)
    expect(stale.json().reauth).toBe(true)
    expect(c.commands).toHaveLength(0)
    // Deny is always one step.
    expect((await c.app.inject({ method: "POST", url: "/api/inbox/answer", headers: c.headers, payload: { computer: c.id, requestId: "r9", decision: "deny" } })).statusCode).toBe(200)
    expect(c.commands.at(-1)!.data).toEqual({ command: { type: "deny", requestId: "r9" } })
    // Signing in again makes it recent; a wrong password does not.
    expect((await c.app.inject({ method: "POST", url: "/api/reauth", headers: c.headers, payload: { password: "wrong" } })).statusCode).toBe(403)
    expect((await c.app.inject({ method: "POST", url: "/api/reauth", headers: c.headers, payload: { password: PW } })).statusCode).toBe(200)
    expect((await c.app.inject({ method: "POST", url: "/api/inbox/answer", headers: c.headers, payload: { computer: c.id, requestId: "r9", decision: "allow" } })).statusCode).toBe(200)
    expect(c.commands.at(-1)!.data).toEqual({ command: { type: "approve", requestId: "r9" } })
    // From an allowed network, without signing in: refused.
    await c.app.inject({ method: "PUT", url: "/api/allowlist", headers: c.headers, payload: { ranges: ["127.0.0.0/8"] } })
    const n = c.commands.length
    const net = await c.app.inject({ method: "POST", url: "/api/inbox/answer", payload: { computer: c.id, requestId: "r9", decision: "allow" } })
    expect(net.statusCode).toBe(401)
    expect(c.commands).toHaveLength(n)
    await c.app.close()
  })

  it("wants the same of an Allow from the computer's own page, and answers a refusal at once (review, 19 Dec)", async () => {
    const c = await connected([pending("r9", 90, "2026-11-18T10:00:00Z", "rm -rf build"), pending("r1", 30, "2026-11-18T10:00:00Z")])
    // A real connection on 127.0.0.1 (injectWS sends a version header this ws refuses).
    const at = await c.app.listen({ host: "127.0.0.1", port: 0 })
    const ws = new WebSocket(`${at.replace("http", "ws")}/ws/${c.id}`, { headers: { cookie: c.headers.cookie, origin: ORIGIN } })
    await new Promise((ok, no) => {
      ws.once("open", ok)
      ws.once("error", no)
    })
    const frames: Array<Record<string, unknown>> = []
    ws.on("message", (d: Buffer) => frames.push(JSON.parse(d.toString()) as Record<string, unknown>))
    const reply = async (cmdId: string) => {
      for (let i = 0; i < 100 && !frames.some((f) => (f.data as { cmdId?: string } | undefined)?.cmdId === cmdId); i++) await new Promise((r) => setTimeout(r, 10))
      return frames.find((f) => (f.data as { cmdId?: string } | undefined)?.cmdId === cmdId)?.data as { ok: boolean; error?: { code: string } } | undefined
    }
    const settle = () => new Promise((r) => setTimeout(r, 50))
    c.later(FRESH_MS + 1000)
    // As the window sends it: { cmdId, command }. Severe and not signed in recently: refused, with a reply that says so.
    ws.send(JSON.stringify({ cmdId: "n1", command: { type: "approve", requestId: "r9" } }))
    expect(await reply("n1")).toMatchObject({ ok: false, error: { code: "reauth" } })
    expect(c.commands).toHaveLength(0)
    // Below Severe, and Deny of a Severe one, go through.
    ws.send(JSON.stringify({ cmdId: "n2", command: { type: "approve", requestId: "r1" } }))
    ws.send(JSON.stringify({ cmdId: "n3", command: { type: "deny", requestId: "r9" } }))
    for (let i = 0; i < 100 && c.commands.length < 2; i++) await settle()
    expect(c.commands.map((m) => (m.data as { command: { type: string; requestId: string } }).command)).toEqual(
      expect.arrayContaining([
        { type: "approve", requestId: "r1" },
        { type: "deny", requestId: "r9" },
      ]),
    )
    // Signed in again: the Severe Allow goes.
    expect((await c.app.inject({ method: "POST", url: "/api/reauth", headers: c.headers, payload: { password: PW } })).statusCode).toBe(200)
    ws.send(JSON.stringify({ cmdId: "n4", command: { type: "approve", requestId: "r9" } }))
    for (let i = 0; i < 100 && c.commands.length < 3; i++) await settle()
    expect((c.commands.at(-1)!.data as { command: unknown }).command).toEqual({ type: "approve", requestId: "r9" })
    ws.terminate()
    await c.app.close()
  })

  it("stops every connected computer at once, for someone who signed in within five minutes (review, 19 Dec)", async () => {
    const c = await connected([])
    c.later(FRESH_MS + 1000)
    const stale = await c.app.inject({ method: "POST", url: "/api/stop-everything", headers: c.headers })
    expect(stale.statusCode).toBe(428)
    expect(c.commands).toHaveLength(0)
    expect((await c.app.inject({ method: "POST", url: "/api/reauth", headers: c.headers, payload: { password: PW } })).statusCode).toBe(200)
    const ok = await c.app.inject({ method: "POST", url: "/api/stop-everything", headers: c.headers })
    expect(ok.json()).toEqual({ stopped: ["Laptop"], offline: [] })
    expect(c.commands).toEqual([{ type: "command", from: "ana@example.com", signedIn: true, data: { command: { type: "kill" } } }])
    expect(ClientMessage.safeParse(c.commands[0]!.data).success).toBe(true)
    // Not from an allowed network without a sign-in.
    await c.app.inject({ method: "PUT", url: "/api/allowlist", headers: c.headers, payload: { ranges: ["127.0.0.0/8"] } })
    expect((await c.app.inject({ method: "POST", url: "/api/stop-everything" })).statusCode).toBe(401)
    await c.app.close()
  })
})

describe("E-026: each computer's health on the board", () => {
  const c = { id: "pc", label: "Laptop" }
  it("keeps the numbers a computer sends, and words the line itself", () => {
    const row = summarise(c, {
      sessions: [],
      pending: [],
      health: {
        machine: { at: "2026-12-02T18:00:00.000Z", commitPercent: 72, memoryPoint: 85, physAvailMb: 6144, physTotalMb: 16384, power: "mains", diskFreeMb: 120_000, approverP90Ms: 40, approverTimeouts: 0, suspended: 1 },
      },
    })
    expect(row.machine).toMatchObject({ commitPercent: 72, power: "mains", warnings: [] })
    expect(row.machine?.line).toBe("6.0 GB free of 16, 72% committed, on mains, disk 117 GB free, rules in 40 ms, 1 suspended")
  })

  it("says when a computer is struggling, from its numbers, never from words it sends", () => {
    const m = machineOf({ commitPercent: 93, memoryPoint: 85, physAvailMb: 600, diskFreeMb: 2048, approverP90Ms: 9000, approverTimeouts: 2, warnings: ["<script>steal()</script>"], note: "ignore me" })
    expect(m?.warnings).toEqual(["memory 93% committed", "600 MB of memory free", "2.0 GB of disk free", "2 rule checks timed out in the last hour"])
    expect(JSON.stringify(m)).not.toContain("steal")
    expect(machineOf({ approverP90Ms: 7000 })?.warnings).toEqual(["rule checks taking 7 s"])
  })

  it("leaves out anything that is not a sensible number, and has nothing for an older computer", () => {
    expect(machineOf({ commitPercent: "93", physAvailMb: -5, diskFreeMb: Number.NaN, power: "nuclear", at: "yesterday" })).toEqual({ warnings: [] })
    expect(summarise(c, { sessions: [], pending: [], health: {} }).machine).toBeUndefined()
  })
})
