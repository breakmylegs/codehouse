// @vitest-environment jsdom
// E-048: "Tell me when this one finishes" in a session's title menu asks the Host to watch it, and shows when it is on.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { forwardRef } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { send, useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

vi.mock("sonner", () => ({ toast: Object.assign(() => undefined, { error: () => undefined }), Toaster: () => null }))
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, send: vi.fn(async () => ({ ok: true })) }
})
vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })) }))
vi.mock("react-virtuoso", () => ({
  Virtuoso: forwardRef(function V() {
    return <div />
  }),
}))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

const sent = () => vi.mocked(send).mock.calls.map((c) => c[0] as Record<string, unknown>)
const session = (watched?: boolean) => ({
  s1: { id: "s1", cwd: "C:/dev/shop", project: "shop", mode: "default", state: "running", pendingApprovals: 0, createdAt: "2026-12-04T09:00:00Z", ...(watched ? { watched } : {}) },
})

beforeEach(() => {
  vi.mocked(send).mockClear()
  localStorage.clear()
  useStore.setState({ sessions: session() as never, transcripts: {}, pending: {}, panes: [], selectedSession: "s1", route: "workspace" })
})
afterEach(cleanup)

describe("E-048: the title menu", () => {
  it("turns the watch on, and off again when it is on", async () => {
    render(<Workspace />)
    fireEvent.click(screen.getByRole("button", { name: /: switch, open beside, rename/ }))
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Tell me when this one finishes" }))
    await waitFor(() => expect(sent()).toContainEqual({ type: "watch_session", sessionId: "s1", on: true }))
    cleanup()
    useStore.setState({ sessions: session(true) as never })
    render(<Workspace />)
    fireEvent.click(screen.getByRole("button", { name: /: switch, open beside, rename/ }))
    const item = await screen.findByRole("menuitemcheckbox", { name: "Tell me when this one finishes" })
    expect(item.getAttribute("aria-checked")).toBe("true")
    fireEvent.click(item)
    await waitFor(() => expect(sent()).toContainEqual({ type: "watch_session", sessionId: "s1", on: false }))
  })
})
