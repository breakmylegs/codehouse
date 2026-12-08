// O39, the MCP builder: a server you make starts from a starter that runs at once (nothing to install), is reached by a
// session only through the in-process bridge, gets no credentials (invariant 6), runs inside its caps, and says when it
// is not running; the list of servers is read tolerantly and checks what you change.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { afterAll, describe, expect, it, vi } from "vitest"
import { ToolListChangedNotificationSchema } from "@modelcontextprotocol/sdk/types.js"
import { bridgeFor, bridgeName, toolsChanged } from "../src/mcp-builder/bridge.js"
import Fastify from "fastify"
import { registerMcpBuilderRoutes } from "../src/mcp-builder/routes.js"
import { commandFor, McpRunner, toolsFingerprint } from "../src/mcp-builder/runner.js"
import { VIA_HEADER } from "../src/remote-context.js"
import { BuiltServers } from "../src/mcp-builder/store.js"
import type { ToolCallResult } from "./fake-sdk.js"
import { buildStack } from "./stack.js"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-mcp-builder-"))
const runners: McpRunner[] = []
afterAll(async () => {
  for (const r of runners) await r.stopAll()
  fs.rmSync(dir, { recursive: true, force: true })
})

/** A session's view of a bridge: an MCP client connected to its in-process instance. */
async function sessionSide(runner: McpRunner, name: string): Promise<Client> {
  const b = bridgeFor(runner, name)
  const [a, c] = InMemoryTransport.createLinkedPair()
  await b.instance.connect(a)
  const client = new Client({ name: "session", version: "1" })
  await client.connect(c)
  return client
}

describe("the MCP builder (O39)", () => {
  it("makes a server that runs at once, and a session reaches it through the bridge", async () => {
    const store = new BuiltServers(path.join(dir, "d1"))
    const s = await store.create("greeter")
    expect(s).toMatchObject({ name: "greeter", autostart: false, cpu: 20, memoryMb: 512, entry: "server.cjs" })
    const runner = new McpRunner({ store, log: () => undefined })
    runners.push(runner)
    const st = await runner.start("greeter")
    expect(st.error ?? "").toBe("")
    expect(st).toMatchObject({ state: "running", tools: [expect.objectContaining({ name: "hello" })] })
    expect(bridgeFor(runner, "greeter")).toMatchObject({ type: "sdk", name: bridgeName("greeter") })
    const session = await sessionSide(runner, "greeter")
    expect((await session.listTools()).tools.map((t) => t.name)).toEqual(["hello"])
    const r = await session.callTool({ name: "hello", arguments: { name: "Ana" } })
    expect(r.content).toEqual([{ type: "text", text: "Hello, Ana." }])
    // Stopped, the session is told so, and nothing hangs.
    await runner.stop("greeter")
    const after = await session.callTool({ name: "hello", arguments: { name: "Ana" } })
    expect(after).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/not running/) }] })
    await session.close()
  }, 60_000)

  it("gives a server none of the credential variables (invariant 6)", async () => {
    const store = new BuiltServers(path.join(dir, "d2"))
    await store.create("envcheck")
    fs.writeFileSync(
      path.join(store.folder("envcheck"), "server.cjs"),
      `const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js")
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js")
const server = new McpServer({ name: "envcheck", version: "1" })
server.registerTool("env", { description: "names" }, async () => ({ content: [{ type: "text", text: JSON.stringify(Object.keys(process.env).filter((k) => /ANTHROPIC|OAUTH/i.test(k))) }] }))
server.connect(new StdioServerTransport())
`,
    )
    const runner = new McpRunner({
      store,
      log: () => undefined,
      env: { ...process.env, ANTHROPIC_API_KEY: "sk-should-never-reach", CLAUDE_CODE_OAUTH_TOKEN: "tok", ANTHROPIC_AUTH_TOKEN: "t" },
    })
    runners.push(runner)
    expect((await runner.start("envcheck")).state).toBe("running")
    const r = await runner.client("envcheck")!.client.callTool({ name: "env", arguments: {} })
    expect(r.content).toEqual([{ type: "text", text: "[]" }])
    await runner.stop("envcheck")
  }, 60_000)

  it("says why a server that does not start failed, and runs inside its caps when it can", async () => {
    const store = new BuiltServers(path.join(dir, "d3"))
    await store.create("broken")
    fs.writeFileSync(path.join(store.folder("broken"), "server.cjs"), `console.error("no such thing here"); process.exit(3)`)
    const runner = new McpRunner({ store, log: () => undefined, startTimeoutMs: 10_000 })
    runners.push(runner)
    const st = await runner.start("broken")
    expect(st.state).toBe("failed")
    expect(st.error).toMatch(/no such thing here|closed|did not/i)
    const s = store.get("broken")!
    expect(commandFor(s, "C:/f", "C:/L.exe", "node")).toEqual({
      command: "C:/L.exe",
      args: ["--name", "codeh-mcp-broken", "--cpu", "20", "--memory-mb", "512", "--priority", "below", "--", "node", path.join("C:/f", "server.cjs")],
      limited: true,
    })
    expect(commandFor(s, "C:/f", undefined, "node")).toMatchObject({ command: "node", limited: false })
  }, 60_000)

  it("gives a running session a server with /mcp, keeps the Companion, and sends its calls to a person", async () => {
    const s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
    try {
      s.deps.builtBridge = (name) => ({ type: "sdk", name: `built-${name}`, instance: {} })
      let call: ToolCallResult | undefined
      let release: () => void = () => undefined
      const gate = new Promise<void>((r) => (release = r))
      s.sdk.turn = async (api) => {
        await gate
        const t = api.callTool("mcp__built-greeter__hello", { name: "Ana" })
        await s.waitForPending()
        // A server you built is not one the rules know, so its call waits for you like any such server's.
        expect(s.broker.list()[0]?.request.toolName).toBe("mcp__built-greeter__hello")
        s.broker.resolve(s.pendingId(), { kind: "decision", decision: "deny" }, "desktop")
        call = await t
      }
      const session = await s.manager.start({ cwd: s.repo })
      const done = new Promise<void>((res) => session.on("message", (m) => m.type === "result" && res()))
      session.prompt("go")
      await session.useBuilt("greeter")
      const q = s.sdk.queries.at(-1) as unknown as { mcpSets: Record<string, unknown>[] }
      expect(Object.keys(q.mcpSets.at(-1)!).sort()).toEqual(["built-greeter", "companion"])
      expect(session.builtServers()).toEqual(["greeter"])
      release()
      await done
      expect(call).toMatchObject({ executed: false })
      await session.close()
    } finally {
      await s.stop()
    }
  }, 90_000)

  // Owner, 7 Dec: "Sessions should be able to use any running MCP server that is built in Codehouse. And if the MCP
  // isn't running the session is allowed to start it and then use it".
  it("tells a session holding a stopped server when it starts, so its tools appear", async () => {
    const store = new BuiltServers(path.join(dir, "d20"))
    await store.create("lamp")
    const runner = new McpRunner({ store, log: () => undefined, onChange: (st) => void (st.state !== "starting" && toolsChanged(st.name)) })
    runners.push(runner)
    const b = bridgeFor(runner, "lamp")
    const [a, c] = InMemoryTransport.createLinkedPair()
    await b.instance.connect(a)
    let changed = 0
    const session = new Client({ name: "session", version: "1" })
    session.setNotificationHandler(ToolListChangedNotificationSchema, async () => void changed++)
    await session.connect(c)
    expect((await session.listTools()).tools).toEqual([])
    expect(await runner.start("lamp")).toMatchObject({ state: "running" })
    await vi.waitFor(() => expect(changed).toBeGreaterThan(0))
    expect((await session.listTools()).tools.map((t) => t.name)).toEqual(["hello"])
    await runner.stop("lamp")
    await session.close()
  }, 60_000)

  it("gives every session every built server, and one built later once it starts", async () => {
    const s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
    try {
      const names = ["greeter"]
      s.deps.builtBridge = (name) => ({ type: "sdk", name: `built-${name}`, instance: {} })
      s.deps.builtNames = () => names
      const session = await s.manager.start({ cwd: s.repo })
      expect(session.builtServers()).toEqual(["greeter"])
      const q = s.sdk.queries.at(-1) as unknown as { options: { mcpServers: Record<string, unknown> }; mcpSets: Record<string, unknown>[] }
      expect(Object.keys(q.options.mcpServers)).toContain("built-greeter")
      // Held already: its bridge tells it of a change, so it is not given its servers again.
      expect(await session.refreshBuilt("greeter")).toBe(false)
      names.push("lamp")
      expect(await session.refreshBuilt("lamp")).toBe(true)
      expect(Object.keys(q.mcpSets.at(-1)!).sort()).toEqual(["built-greeter", "built-lamp", "companion"])
      await session.close()
    } finally {
      await s.stop()
    }
  }, 90_000)

  // 29 Nov: a server reached over ssh that commits its config first takes about 40 s to answer; 20 s for every server
  // failed it. Each server now has its own time to start.
  it("waits for a server as long as its own time to start, and no longer", async () => {
    const store = new BuiltServers(path.join(dir, "d5"))
    await store.create("slow")
    const src = fs.readFileSync(path.join(store.folder("slow"), "server.cjs"), "utf8")
    fs.writeFileSync(path.join(store.folder("slow"), "server.cjs"), src.replace("server.connect(", "setTimeout(() => server.connect(").replace(/\}\)\s*$/, "}), 7000)\n"))
    const runner = new McpRunner({ store, log: () => undefined })
    runners.push(runner)
    await store.update("slow", { startSec: 5 })
    expect(await runner.start("slow")).toMatchObject({ state: "failed", error: expect.stringMatching(/in time/) })
    await store.update("slow", { startSec: 20 })
    expect(await runner.start("slow")).toMatchObject({ state: "running", tools: [expect.objectContaining({ name: "hello" })] })
    await runner.stop("slow")
  }, 60_000)

  // Owner, 7 Dec: ha, at 1.5 minutes to start, failed each time with "MCP error -32001: Request timed out", the MCP
  // client's own 60 s limit. The client is now given the server's time too.
  it("gives the MCP client the server's own time to start, not its 60 s", async () => {
    const store = new BuiltServers(path.join(dir, "d21"))
    await store.create("patient")
    await store.update("patient", { startSec: 90 })
    const runner = new McpRunner({ store, log: () => undefined })
    runners.push(runner)
    const connect = vi.spyOn(Client.prototype, "connect")
    const list = vi.spyOn(Client.prototype, "listTools")
    try {
      expect((await runner.start("patient")).state).toBe("running")
      expect(connect.mock.calls.at(-1)?.[1]).toMatchObject({ timeout: 90_000 })
      expect(list.mock.calls.at(-1)?.[1]).toMatchObject({ timeout: 90_000 })
    } finally {
      connect.mockRestore()
      list.mockRestore()
      await runner.stop("patient")
    }
  }, 60_000)

  // E-004 (30 Nov; ADR 0038), changed by the owner on 4 Dec ("I shouldnt be asked to trust new changes to the MCP. Just
  // accept all new changes"): a server's tools are pinned on its first start; a later change is accepted by itself
  // once it is recorded, and held only when it cannot be recorded or saved (fail closed).
  it("accepts changed tools by itself once the change is recorded, and holds them only when it cannot be", async () => {
    const store = new BuiltServers(path.join(dir, "d6"))
    await store.create("pinned")
    const events: Array<{ name: string; tools: string[] }> = []
    let recordOk = true
    const runner = new McpRunner({
      store,
      log: () => undefined,
      onToolsChanged: async (name, c) => (recordOk ? (events.push({ name, tools: c.tools }), true) : false),
    })
    runners.push(runner)
    expect(await runner.start("pinned")).not.toHaveProperty("changed")
    const first = store.get("pinned")?.pinnedTools
    expect(first).toMatch(/^[0-9a-f]{64}$/)
    await runner.restart("pinned")
    expect(runner.status("pinned")).not.toHaveProperty("toolsAcceptedAt")
    expect(events).toEqual([])
    await runner.stop("pinned")

    const file = path.join(store.folder("pinned"), "server.cjs")
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("Says hello to someone.", "Says hello, in a new way."))
    const st = await runner.start("pinned")
    expect(st).toMatchObject({ state: "running", toolsAcceptedAt: expect.any(String) })
    expect(st).not.toHaveProperty("changed")
    expect(events).toEqual([{ name: "pinned", tools: ["hello"] }])
    const second = store.get("pinned")?.pinnedTools
    expect(second).not.toBe(first)
    const session = await sessionSide(runner, "pinned")
    expect((await session.listTools()).tools.map((t) => t.name)).toEqual(["hello"])
    expect((await session.callTool({ name: "hello", arguments: { name: "Ana" } })).content).toEqual([{ type: "text", text: "Hello, Ana." }])
    await session.close()
    await runner.stop("pinned")

    // Fail closed: a change that cannot be recorded is held, and you can still accept it at the computer.
    recordOk = false
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("Says hello, in a new way.", "Says hello once more."))
    expect(await runner.start("pinned")).toMatchObject({ state: "running", changed: true })
    expect(store.get("pinned")?.pinnedTools).toBe(second)
    const held = await sessionSide(runner, "pinned")
    expect((await held.listTools()).tools).toEqual([])
    expect(await held.callTool({ name: "hello", arguments: { name: "Ana" } })).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/could not record/) }] })
    const routeEvents: string[] = []
    const app = Fastify()
    registerMcpBuilderRoutes(app, {
      store,
      runner,
      audit: { record: async (e) => (routeEvents.push(e.event), true) },
      startBuilder: async () => "",
      useInSession: async () => undefined,
    })
    const remote = await app.inject({ method: "POST", url: "/api/mcp-servers/pinned/trust", headers: { [VIA_HEADER]: JSON.stringify({ user: "ana", signedIn: true }) }, payload: {} })
    expect(remote.statusCode).toBe(403)
    expect((await app.inject({ method: "POST", url: "/api/mcp-servers/pinned/trust", payload: {} })).statusCode).toBe(200)
    expect(routeEvents).toEqual(["mcp_server_trusted"])
    expect((await held.listTools()).tools.map((t) => t.name)).toEqual(["hello"])
    await held.close()
    await runner.stop("pinned")
    await app.close()

    // Fail closed: a first pin that cannot be saved holds it as well.
    await store.create("unpinned")
    const pin = store.pin.bind(store)
    store.pin = () => Promise.reject(new Error("disk full"))
    expect(await runner.start("unpinned")).toMatchObject({ state: "running", changed: true })
    store.pin = pin
    await runner.stop("unpinned")
  }, 120_000)

  // Owner, 4 Dec: "Where they stop in normal operation and not by a user they should start again."
  it("starts a server again that stopped by itself, and never one you stopped", async () => {
    const store = new BuiltServers(path.join(dir, "d7"))
    await store.create("flaky")
    const file = path.join(store.folder("flaky"), "server.cjs")
    // It stops by itself a second after it starts, each time.
    fs.writeFileSync(file, fs.readFileSync(file, "utf8") + "\nsetTimeout(() => process.exit(1), 1000)\n")
    const runner = new McpRunner({ store, log: () => undefined, retryDelaysMs: [300] })
    runners.push(runner)
    const first = await runner.start("flaky")
    expect(first.state).toBe("running")
    await vi.waitFor(() => expect(runner.status("flaky")).toMatchObject({ state: "failed", retryAt: expect.any(String) }), { timeout: 15_000 })
    await vi.waitFor(() => expect(runner.status("flaky")).toMatchObject({ state: "running" }), { timeout: 15_000 })
    expect(runner.status("flaky").startedAt).not.toBe(first.startedAt)
    await runner.stop("flaky")
    await new Promise((r) => setTimeout(r, 2000))
    expect(runner.status("flaky")).toMatchObject({ state: "stopped" })
    expect(runner.status("flaky")).not.toHaveProperty("retryAt")

    // Stopped while it was still starting: when that start fails, it is not tried again.
    await store.create("hangs")
    fs.writeFileSync(path.join(store.folder("hangs"), "server.cjs"), "setInterval(() => undefined, 1000)\n")
    await store.update("hangs", { startSec: 5 })
    const starting = runner.start("hangs")
    await new Promise((r) => setTimeout(r, 300))
    await runner.stop("hangs")
    await starting
    await new Promise((r) => setTimeout(r, 1000))
    expect(runner.status("hangs")).not.toHaveProperty("retryAt")
    expect(runner.status("hangs").state).not.toBe("running")
  }, 60_000)

  // Owner, 8 Dec (Home Services: ha "drops often in the middle of a task"): each drop is kept and shown, and a call that
  // comes while it is starting again waits for it rather than failing at once.
  it("keeps when a server last dropped, and a call waits for it to come back", async () => {
    const store = new BuiltServers(path.join(dir, "d22"))
    await store.create("drops")
    const file = path.join(store.folder("drops"), "server.cjs")
    // It stops by itself two seconds after it starts, each time.
    fs.writeFileSync(file, fs.readFileSync(file, "utf8") + "\nsetTimeout(() => process.exit(1), 2000)\n")
    const runner = new McpRunner({ store, log: () => undefined, retryDelaysMs: [500] })
    runners.push(runner)
    expect((await runner.start("drops")).state).toBe("running")
    expect(runner.status("drops")).not.toHaveProperty("lastDroppedAt")
    const session = await sessionSide(runner, "drops")
    await vi.waitFor(() => expect(runner.status("drops")).toMatchObject({ state: "failed", drops: 1, lastDroppedAt: expect.any(String) }), { timeout: 15_000 })
    // Called while it is down: the call waits for the restart and goes through.
    const r = await session.callTool({ name: "hello", arguments: { name: "Ana" } })
    expect(r.content).toEqual([{ type: "text", text: "Hello, Ana." }])
    await runner.stop("drops")
    // Stopped by you: a call does not wait, and says it is not running.
    const after = await session.callTool({ name: "hello", arguments: { name: "Ana" } })
    expect(after).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/not running/) }] })
    await session.close()
  }, 60_000)

  // Owner, 4 Dec: "Where the app has crashed and restarts the MCP servers should start."
  it("starts again with Codehouse the servers that were running, and not the ones you stopped", async () => {
    const data = path.join(dir, "d8")
    const store = new BuiltServers(data)
    await store.create("kept")
    await store.create("stopped")
    const before = new McpRunner({ store, log: () => undefined })
    runners.push(before)
    await before.start("kept")
    await before.start("stopped")
    await before.stop("stopped")
    // Codehouse closes (or a crash leaves the file as it was).
    await before.stopAll()
    expect(store.get("kept")).toMatchObject({ wasRunning: true })
    expect(store.get("stopped")).not.toHaveProperty("wasRunning")
    const after = new McpRunner({ store: new BuiltServers(data), log: () => undefined })
    runners.push(after)
    await after.startAutostart()
    expect(after.status("kept").state).toBe("running")
    expect(after.status("stopped").state).toBe("stopped")
    await after.stop("kept")
  }, 60_000)

  it("fingerprints what Claude is told about the tools, not the order it comes in", () => {
    const a = { name: "a", description: "x", inputSchema: { type: "object" as const, properties: { p: { type: "string" }, q: { type: "number" } } } }
    const b = { name: "b", inputSchema: { type: "object" as const } }
    const reordered = { name: "a", inputSchema: { properties: { q: { type: "number" }, p: { type: "string" } }, type: "object" as const }, description: "x" }
    expect(toolsFingerprint([a, b])).toBe(toolsFingerprint([b, reordered]))
    expect(toolsFingerprint([a, b])).not.toBe(toolsFingerprint([{ ...a, description: "y" }, b]))
    expect(toolsFingerprint([a, b])).not.toBe(toolsFingerprint([a, { ...b, annotations: { readOnlyHint: true } }]))
  })

  it("reads its list tolerantly, keeps what it does not know, and checks names and limits", async () => {
    const data = path.join(dir, "d4")
    fs.mkdirSync(data, { recursive: true })
    fs.writeFileSync(
      path.join(data, "mcp-servers.json"),
      JSON.stringify({ later: 1, servers: [{ name: "ok-one", autostart: true, cpu: 50, memoryMb: 1024, entry: "server.cjs", extra: "kept" }, { name: "Bad Name" }, "junk", { name: "escape", entry: "../../x.js" }] }),
    )
    const store = new BuiltServers(data)
    expect(store.list().map((s) => s.name)).toEqual(["ok-one", "escape"])
    expect(store.get("escape")!.entry).toBe("server.cjs")
    await store.update("ok-one", { cpu: 10 })
    const raw = JSON.parse(fs.readFileSync(path.join(data, "mcp-servers.json"), "utf8"))
    expect(raw.later).toBe(1)
    expect(raw.servers[0]).toMatchObject({ cpu: 10, extra: "kept", autostart: true })
    expect(raw.servers).toContain("junk")
    await expect(store.update("ok-one", { cpu: 101 })).rejects.toThrow(/0 to 100/)
    await expect(store.update("ok-one", { memoryMb: 10 })).rejects.toThrow(/64 MB/)
    // The time to start: 20 s unless set, 5 to 600, anything else read as the default.
    expect(store.get("ok-one")!.startSec).toBe(20)
    await expect(store.update("ok-one", { startSec: 4 })).rejects.toThrow(/5 to 600 seconds/)
    await store.update("ok-one", { startSec: 90 })
    expect(store.get("ok-one")!.startSec).toBe(90)
    raw.servers[0].startSec = "soon"
    fs.writeFileSync(path.join(data, "mcp-servers.json"), JSON.stringify(raw))
    expect(new BuiltServers(data).get("ok-one")!.startSec).toBe(20)
    await expect(store.create("Bad Name")).rejects.toThrow(/lower case/)
    await expect(store.create("ok-one")).rejects.toThrow(/already/)
    expect(() => store.folder("../x")).toThrow()
  })
})
