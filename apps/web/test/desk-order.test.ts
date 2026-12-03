// @vitest-environment jsdom
import { describe, expect, it } from "vitest"
import { pendingList } from "../src/store"

const view = (id: string, createdAt: string, phone: "none" | "delivered" | "desk" = "delivered") =>
  ({ request: { id, createdAt }, phone }) as never

describe("E-036: a request moved to your desk", () => {
  it("comes first on the desktop; the rest stay oldest first", () => {
    const list = pendingList({
      pending: { a: view("a", "2026-12-03T10:00:00Z"), b: view("b", "2026-12-03T10:05:00Z", "desk"), c: view("c", "2026-12-03T09:00:00Z") },
    })
    expect(list.map((p) => p.request.id)).toEqual(["b", "c", "a"])
  })
})
