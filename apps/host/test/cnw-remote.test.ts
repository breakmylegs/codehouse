// O41: a command from Neighbourhood Watch is recorded first as cnw_command, with the CNW user; one that cannot be
// recorded is refused. Its decisions are a person's (human-desktop), recorded on the desktop channel, which older
// copies of Codehouse can read after an update is undone (no new audit channel).
import { EventEmitter } from "node:events"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { HostServer, type HostApp } from "../src/server.js"
import type { ToolCallResult } from "./fake-sdk.js"
import { buildStack, type Stack } from "./stack.js"

class FakeSocket extends EventEmitter {
  readonly OPEN = 1
  readyState = 1
  bufferedAmount = 0
  sent: Array<Record<string, unknown>> = []
  send(t: string) {
    this.sent.push(JSON.parse(t))
  }
  close() {
    this.readyState = 3
    this.emit("close")
  }
}

let s: Stack
let server: HostServer
beforeAll(async () => {
  s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
  const app: HostApp = {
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
    health: () => ({}) as never,
    expectedOrg: () => "ACN - Premium",
    listHistory: async () => [],
    log: () => undefined,
  }
  server = new HostServer({ app, token: "t".repeat(40), port: 0 })
}, 90000)
afterAll(async () => {
  for (const x of s.manager.liveSessions()) await x.close()
  await server.close().catch(() => undefined)
  await s.stop()
})

/** A request waiting on a person, from a real session, and the call's result once it is decided. */
async function waiting(): Promise<{ id: string; result: Promise<ToolCallResult | undefined> }> {
  let resolveResult: (r: ToolCallResult | undefined) => void = () => undefined
  const result = new Promise<ToolCallResult | undefined>((r) => (resolveResult = r))
  s.sdk.turn = async (api) => resolveResult(await api.callTool("Bash", { command: "pip install from-cnw" }))
  const session = await s.manager.start({ cwd: s.repo })
  session.prompt("go")
  await s.waitForPending()
  return { id: s.pendingId(), result }
}

/** Sends a command as CNW would and waits for its reply. */
async function command(socket: FakeSocket, data: Record<string, unknown>): Promise<Record<string, unknown>> {
  const before = socket.sent.length
  socket.emit("message", Buffer.from(JSON.stringify({ cmdId: "c1", command: data })))
  for (let i = 0; i < 200; i++) {
    const reply = socket.sent.slice(before).find((e) => e.type === "reply")
    if (reply) return reply
    await new Promise((r) => setTimeout(r, 25))
  }
  throw new Error("no reply")
}

describe("Settings can reach Neighbourhood Watch (O41)", () => {
  it("is given the service in the admin routes, so GET /api/cnw and pairing exist", () => {
    // 2.0.394 shipped without it: the service ran, but Settings could not pair, as no test builds the whole Host.
    const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/bootstrap.ts"), "utf8")
    const admin = src.slice(src.indexOf("    admin: {"))
    expect(admin.slice(0, admin.indexOf("\n    },"))).toMatch(/^\s+cnw,$/m)
  })
})

describe("commands from Neighbourhood Watch (O41)", () => {
  it("records who sent each command, and records its approval as a person's on the desktop channel", async () => {
    const socket = new FakeSocket()
    server.attachRemote(socket as never, { user: "ana", signedIn: true })
    const { id, result } = await waiting()
    expect(await command(socket, { type: "approve", requestId: id })).toMatchObject({ ok: true })
    expect(await result).toMatchObject({ executed: true })
    const records = s.records()
    expect(records.find((r) => r.event === "cnw_command")).toMatchObject({
      channel: "desktop",
      tool: "cnw",
      verdict: { ruleId: "cnw-command", decidedBy: "human-desktop" },
    })
    expect(JSON.parse(records.find((r) => r.event === "cnw_command")!.inputJson)).toMatchObject({
      command: "approve",
      user: "ana",
      signedIn: true,
      requestId: id,
    })
    const decision = records.filter((r) => r.event === "human_decision").at(-1)
    expect(decision).toMatchObject({ channel: "desktop", verdict: { decidedBy: "human-desktop" } })
    expect(decision?.verdict.reason).toContain("Neighbourhood Watch")
  })

  // O56, 3 (29 Nov): Neighbourhood Watch can stop a computer, never undo the stop, so the relay alone cannot.
  it("engages the kill switch from Neighbourhood Watch, and re-arms it only at the computer", async () => {
    const socket = new FakeSocket()
    server.attachRemote(socket as never, { user: "ana", signedIn: true })
    expect(await command(socket, { type: "kill" })).toMatchObject({ ok: true })
    expect(s.kill.isEngaged()).toBe(true)
    expect(await command(socket, { type: "rearm" })).toMatchObject({ ok: false, error: { code: "desktop-only" } })
    expect(s.kill.isEngaged()).toBe(true)
    await s.kill.rearm("desktop")
    expect(s.kill.isEngaged()).toBe(false)
  })

  // O56, 8 (30 Nov), and owner, 21 Dec ("This needs to be allowed"): from Neighbourhood Watch a session starts unless
  // this computer switched it off, only for someone signed in, and never in Extreme approval.
  it("starts a session from Neighbourhood Watch for someone signed in unless this computer switched it off, never in Extreme approval", async () => {
    const socket = new FakeSocket()
    server.attachRemote(socket as never, { user: "ana", signedIn: true })
    const network = new FakeSocket()
    server.attachRemote(network as never, { user: "allowed network", signedIn: false })
    const config = s.deps.config() as { remoteStart?: boolean }
    const before = s.manager.liveSessions().length
    try {
      // On by default, for someone signed in.
      expect(await command(socket, { type: "create_session", cwd: s.repo })).toMatchObject({ ok: true })
      expect(s.manager.liveSessions()).toHaveLength(before + 1)
      // An allowed network alone cannot start one.
      expect(JSON.stringify(await command(network, { type: "create_session", cwd: s.repo }))).toMatch(/Sign in to Neighbourhood Watch/)
      expect(JSON.stringify(await command(socket, { type: "create_session", cwd: s.repo, extreme: true }))).toMatch(/never runs in Extreme approval/)
      expect(s.manager.liveSessions()).toHaveLength(before + 1)
      // Switched off at the computer: nothing starts from there.
      config.remoteStart = false
      const off = await command(socket, { type: "create_session", cwd: s.repo })
      expect(JSON.stringify(off)).toMatch(/does not let Neighbourhood Watch start sessions/)
      expect(s.manager.liveSessions()).toHaveLength(before + 1)
      // At the desk it never matters.
      await s.manager.start({ cwd: s.repo })
      expect(s.manager.liveSessions()).toHaveLength(before + 2)
    } finally {
      delete config.remoteStart
    }
  })

  // O56 (30 Nov): the API tunnel, declared in O41 and never wired, so every page call through CNW said "Not available".
  it("answers a page's API call from Neighbourhood Watch in-process, recording a change first", async () => {
    // Its routes exist once it is listening, as in Codehouse (main.ts starts it before Neighbourhood Watch).
    await server.start()
    const got = await server.localHttp({ method: "GET", path: "/api/state", user: "ana", signedIn: true })
    expect(got.status).toBe(200)
    expect(JSON.parse(got.body.toString("utf8"))).toHaveProperty("sessions")
    expect((await server.localHttp({ method: "GET", path: "/elsewhere", user: "ana", signedIn: true })).status).toBe(404)
    // The route runs as from its CNW sender, to its end (header, then the request hook); a call at the desk does not.
    const who = await server.localHttp({ method: "GET", path: "/api/remote", user: "ana", signedIn: true })
    expect(JSON.parse(who.body.toString("utf8"))).toEqual({ remote: true, user: "ana", signedIn: true })
    await server.localHttp({ method: "POST", path: "/api/nothing-here", body: "{}", user: "ana", signedIn: true })
    expect(JSON.parse(s.records().filter((r) => r.event === "cnw_http").at(-1)!.inputJson)).toEqual({ method: "POST", path: "/api/nothing-here", user: "ana", signedIn: true })
    // A change that cannot be recorded is not made.
    const original = s.audit.record.bind(s.audit)
    s.audit.record = async (e) => (e.event === "cnw_http" ? false : original(e))
    try {
      expect((await server.localHttp({ method: "POST", path: "/api/nothing-here", body: "{}", user: "ana", signedIn: true })).status).toBe(503)
    } finally {
      s.audit.record = original
    }
  })

  it("refuses a command it cannot record, and the request goes on waiting", async () => {
    const socket = new FakeSocket()
    server.attachRemote(socket as never, { user: "ana", signedIn: true })
    const { id, result } = await waiting()
    const original = s.audit.record.bind(s.audit)
    s.audit.record = async (e) => (e.event === "cnw_command" ? false : original(e))
    try {
      expect(await command(socket, { type: "approve", requestId: id })).toMatchObject({
        ok: false,
        error: { code: "audit" },
      })
    } finally {
      s.audit.record = original
    }
    expect(s.broker.get(id)).toBeDefined()
    s.broker.resolve(id, { kind: "decision", decision: "deny" }, "desktop")
    expect(await result).toMatchObject({ executed: false })
  })
})
