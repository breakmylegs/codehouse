// D-087, the interruption budget: with batching on, the notices that can wait come as one summary; with it off, each at
// once; and a request that needs you reaches the phone at once whatever the setting, since it never passes the batcher.
import { describe, expect, it, vi } from "vitest"
import { Broker } from "../src/broker.js"
import { NoticeBatcher } from "../src/notice-batch.js"

describe("the interruption budget (D-087)", () => {
  it("sends the notices that can wait as one summary, or each at once when it is off", async () => {
    vi.useFakeTimers()
    try {
      const sent: Array<{ title: string; body: string }> = []
      let minutes: number | undefined = 15
      const b = new NoticeBatcher({ send: async (n) => void sent.push(n), minutes: () => minutes })
      b.add({ title: "Session finished", body: "", project: "shop" })
      b.add({ title: "Claude", body: "The migration is done.", project: "atlas" })
      b.add({ title: "Codehouse digest", body: "3 sessions", project: "Codehouse" })
      expect(sent).toEqual([])
      await vi.advanceTimersByTimeAsync(15 * 60_000)
      expect(sent).toEqual([{ title: "3 updates", body: "shop: Session finished\natlas: Claude, The migration is done.\nCodehouse: Codehouse digest, 3 sessions", project: "Codehouse" }])
      minutes = undefined
      b.add({ title: "Session finished", body: "", project: "shop" })
      await vi.advanceTimersByTimeAsync(0)
      expect(sent).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it("sends a request that needs you to the phone at once, with batching on", async () => {
    const delivered: string[] = []
    const batcher = new NoticeBatcher({ send: async () => undefined, minutes: () => 60 })
    const broker = new Broker({
      phoneExpiryMs: 60_000,
      hardTimeoutMs: 120_000,
      redact: (v) => v,
      phone: { deliver: async (r: { id: string }) => void delivered.push(r.id), cancel: async () => undefined } as never,
    })
    batcher.add({ title: "Session finished", body: "", project: "shop" })
    const done = broker.request({
      kind: "permission",
      sessionId: "s1",
      toolUseId: "t1",
      toolName: "Bash",
      input: { command: "make deploy" },
      cwd: "C:/p",
      project: "p",
      verdict: { outcome: "escalate", ruleId: "no-rule", reason: "x", risk: 40, decidedBy: "rules", policyHash: "h" },
    })
    await vi.waitFor(() => expect(delivered).toHaveLength(1))
    expect(batcher.held()).toBe(1)
    broker.resolve(broker.list()[0]!.request.id, { kind: "decision", decision: "deny" }, "desktop")
    await done
    batcher.stop()
  })
})
