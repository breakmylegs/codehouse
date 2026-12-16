// A checkpoint for a request to you is taken while you are asked, not before (16 Dec): git took 8.8 s on the owner's
// new laptop, which held every request back from you and from its time limit. The undo point still comes first for an
// allowed call: it runs only once the checkpoint is made. A refused call does not wait for it.
import { describe, expect, it, vi } from "vitest"
import { createCanUseTool, type CanUseDeps } from "../src/canuse.js"

function setup(outcome: "allow" | "deny") {
  let finish!: () => void
  const taken = new Promise<void>((r) => (finish = r))
  let checkpointDone = false
  const order: string[] = []
  const request = vi.fn(async () => {
    order.push(checkpointDone ? "asked after the checkpoint" : "asked while the checkpoint runs")
    return { outcome, channel: "desktop", waitedMs: 1 }
  })
  const deps = {
    sessionId: "s1",
    cwd: "C:/p",
    project: "p",
    approver: { evaluate: async () => ({ outcome: "escalate", ruleId: "no-rule", reason: "ask", risk: 40, decidedBy: "rules", policyHash: "h" }) },
    broker: { request },
    audit: { record: async () => true },
    kill: () => false,
    policy: () => undefined,
    engine: {},
    pwsh: undefined,
    decided: new Set<string>(),
    extreme: () => false,
    notifyAutoApproved: () => undefined,
    log: () => undefined,
    checkpoints: {
      beforeEscalation: async () => {
        await taken
        checkpointDone = true
        order.push("checkpoint made")
        return undefined
      },
    },
  } as unknown as CanUseDeps
  const canUse = createCanUseTool(deps)
  const call = () => canUse("Read", { file_path: "C:/elsewhere/plan.txt" }, { toolUseID: "t1", signal: new AbortController().signal } as never)
  return { call, finish, order, request }
}

describe("the checkpoint for a request to you", () => {
  it("is taken while you are asked, and a refused call does not wait for it", async () => {
    const { call, finish, order, request } = setup("deny")
    const result = await call()
    expect(result?.behavior).toBe("deny")
    expect(request).toHaveBeenCalledTimes(1)
    expect(order).toEqual(["asked while the checkpoint runs"])
    finish()
  })

  it("is made before an allowed call runs", async () => {
    const { call, finish, order } = setup("allow")
    let settled = false
    const pending = call().then((r) => ((settled = true), r))
    await new Promise((r) => setTimeout(r, 30))
    expect(order).toEqual(["asked while the checkpoint runs"])
    expect(settled).toBe(false)
    finish()
    expect((await pending)?.behavior).toBe("allow")
    expect(order).toEqual(["asked while the checkpoint runs", "checkpoint made"])
  })
})
