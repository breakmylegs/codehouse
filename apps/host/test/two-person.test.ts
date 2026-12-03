// E-032: the two-person rule. For a project under it, a Severe allow needs the desktop and the phone's passkey.
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Broker, type BrokerRequestSpec, type Resolution } from "../src/broker.js"
import { needsTwo } from "../src/two-person.js"
import { buildStack, type Stack } from "./stack.js"

const spec = (over: Partial<BrokerRequestSpec> = {}): BrokerRequestSpec => ({
  kind: "permission",
  sessionId: "s1",
  toolUseId: "t1",
  toolName: "Bash",
  input: { command: "terraform destroy" },
  cwd: "C:/dev/client",
  project: "client",
  verdict: { outcome: "escalate", ruleId: "iac", reason: "r", risk: 92, decidedBy: "rules", policyHash: "h" },
  ...over,
})
const broker = (hardTimeoutMs = 60_000) =>
  new Broker({ phoneExpiryMs: 30_000, hardTimeoutMs, redact: (v) => v, coSign: (s) => needsTwo(s.project, s.verdict.risk, { projects: ["Client"] }) })
const allow = { kind: "decision" as const, decision: "allow" as const }

describe("E-032: the two-person rule", () => {
  it("needs the desktop and the phone, in either order, and records the first as half", async () => {
    for (const [first, second] of [["desktop", "phone"], ["phone", "desktop"]] as const) {
      const b = broker()
      const halves: string[] = []
      b.on("half", (h) => halves.push(h.side))
      const done = b.request(spec())
      const id = b.list()[0]!.request.id
      expect(b.resolve(id, allow, first)).toMatchObject({ ok: false, reason: "co-sign-pending" })
      expect(b.get(id)).toBeDefined()
      expect(b.resolve(id, allow, first)).toMatchObject({ ok: false, reason: "co-sign-pending", detail: expect.stringContaining("the other one") })
      expect(b.resolve(id, allow, second)).toMatchObject({ ok: true })
      expect(await done).toMatchObject({ outcome: "allow", channel: second, coSigned: true })
      expect(halves).toEqual([first])
    }
  })

  it("never takes a notification's code, an edited input or a remember, and a deny from either is a deny", async () => {
    const b = broker()
    const done = b.request(spec())
    const id = b.list()[0]!.request.id
    expect(b.resolve(id, allow, "push")).toMatchObject({ ok: false, reason: "not-allowed-on-channel" })
    expect(b.resolve(id, { ...allow, updatedInput: { command: "ls" } }, "desktop")).toMatchObject({ ok: false, reason: "invalid-answer" })
    expect(b.resolve(id, { ...allow, remember: true }, "desktop")).toMatchObject({ ok: false, reason: "invalid-answer" })
    expect(b.resolve(id, allow, "desktop")).toMatchObject({ reason: "co-sign-pending" })
    expect(b.resolve(id, { kind: "decision", decision: "deny" }, "phone")).toMatchObject({ ok: true })
    expect(await done).toMatchObject({ outcome: "deny", channel: "phone" })
  })

  it("is a deny when the second never comes", async () => {
    const b = broker(300)
    const done = b.request(spec())
    b.resolve(b.list()[0]!.request.id, allow, "desktop")
    expect(((await done) as Resolution).outcome).toBe("timeout")
  })

  it("leaves everything else as it was: one allow, from any channel", async () => {
    for (const s of [spec({ project: "other" }), spec({ verdict: { ...spec().verdict, risk: 84 } })]) {
      const b = broker()
      const done = b.request(s)
      expect(b.resolve(b.list()[0]!.request.id, allow, "desktop")).toMatchObject({ ok: true })
      expect((await done).coSigned).toBeUndefined()
    }
  })
})

describe("E-032: Max approval leaves a two-person request to the two", () => {
  let s: Stack
  beforeAll(async () => {
    s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000, config: { twoPerson: { projects: ["proj"] } } })
  }, 120_000)
  afterAll(() => s?.stop())

  it(
    "asks the desktop and the phone about a Severe call instead of approving it",
    async () => {
      // What happens in the turn is kept and checked after it: an expectation that fails inside a turn script is not
      // seen by the test.
      const seen: { ruleId?: string; first?: unknown; second?: unknown; reached: boolean } = { reached: false }
      s.sdk.turn = async (api) => {
        const call = api.callTool("Read", { file_path: "\\\\fileserver\\share\\secrets.txt" }, { toolUseId: "unc" })
        try {
          await s.waitForPending(1, 15_000)
          seen.reached = true
          const id = s.pendingId()
          seen.ruleId = s.broker.get(id)?.request.verdict.ruleId
          seen.first = s.broker.resolve(id, allow, "desktop")
          seen.second = s.broker.resolve(id, allow, "phone")
        } catch {
          // Max approval answered it without asking: seen.reached stays false.
        }
        await call
      }
      const session = await s.manager.start({ cwd: s.repo, mode: "default", extreme: true, extremeMax: true })
      const done = new Promise<void>((resolve) => session.on("message", (m) => m.type === "result" && resolve()))
      session.prompt("read it")
      await done
      expect(seen.reached).toBe(true)
      expect(seen.ruleId).toBe("unc-path")
      expect(seen.first).toMatchObject({ ok: false, reason: "co-sign-pending" })
      expect(seen.second).toMatchObject({ ok: true })
    },
    180_000,
  )
})
