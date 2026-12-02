import { describe, expect, it, vi } from "vitest"
import { countRequests, REQUEST_KIND, showBadge } from "../src/badge"

const phone = () => ({ setAppBadge: vi.fn(async () => undefined), clearAppBadge: vi.fn(async () => undefined) })

describe("E-014: the number waiting on the Home Screen icon", () => {
  it("shows the number waiting, and clears the icon when none waits", async () => {
    const p = phone()
    await showBadge(3, p)
    expect(p.setAppBadge).toHaveBeenCalledWith(3)
    await showBadge(0, p)
    expect(p.clearAppBadge).toHaveBeenCalledTimes(1)
    expect(p.setAppBadge).toHaveBeenCalledTimes(1)
  })

  it("never shows more than 99, nor a negative or broken number", async () => {
    const p = phone()
    await showBadge(250, p)
    expect(p.setAppBadge).toHaveBeenLastCalledWith(99)
    await showBadge(Number.NaN, p)
    await showBadge(-2, p)
    expect(p.clearAppBadge).toHaveBeenCalledTimes(2)
  })

  it("does nothing, and never throws, where the phone has no badge or refuses one", async () => {
    await expect(showBadge(2, {})).resolves.toBeUndefined()
    await expect(showBadge(2, undefined)).resolves.toBeUndefined()
    await expect(showBadge(2, { setAppBadge: async () => Promise.reject(new Error("no")) })).resolves.toBeUndefined()
  })

  it("counts only the notifications of decisions waiting", () => {
    expect(
      countRequests([{ data: { id: "a", kind: REQUEST_KIND } }, { data: { id: "b", kind: "stop" } }, { data: undefined }, { data: { kind: REQUEST_KIND } }]),
    ).toBe(2)
  })
})
