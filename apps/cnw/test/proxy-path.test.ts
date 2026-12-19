// Review, 19 Dec (CNW 7): a page's call to its computer's API goes on only as a plain /api/ path.
import { describe, expect, it } from "vitest"
import { plainApiPath } from "../src/proxy-path.js"

describe("the path passed to a computer's API", () => {
  it("passes plain /api/ paths with their query", () => {
    expect(plainApiPath("/api/state")).toBe("/api/state")
    expect(plainApiPath("/api/files?path=C%3A%5Cdev%5Ca.txt")).toBe("/api/files?path=C%3A%5Cdev%5Ca.txt")
    expect(plainApiPath("/api/sessions/s%201")).toBe("/api/sessions/s%201")
  })

  it("refuses a path that could leave /api once decoded or cleaned", () => {
    for (const p of [
      "/api/../ws",
      "/api/%2e%2e/ws",
      "/api/%2E%2E%2Fws",
      "/api//x",
      "/api/a%2f..%2fb",
      "/api/a%5c..%5cb",
      "/api\\..\\ws",
      "/api/./state",
      "/%61pi/state",
      "/ws",
      "/api/%zz",
    ])
      expect(plainApiPath(p), p).toBeUndefined()
  })
})
