// @vitest-environment jsdom
// N35 (Everworld R-442): the main list shows Everworld HQ's programme session as its one row; every other session HQ
// manages (its workers, its other sessions, acquired businesses) is only in that session's panel.
import { describe, expect, it } from "vitest"
import { isHqPanelSession } from "../src/store"

describe("HQ-managed sessions in the main list (N35)", () => {
  it("keeps the programme session and everyone else's sessions, and moves the rest of HQ's to its panel", () => {
    expect(isHqPanelSession({})).toBe(false)
    expect(isHqPanelSession({ hq: "programme" })).toBe(false)
    for (const hq of ["worker", "hq", "acquired"]) expect(isHqPanelSession({ hq }), hq).toBe(true)
  })
})
