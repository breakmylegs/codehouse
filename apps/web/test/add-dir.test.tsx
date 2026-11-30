// @vitest-environment jsdom
// /add-dir and Work in another folder too: a folder for this coding session, checked and recorded by the Host.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { send, useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }), Toaster: () => null }))
vi.mock("../src/store", async (orig) => ({ ...(await orig<typeof import("../src/store")>()), send: vi.fn(async () => ({ ok: true, data: { info: {} } })) }))
vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })) }))
vi.mock("react-virtuoso", () => ({ Virtuoso: () => null }))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

beforeEach(() => {
  localStorage.clear()
  useStore.setState({
    conn: "open",
    sessions: { s1: { id: "s1", cwd: "/dev/Test", project: "Test", mode: "default", state: "idle", pendingApprovals: 0, createdAt: "2026-11-30T09:00:00Z" } },
    transcripts: {},
    activity: {},
    pending: {},
    resolved: {},
    decisions: {},
    panes: [],
    selectedSession: "s1",
    route: "workspace",
  })
})
afterEach(() => {
  cleanup()
  vi.mocked(send).mockClear()
})

describe("/add-dir", () => {
  it("asks the Host to add the folder, and needs a path", async () => {
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" })
    fireEvent.change(box, { target: { value: "/add-dir" } })
    fireEvent.keyDown(box, { key: "Enter" })
    fireEvent.change(box, { target: { value: "/add-dir /dev/shared-lib" } })
    fireEvent.keyDown(box, { key: "Enter" })
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: "add_dir", sessionId: "s1", dir: "/dev/shared-lib" }, 60_000))
    expect(vi.mocked(send).mock.calls.filter(([c]) => (c as { type: string }).type === "add_dir")).toHaveLength(1)
  })
})
