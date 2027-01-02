// FI-197 (owner, 2 Jan 2027): "When a limit is bypassed for this session it should apply to all its managed sessions as
// well." Which sessions a bypass covers.
import { describe, expect, it } from "vitest"
import { bypassOwners, coverCounts } from "../src/bypass-groups.js"

describe("the sessions a bypass covers (FI-197)", () => {
  it("covers the sessions it started and theirs, and HQ's managed sessions under the programme session", () => {
    const owners = bypassOwners([
      { id: "prog", hq: "programme", hasBypass: true },
      { id: "child", startedBy: "prog", hasBypass: false },
      { id: "grandchild", startedBy: "child", hasBypass: false },
      { id: "worker", hq: "worker", hasBypass: false },
      { id: "acq", hq: "acquired", hasBypass: false },
      { id: "hqOther", hq: "hq", hasBypass: false },
      { id: "mine", hasBypass: false },
      { id: "ownBypass", startedBy: "prog", hasBypass: true },
    ])
    expect(Object.fromEntries(owners)).toEqual({ child: "prog", grandchild: "prog", worker: "prog", acq: "prog" })
    expect(coverCounts(owners).get("prog")).toBe(4)
  })

  it("covers nothing HQ manages when the programme session has no bypass, and stops at the nearest bypass up the chain", () => {
    const owners = bypassOwners([
      { id: "prog", hq: "programme", hasBypass: false },
      { id: "worker", hq: "worker", hasBypass: false },
      { id: "a", hasBypass: true },
      { id: "b", startedBy: "a", hasBypass: true },
      { id: "c", startedBy: "b", hasBypass: false },
    ])
    expect(Object.fromEntries(owners)).toEqual({ c: "b" })
  })
})
