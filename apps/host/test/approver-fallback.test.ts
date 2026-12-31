// N36 (Everworld R-443, owner FI-129): when the Approver cannot answer in time, the same signed rules decide in the Host,
// at once, recorded as the Host's decision; never an allow without a rule or a record.
import http from "node:http"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Verdict } from "@gatehouse/shared"
import { ApproverClient } from "../src/approver-client.js"
import { FALLBACK_EVENT, hostFallback } from "../src/approver-fallback.js"

const allow: Verdict = { outcome: "allow", ruleId: "safe-read", reason: "ok", risk: 0, decidedBy: "rules", policyHash: "h1" }
const call = { toolName: "Read", input: { file_path: "src/a.ts" } }
const ctx = { cwd: "C:/dev", sessionId: "s1", toolUseId: "t1" }

let server: http.Server
let port = 0
let handler: (req: http.IncomingMessage, res: http.ServerResponse) => void = () => undefined
beforeAll(async () => {
  server = http.createServer((req, res) => {
    req.resume()
    handler(req, res)
  })
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()))
  port = (server.address() as { port: number }).port
})
afterAll(async () => {
  server.closeAllConnections()
  await new Promise<void>((r) => server.close(() => r()))
})

describe("the Host's own copy of the rules (N36)", () => {
  it("decides with the engine, records that the Host decided, and stops at the kill switch", async () => {
    const audited: Array<{ event: string; input: Record<string, unknown>; verdict: Verdict }> = []
    let killed = false
    const f = hostFallback({
      engine: { evaluate: async () => allow },
      policyHash: () => "h1",
      killed: () => killed,
      audit: async (r) => (audited.push(r), true),
    })
    expect(await f(call, ctx)).toEqual(allow)
    expect(audited[0]).toMatchObject({ event: FALLBACK_EVENT, input: { evaluator: "host" }, verdict: allow })
    killed = true
    expect(await f(call, ctx)).toMatchObject({ outcome: "deny", ruleId: "kill-switch" })
  })

  it("cannot decide with no policy loaded, nor allow what it could not record", async () => {
    const noPolicy = hostFallback({ engine: { evaluate: async () => allow }, policyHash: () => undefined, killed: () => false, audit: async () => true })
    expect(await noPolicy(call, ctx)).toBeUndefined()
    const unrecorded = hostFallback({ engine: { evaluate: async () => allow }, policyHash: () => "h1", killed: () => false, audit: async () => false })
    expect(await unrecorded(call, ctx)).toBeUndefined()
    const deny: Verdict = { ...allow, outcome: "deny", ruleId: "destructive-shell" }
    const unrecordedDeny = hostFallback({ engine: { evaluate: async () => deny }, policyHash: () => "h1", killed: () => false, audit: async () => false })
    expect(await unrecordedDeny(call, ctx)).toEqual(deny)
  })

  it("is used at once when the Approver times out or drops, not for a broken answer; when it cannot decide, the retries follow", async () => {
    let asked = 0
    const fallback = async () => (asked++, allow)
    // Times out.
    handler = () => undefined
    const slow = new ApproverClient({ url: `http://127.0.0.1:${port}/mcp`, token: "t".repeat(32), timeoutMs: 50, fallback })
    expect(await slow.evaluate(call, ctx)).toEqual(allow)
    expect(asked).toBe(1)
    // A broken answer is not load: the Approver's own failure stands (it escalates), the Host does not decide instead.
    handler = (_q, res) => void res.writeHead(500).end("boom")
    const broken = new ApproverClient({ url: `http://127.0.0.1:${port}/mcp`, token: "t".repeat(32), timeoutMs: 50, fallback })
    expect(await broken.evaluate(call, ctx)).toMatchObject({ outcome: "escalate", ruleId: "evaluator-unavailable" })
    expect(asked).toBe(1)
    // The fallback could not decide: it escalates as before (never an allow).
    handler = () => undefined
    const none = new ApproverClient({ url: `http://127.0.0.1:${port}/mcp`, token: "t".repeat(32), timeoutMs: 30, fallback: async () => undefined })
    expect(await none.evaluate({ toolName: "Bash", input: { command: "git status" } }, ctx)).toMatchObject({ outcome: "escalate", ruleId: "evaluator-unavailable" })
  }, 60_000)
})
