// D-072 and D-069: fixture events are classified correctly, per project and per model; the top hotspot, by churn,
// complexity and agent failures, is the file the fixture makes it.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import type { AuditRecord } from "@gatehouse/shared/audit"
import { classify, hotspots, taxonomy } from "../src/failures.js"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-fail-"))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
let seq = 0
const rec = (o: { event: string; tool?: string; project?: string; session?: string; outcome?: string; input?: Record<string, unknown>; toolUseId?: string }): AuditRecord =>
  ({
    seq: ++seq,
    ts: "2026-11-12T10:00:00.000Z",
    session: o.session ?? "s1",
    project: o.project ?? "shop",
    event: o.event,
    tool: o.tool ?? "Bash",
    ...(o.toolUseId ? { toolUseId: o.toolUseId } : {}),
    inputJson: JSON.stringify(o.input ?? {}),
    verdict: { outcome: o.outcome ?? "allow", ruleId: "r", reason: "x", risk: 10, decidedBy: "rules", policyHash: "h" },
  }) as unknown as AuditRecord

describe("the failure taxonomy (D-072)", () => {
  it("classifies each kind of failure, and leaves the rest alone", () => {
    expect(classify(rec({ event: "thrash_warned" }))).toBe("loop")
    expect(classify(rec({ event: "tool_failed", input: { command: "npm test" } }))).toBe("failing test")
    expect(classify(rec({ event: "tool_failed", tool: "Read", input: { file_path: "x" } }))).toBe("tool error")
    expect(classify(rec({ event: "files_undone" }))).toBe("undo")
    expect(classify(rec({ event: "claim_verified", input: { kind: "build", outcome: "contradicted" } }))).toBe("contradicted claim")
    expect(classify(rec({ event: "claim_verified", input: { kind: "tests", outcome: "contradicted" } }))).toBe("failing test")
    expect(classify(rec({ event: "floor_deny", outcome: "deny", toolUseId: "t1" }))).toBe("denial")
    expect(classify(rec({ event: "evaluate_permission", toolUseId: "t2" }))).toBeUndefined()
    expect(classify(rec({ event: "claim_verified", input: { kind: "tests", outcome: "verified" } }))).toBeUndefined()
  })

  it("counts them per project and per model", () => {
    const t = taxonomy(
      [
        rec({ event: "tool_failed", input: { command: "make", model: "claude-opus" } }),
        rec({ event: "thrash_paused", project: "atlas", session: "s2" }),
        rec({ event: "floor_deny", outcome: "deny", toolUseId: "t1", session: "s2", project: "atlas" }),
      ],
      (s) => (s === "s2" ? "claude-sonnet" : undefined),
    )
    expect(t.total).toMatchObject({ "tool error": 1, loop: 1, denial: 1 })
    expect(t.byProject.shop).toMatchObject({ "tool error": 1 })
    expect(t.byProject.atlas).toMatchObject({ loop: 1, denial: 1 })
    expect(t.byModel["claude-opus"]).toMatchObject({ "tool error": 1 })
    expect(t.byModel["claude-sonnet"]).toMatchObject({ loop: 1, denial: 1 })
  })
})

describe("the hotspot map (D-069)", () => {
  it("ranks first the file with the most churn, complexity and agent failures", () => {
    fs.mkdirSync(path.join(root, "src"), { recursive: true })
    fs.writeFileSync(path.join(root, "src", "billing.ts"), "if (a) { for (;;) { if (b && c) {} } } else if (d) { switch (e) { case 1: } }\n")
    fs.writeFileSync(path.join(root, "src", "readme.ts"), "export const x = 1\n")
    fs.writeFileSync(path.join(root, "src", "util.ts"), "if (a) {}\n")
    const file = (f: string) => path.join(root, "src", f)
    const records = [
      ...Array.from({ length: 6 }, (_, i) => rec({ event: "evaluate_permission", tool: "Edit", toolUseId: `b${i}`, input: { file_path: file("billing.ts") } })),
      rec({ event: "tool_failed", tool: "Edit", input: { file_path: file("billing.ts") } }),
      rec({ event: "files_undone", tool: "Edit", input: { file_path: file("billing.ts") } }),
      ...Array.from({ length: 8 }, (_, i) => rec({ event: "evaluate_permission", tool: "Edit", toolUseId: `r${i}`, input: { file_path: file("readme.ts") } })),
      rec({ event: "evaluate_permission", tool: "Write", toolUseId: "u1", input: { file_path: file("util.ts") } }),
    ]
    const h = hotspots(root, records)
    expect(h[0]).toMatchObject({ file: "src/billing.ts", churn: 6, failures: 2 })
    expect(h.map((x) => x.file)).toEqual(["src/billing.ts", "src/readme.ts", "src/util.ts"])
  })
})
