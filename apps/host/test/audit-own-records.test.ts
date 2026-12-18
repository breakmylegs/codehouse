// UX audit, 18 Dec: the audit page listed Codehouse's own record-keeping (its safety self-tests, power changes, audit
// anchors) as "Low risk 0, Allowed" decisions among yours. They stay in the log; the page leaves them out unless asked.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { redact } from "@gatehouse/policy"
import { AuditWriter } from "@gatehouse/shared/audit"
import { OWN_RECORDS } from "@gatehouse/shared/audit-own"
import { queryAudit } from "../src/api.js"
import { HostAudit } from "../src/hostaudit.js"

let root: string
let auditDir: string
beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-own-"))
  auditDir = path.join(root, "audit")
  const audit = new HostAudit(new AuditWriter({ dir: auditDir, redact: (v) => redact(v, { terms: [] }) }))
  const verdict = (ruleId: string) => ({ outcome: "allow" as const, ruleId, reason: "r", risk: 0, decidedBy: "rules" as const, policyHash: "h" })
  for (const [event, tool, ruleId] of [
    ["evaluate_permission", "Bash", "no-rule"],
    ["canary_run", "canaries", "invariant-canaries"],
    ["power_state_changed", "power", "power-state"],
    ["limit_bypass", "session", "limit-bypass"],
    ["anchor_signed", "audit", "audit-anchor"],
  ] as const)
    await audit.record({ session: "s1", event, channel: "host", tool, cwd: root, input: {}, verdict: verdict(ruleId), latencyMs: 0 })
}, 30_000)
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

describe("Codehouse's own record-keeping in the audit page", () => {
  it("is left out when asked, and your decisions and actions stay", () => {
    const events = (hideOwn: boolean) => queryAudit(auditDir, { limit: 50, hideOwn }).records.map((r) => r.event).sort()
    expect(events(true)).toEqual(["evaluate_permission", "limit_bypass"])
    expect(events(false)).toHaveLength(5)
  })

  it("never names a decision anyone made", () => {
    for (const e of ["evaluate_permission", "human_decision", "self_approved", "limit_bypass", "kill_switch_engaged", "settings_changed", "floor_deny", "extreme_carry_on"])
      expect(OWN_RECORDS.has(e), e).toBe(false)
  })
})
