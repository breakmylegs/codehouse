// @vitest-environment jsdom
// E-045: the practice card sits on Approvals only when drills are on and nothing real waits.
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { setDrillsOn } from "../src/lib/approvalDrills"

vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })) }))
const { Approvals } = await import("../src/surfaces/Approvals")
const { useStore } = await import("../src/store")

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ pending: {} })
})
afterEach(cleanup)

describe("E-045: a practice card on Approvals", () => {
  it("shows when drills are on and the queue is empty, and not when they are off", () => {
    render(<Approvals />)
    expect(screen.queryByRole("region", { name: "Practice card, not a real request" })).toBeNull()
    cleanup()
    setDrillsOn(true)
    render(<Approvals />)
    expect(screen.getByRole("region", { name: "Practice card, not a real request" })).toBeTruthy()
  })
})
