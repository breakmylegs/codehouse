// @vitest-environment jsdom
// The status line (/statusline): what you chose, under the session bar of every pane, from what Codehouse knows.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readStatusFields, statusParts } from "../src/lib/statusLine"
import { useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return {
    ...actual,
    send: vi.fn(async (c: { type: string }) =>
      c.type === "session_details" ? { ok: true, data: { repo: { name: "Test", top: "/dev/Test", branch: "feat/cart" } } } : { ok: true },
    ),
  }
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

const session = {
  id: "s1",
  cwd: "/dev/Test",
  project: "Test",
  mode: "default" as const,
  state: "idle" as const,
  pendingApprovals: 0,
  createdAt: "2026-11-30T09:00:00Z",
  contextPct: 41.6,
}

beforeEach(() => {
  localStorage.clear()
  useStore.setState({
    conn: "open",
    sessions: { s1: session },
    usage: { bySession: { s1: { costUsd: 1.234, inputTokens: 1, outputTokens: 1, turns: 3 } } },
    statusFields: [],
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
afterEach(cleanup)

describe("the status line", () => {
  it("shows nothing until you choose, then what you ticked, kept for the next time", async () => {
    render(<Workspace />)
    expect(screen.queryByLabelText("Status line")).toBeNull()
    const box = screen.getByRole("textbox", { name: "Prompt" })
    fireEvent.change(box, { target: { value: "/statusline" } })
    fireEvent.keyDown(box, { key: "Enter" })
    const panel = screen.getByRole("region", { name: "Status line" })
    for (const name of ["Git branch", "Context used", "Spent in this session"])
      fireEvent.click(within(panel).getByRole("checkbox", { name }))
    const line = await screen.findByText(/branch feat\/cart/)
    expect(line.textContent).toBe("branch feat/cart  |  context 42%  |  $1.23")
    expect(readStatusFields()).toEqual(["branch", "context", "cost"])
  })

  it("leaves out what it does not know, and fields from another version", () => {
    localStorage.setItem("gatehouse.statusline", JSON.stringify(["folder", "weather", "turns", 5]))
    expect(readStatusFields()).toEqual(["folder", "turns"])
    localStorage.setItem("gatehouse.statusline", "not json")
    expect(readStatusFields()).toEqual([])
    const now = Date.parse("2026-11-30T10:30:00Z")
    expect(statusParts(["folder", "branch", "turns", "age"], { cwd: "C:\\dev\\shop\\web", turns: 1, createdAt: "2026-11-30T09:00:00Z" }, now)).toEqual([
      "shop/web",
      "1 turn",
      "1 h 30 min",
    ])
  })
})
