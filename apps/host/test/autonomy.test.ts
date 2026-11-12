// D-019, earned-autonomy proposals: a project's record earns a proposal only with enough allowed work, nothing undone,
// no floor hits and checked claims; the proposal applies nothing by itself.
import { describe, expect, it } from "vitest"
import type { AuditRecord } from "@gatehouse/shared/audit"
import { EARN, trackRecords } from "../src/autonomy.js"

const now = Date.parse("2026-11-12T12:00:00Z")
let seq = 0
const rec = (project: string, event: string, decidedBy = "rules", outcome = "allow", input: Record<string, unknown> = {}, toolUseId: string | undefined = `t${seq}`): AuditRecord =>
  ({ seq: ++seq, ts: "2026-11-10T10:00:00.000Z", session: "s", project, event, tool: "Bash", toolUseId, inputJson: JSON.stringify(input), verdict: { outcome, ruleId: "r", reason: "x", risk: 10, decidedBy, policyHash: "h" } }) as unknown as AuditRecord

describe("earned-autonomy proposals (D-019)", () => {
  it("earns a proposal only with enough allowed work, nothing undone, no floor hits and checked claims", () => {
    const good = [
      ...Array.from({ length: EARN.allowed }, () => rec("shop", "evaluate_permission")),
      ...Array.from({ length: 3 }, () => rec("shop", "claim_verified", "rules", "allow", { outcome: "verified" }, undefined)),
    ]
    const undone = [...good.map((r) => ({ ...r, project: "atlas" })), rec("atlas", "files_undone", "human-desktop", "allow", {}, undefined)]
    const floor = [...good.map((r) => ({ ...r, project: "lab" })), rec("lab", "floor_deny", "floor", "deny")]
    const records = trackRecords([...good, ...undone, ...floor] as AuditRecord[], now)
    const by = Object.fromEntries(records.map((r) => [r.project, r]))
    expect(by.shop).toMatchObject({ earned: true, allowed: EARN.allowed, verified: 3, undone: 0, floorHits: 0 })
    expect(by.atlas).toMatchObject({ earned: false, why: "Not yet: 1 undone." })
    expect(by.lab).toMatchObject({ earned: false, why: "Not yet: 1 blocked by the floor." })
    // Old work does not count.
    expect(trackRecords(good, now + 40 * 86_400_000)).toEqual([])
  })

  it("never applies a proposal by itself: working it out changes nothing", () => {
    const records = Array.from({ length: EARN.allowed + 5 }, () => rec("shop", "evaluate_permission"))
    const before = JSON.stringify(records)
    const out = trackRecords(records, now)
    expect(JSON.stringify(records)).toBe(before)
    expect(Object.keys(out[0]!).sort()).toEqual(["allowed", "earned", "floorHits", "project", "sealedPasses", "undone", "verified", "why"])
  })
})
