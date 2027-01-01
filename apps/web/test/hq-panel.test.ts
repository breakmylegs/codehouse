// @vitest-environment jsdom
// N35 (Everworld R-442): the main list shows Everworld HQ's programme session as its one row; HQ's worker runs and an
// acquired business's sessions are only in that session's panel.
// R-497 (owner FI-157, 1 Jan): the founder's own sessions (the programme session and every attended session in
// Everworld's folder) are never moved out of the main list nor locked for typing, until he decides otherwise.
import { describe, expect, it } from "vitest"
import { hqManagedAway } from "@gatehouse/shared/ws-protocol"
import { isHqPanelSession } from "../src/store"

describe("HQ-managed sessions in the main list (N35, R-497)", () => {
  it("keeps the founder's own sessions and everyone else's, and moves only worker runs and acquired businesses to the panel", () => {
    expect(isHqPanelSession({})).toBe(false)
    expect(isHqPanelSession({ hq: "programme" })).toBe(false)
    expect(isHqPanelSession({ hq: "hq" })).toBe(false)
    for (const hq of ["worker", "acquired"]) expect(isHqPanelSession({ hq }), hq).toBe(true)
  })

  it("locks typing by the same rule the Host uses", () => {
    expect(hqManagedAway(undefined)).toBe(false)
    expect(hqManagedAway("programme")).toBe(false)
    expect(hqManagedAway("hq")).toBe(false)
    expect(hqManagedAway("worker")).toBe(true)
    expect(hqManagedAway("acquired")).toBe(true)
  })
})
