// @vitest-environment jsdom
// /vim in the prompt box: off until you type it, then Esc moves and edits instead of typing, and Enter still sends.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { send, useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, send: vi.fn(async () => ({ ok: true })) }
})
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })),
}))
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
    vimOn: false,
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

const box = () => screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement
const key = (k: string) => fireEvent.keyDown(box(), { key: k })

describe("vim keys in the prompt box", () => {
  it("are off until /vim, then edit in normal mode, and Enter sends what is there", async () => {
    render(<Workspace />)
    expect(screen.queryByText("INSERT")).toBeNull()
    fireEvent.change(box(), { target: { value: "/vim" } })
    key("Enter")
    expect(useStore.getState().vimOn).toBe(true)
    expect(localStorage.getItem("gatehouse.vim")).toBe("1")
    expect(screen.getByText("INSERT")).toBeTruthy()
    fireEvent.change(box(), { target: { value: "fix the tests now" } })
    box().setSelectionRange(17, 17)
    key("Escape")
    expect(screen.getByText("NORMAL")).toBeTruthy()
    // b to "now", then dw deletes it; q does nothing in normal mode.
    for (const k of ["b", "d", "w", "q"]) key(k)
    expect(box().value).toBe("fix the tests ")
    key("Enter")
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "prompt", sessionId: "s1", text: "fix the tests" })))
    expect(screen.getByText("INSERT")).toBeTruthy()
  })
})
