// @vitest-environment jsdom
// D-088, adaptive explanation depth: the depth chosen persists per area, and a floor decision is always shown in full.
import { beforeEach, describe, expect, it } from "vitest"
import { readDepth, saveDepth, stagesAt } from "../src/lib/explainDepth"

const trace = [
  { stage: "The floor", found: "nothing matched" },
  { stage: "Deny rules", found: "nothing matched" },
  { stage: "Allow and ask rules", found: "asked by force-push" },
]

beforeEach(() => localStorage.clear())

describe("adaptive explanation depth (D-088)", () => {
  it("keeps the depth chosen for each area", () => {
    expect(readDepth("approvals")).toBe("normal")
    saveDepth("approvals", "short")
    saveDepth("timeline", "full")
    expect(readDepth("approvals")).toBe("short")
    expect(readDepth("timeline")).toBe("full")
  })

  it("shows the stages for the depth, and a floor decision always in full", () => {
    expect(stagesAt(trace, "short", true)).toEqual([])
    expect(stagesAt(trace, "normal", true)).toEqual([trace[2]])
    expect(stagesAt(trace, "full", true)).toEqual(trace)
    const floor = [{ stage: "The floor", found: "matched secrets-files" }]
    for (const d of ["short", "normal", "full"] as const) expect(stagesAt(floor, d, false)).toEqual(floor)
  })
})
