// N38 (Everworld FI-207, FI-208 and FI-210, 2 Jan 2027): HQ-managed sessions stream live to Everworld's relay on
// 127.0.0.1, as Codehouse and CNW show them, redacted first, and nothing else on the computer is in the stream.
import { EventEmitter } from "node:events"
import http from "node:http"
import Fastify from "fastify"
import { describe, expect, it } from "vitest"
import { registerHqRoutes } from "../src/hq-routes.js"
import { cut, HqStream, parseAfter, type HqLine, type HqSessionInfo } from "../src/hq-stream.js"
import { checkHostRequest } from "../src/server-guard.js"

function setup(list: HqSessionInfo[] = []) {
  const mgr = new EventEmitter() as EventEmitter & { sessions(): HqSessionInfo[] }
  mgr.sessions = () => list
  const broker = new EventEmitter()
  const stream = new HqStream({
    sources: mgr as never,
    approvals: broker as never,
    scope: (s) => (s.cwd.startsWith("C:/ew") ? "programme" : undefined),
    redact: (t) => t.replaceAll("hunter2", "[redacted]"),
    now: () => Date.parse("2027-01-02T12:00:00Z"),
  })
  const lines: HqLine[] = []
  stream.on("line", (l: HqLine) => lines.push(l))
  return { mgr, broker, stream, lines }
}

const prog: HqSessionInfo = { id: "p1", cwd: "C:/ew", title: "Programme", state: "idle", sdkSessionId: "sdk-1" }
const mine: HqSessionInfo = { id: "m1", cwd: "C:/mine", title: "Mine", state: "idle" }

describe("the HQ session stream (N38)", () => {
  it("streams what an HQ-managed session does, redacted, in order, and never another session", () => {
    const { mgr, broker, lines } = setup([prog, mine])
    mgr.emit("session", { ...prog, state: "running" })
    mgr.emit("prompted", { sessionId: "p1", text: "use hunter2 please" })
    mgr.emit("message", { sessionId: "p1", message: { type: "stream_event", event: { type: "content_block_start", content_block: { type: "thinking" } } } })
    mgr.emit("message", { sessionId: "p1", message: { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Look" } } } })
    mgr.emit("message", {
      sessionId: "p1",
      message: { type: "assistant", message: { content: [{ type: "text", text: "Looking" }, { type: "tool_use", id: "t1", name: "Bash", input: { command: "echo hunter2" } }] } },
    })
    mgr.emit("message", { sessionId: "p1", message: { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "x".repeat(5000) }] } } })
    mgr.emit("message", { sessionId: "p1", message: { type: "system", subtype: "task_started", task_id: "k1", description: "Sweep" } })
    mgr.emit("message", { sessionId: "p1", message: { type: "system", subtype: "task_notification", task_id: "k1", status: "completed" } })
    broker.emit("created", { request: { id: "a1", sessionId: "p1", toolName: "Bash" } })
    // Another session on the computer: nothing of it.
    mgr.emit("session", { ...mine, state: "running" })
    mgr.emit("prompted", { sessionId: "m1", text: "private" })
    mgr.emit("message", { sessionId: "m1", message: { type: "assistant", message: { content: [{ type: "text", text: "private" }] } } })
    broker.emit("created", { request: { id: "a2", sessionId: "m1", toolName: "Bash" } })

    expect(lines.every((l) => l.sessionId === "p1" && l.hqSessionKey === "sdk-1")).toBe(true)
    expect(lines.map((l) => l.seq)).toEqual(lines.map((_, i) => i + 1))
    expect(lines.map((l) => l.type)).toEqual([
      "state",
      "queued_message",
      "thinking",
      "thinking",
      "assistant_delta",
      "assistant_done",
      "tool_start",
      "tool_result",
      "subagent_start",
      "subagent_end",
      "approval_pending",
    ])
    expect(lines[1]!.data).toEqual({ text: "use [redacted] please" })
    expect(lines[6]!.data).toMatchObject({ id: "t1", name: "Bash", input: '{"command":"echo [redacted]"}' })
    expect(Buffer.byteLength(String(lines[7]!.data.output))).toBeLessThanOrEqual(2048)
    expect(String(lines[7]!.data.output)).toMatch(/\[cut at 2 KB\]$/)
    expect(JSON.stringify(lines)).not.toContain("hunter2")
  })

  it("catches a reader up from where it was, or sends a snapshot when it cannot", () => {
    const { mgr, stream, lines } = setup([prog])
    for (let i = 0; i < 5; i++) mgr.emit("prompted", { sessionId: "p1", text: `m${i}` })
    expect(stream.catchUp({ epoch: stream.epoch, seq: { p1: 3 } }).map((l) => l.seq)).toEqual([4, 5])
    for (const after of [{}, { epoch: "other", seq: { p1: 3 } }, { epoch: stream.epoch }]) {
      const [snap] = stream.catchUp(after)
      expect(snap).toMatchObject({ type: "snapshot", seq: 5, data: { class: "programme", title: "Programme" } })
      expect((snap!.data.recent as HqLine[]).map((l) => l.seq)).toEqual([1, 2, 3, 4, 5])
    }
    expect(lines).toHaveLength(5)
    expect(parseAfter(`${stream.epoch}:p1=3,x=7`)).toEqual({ epoch: stream.epoch, seq: { p1: 3, x: 7 } })
    expect(cut("é".repeat(2000))).toMatch(/\[cut at 2 KB\]$/)
  })

  it("says when a session leaves the stream, and says a pause at the limit is one", () => {
    const { mgr, lines } = setup([prog])
    mgr.emit("session", { ...prog, state: "running", paused: { soft: true } })
    mgr.emit("session", { ...prog, state: "ended" })
    mgr.emit("prompted", { sessionId: "p1", text: "after" })
    expect(lines.map((l) => [l.type, l.data.state])).toEqual([
      ["state", "limit"],
      ["state", "ended"],
    ])
    expect(lines[0]!.data).toMatchObject({ paused: { soft: true } })
  })
})

describe("the relay's routes (N38)", () => {
  const guard = (url: string, headers: Record<string, string>, nodeToken?: string) =>
    checkHostRequest({ url, headers: { host: "127.0.0.1:4000", ...headers } }, { token: "u".repeat(40), port: 4000, ...(nodeToken ? { nodeToken } : {}) })

  it("open with the relay's own token only, with no Origin, and that token opens nothing else", () => {
    const node = { authorization: `Bearer ${"n".repeat(64)}` }
    const ui = { authorization: `Bearer ${"u".repeat(40)}` }
    expect(guard("/node/v1/stream", node, "n".repeat(64))).toEqual({ ok: true })
    expect(guard("/node/v1/stream", ui, "n".repeat(64))).toMatchObject({ ok: false, status: 401 })
    expect(guard("/node/v1/stream", { ...node, origin: "http://127.0.0.1:4000" }, "n".repeat(64))).toMatchObject({ ok: false, status: 401 })
    expect(guard("/%6Eode/v1/stream", ui, "n".repeat(64))).toMatchObject({ ok: false, status: 401 })
    expect(guard("/node/v1/stream", node)).toMatchObject({ ok: false, status: 401 })
    expect(guard("/api/state", node, "n".repeat(64))).toMatchObject({ ok: false, status: 401 })
    expect(guard("/api/state", ui, "n".repeat(64))).toEqual({ ok: true })
  })

  it("stream what is there, then each line as it comes", async () => {
    const { mgr, stream } = setup([prog])
    mgr.emit("prompted", { sessionId: "p1", text: "first" })
    const app = Fastify()
    registerHqRoutes(app, stream, 50)
    await app.listen({ host: "127.0.0.1", port: 0 })
    const port = (app.server.address() as { port: number }).port
    try {
      const got: Array<Record<string, unknown>> = []
      await new Promise<void>((resolve, reject) => {
        const req = http.get({ host: "127.0.0.1", port, path: `/node/v1/stream?after=${stream.epoch}:p1=0` }, (res) => {
          expect(res.headers["content-type"]).toMatch(/ndjson/)
          let buf = ""
          res.on("data", (c: Buffer) => {
            buf += c.toString("utf8")
            let i
            while ((i = buf.indexOf("\n")) >= 0) {
              got.push(JSON.parse(buf.slice(0, i)) as Record<string, unknown>)
              buf = buf.slice(i + 1)
            }
            if (got.length === 1) mgr.emit("prompted", { sessionId: "p1", text: "second" })
            if (got.some((l) => l.type === "ping") && got.length >= 3) {
              req.destroy()
              resolve()
            }
          })
        })
        req.on("error", (e) => (got.length >= 3 ? resolve() : reject(e)))
      })
      expect(got.slice(0, 2).map((l) => [l.type, l.seq, (l.data as { text?: string }).text])).toEqual([
        ["user_message", 1, "first"],
        ["user_message", 2, "second"],
      ])
      expect(got.some((l) => l.type === "ping")).toBe(true)
    } finally {
      await app.close()
    }
  })
})
