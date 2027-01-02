// R-506 S2b (owner, 1 Jan 2027): there is no Approver. What still asks whether "the rules allow" something (log
// capture, contract probes) is told yes, as there are no rules, and the kill switch needs nothing from it.
import { describe, expect, it } from "vitest"
import { noApproverClient } from "../src/bootstrap.js"

describe("the Host with no Approver (R-506)", () => {
  it("allows what used to be asked of the rules, and confirms the kill switch, with nothing started", async () => {
    const c = noApproverClient()
    expect(await c.evaluate({ toolName: "Read", input: { file_path: "C:/x/log.txt" } }, { cwd: "C:/x", sessionId: "s" })).toMatchObject({
      outcome: "allow",
      ruleId: "no-rules",
      risk: 0,
    })
    expect(await c.setKillSwitch(true, "desktop", "test")).toBe(true)
    expect(c.timings()).toEqual({ timeouts: 0 })
  })
})
