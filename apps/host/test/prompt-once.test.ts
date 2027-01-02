// FI-174 (owner, 2 Jan 2027): "it may get sent multiple times depending on how many times I pressed the send button".
// A message the page sends again with the same id is taken once; a different message, or one after ten minutes, is new.
import { describe, expect, it } from "vitest"
import { SeenIds } from "../src/server.js"

describe("a prompt sent again with its id (FI-174)", () => {
  it("is taken once, however often it comes, and a different id or a long gap is a new one", () => {
    let t = 0
    const seen = new SeenIds(10 * 60_000, 5000, () => t)
    expect(seen.first("s1:a")).toBe(true)
    expect(seen.first("s1:a")).toBe(false)
    expect(seen.first("s1:a")).toBe(false)
    expect(seen.first("s1:b")).toBe(true)
    expect(seen.first("s2:a")).toBe(true)
    t = 10 * 60_000 + 1
    expect(seen.first("s1:a")).toBe(true)
  })

  it("keeps at most its limit, oldest out first", () => {
    const seen = new SeenIds(60_000, 3, () => 0)
    for (const id of ["a", "b", "c", "d"]) expect(seen.first(id)).toBe(true)
    expect(seen.first("a")).toBe(true)
    expect(seen.first("d")).toBe(false)
  })
})
