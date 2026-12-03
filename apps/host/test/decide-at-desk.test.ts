// E-036: "Decide at my desk" from the phone: no more pings, the request first on the desktop, still a deny on timeout.
import { describe, expect, it, vi } from "vitest"
import { Broker, type BrokerRequestSpec } from "../src/broker.js"

const spec = (id: string): BrokerRequestSpec => ({
  kind: "permission",
  sessionId: "s1",
  toolUseId: id,
  toolName: "Bash",
  input: { command: "git push" },
  cwd: "C:/dev/shop",
  project: "shop",
  verdict: { outcome: "escalate", ruleId: "git-remote", reason: "r", risk: 80, decidedBy: "rules", policyHash: "h" },
})

describe("E-036: decide at my desk", () => {
  it("stops the phone and push pings for the request, tells the phone, and decides nothing", async () => {
    const delivered: string[] = []
    const cancelled: string[] = []
    const b = new Broker({
      phoneExpiryMs: 30_000,
      hardTimeoutMs: 60_000,
      redact: (v) => v,
      ladder: () => ({ phoneMs: 50, pushMs: 50 }),
      phone: { deliver: async (r) => void delivered.push(r.id), cancel: async (id, why) => void cancelled.push(`${id}: ${why}`) },
    })
    const pushed: string[] = []
    b.on("push_due", (v) => pushed.push(v.request.id))
    const statuses: string[] = []
    b.on("phone", (p) => statuses.push(p.status))
    const done = b.request(spec("t1"))
    const id = b.list()[0]!.request.id
    expect(b.defer(id)).toBe(true)
    await new Promise((r) => setTimeout(r, 150))
    expect(delivered).toEqual([])
    expect(pushed).toEqual([])
    expect(statuses).toEqual(["desk"])
    expect(cancelled).toEqual([`${id}: You chose to decide this at your desk.`])
    expect(b.get(id)?.phone).toBe("desk")
    expect(b.resolve(id, { kind: "decision", decision: "allow" }, "desktop")).toMatchObject({ ok: true })
    expect(await done).toMatchObject({ outcome: "allow", channel: "desktop" })
    expect(b.defer("not-there")).toBe(false)
  })

  it("still times out to a deny", async () => {
    vi.useFakeTimers()
    try {
      const b = new Broker({ phoneExpiryMs: 1000, hardTimeoutMs: 2000, redact: (v) => v })
      const done = b.request(spec("t2"))
      b.defer(b.list()[0]!.request.id)
      vi.advanceTimersByTime(2001)
      expect((await done).outcome).toBe("timeout")
    } finally {
      vi.useRealTimers()
    }
  })
})
