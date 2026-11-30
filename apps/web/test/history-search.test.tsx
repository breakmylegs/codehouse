// @vitest-environment jsdom
// Ctrl+R in the prompt box: search the prompts you sent and said; Enter puts one in the box, Esc leaves it as it was.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { forgetSent, rememberSent } from "../src/lib/promptRecall"
import { useStore } from "../src/store"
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

const session = {
  id: "s1",
  cwd: "/dev/Test",
  project: "Test",
  mode: "default" as const,
  state: "idle" as const,
  pendingApprovals: 0,
  createdAt: "2026-11-30T09:00:00Z",
}

beforeEach(() => {
  localStorage.clear()
  useStore.setState({
    conn: "open",
    sessions: { s1: session },
    transcripts: {
      s9: { items: [{ id: "u1", kind: "user", text: "Explain the billing module" }], todos: [], seq: 0 },
    } as never,
    activity: {},
    pending: {},
    resolved: {},
    decisions: {},
    panes: [],
    selectedSession: "s1",
    route: "workspace",
  })
  rememberSent("s2", "Fix the login test")
})
afterEach(() => {
  cleanup()
  forgetSent()
})

describe("Ctrl+R in the prompt box", () => {
  it("finds a prompt from another session or an open conversation and puts it in the box", () => {
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" })
    fireEvent.change(box, { target: { value: "half written" } })
    fireEvent.keyDown(box, { key: "r", ctrlKey: true })
    const search = screen.getByRole("combobox", { name: "Search your prompts" })
    fireEvent.change(search, { target: { value: "billing" } })
    expect(within(screen.getByRole("listbox", { name: "Your prompts" })).getAllByRole("option").map((o) => o.textContent)).toEqual(["Explain the billing module"])
    fireEvent.keyDown(search, { key: "Escape" })
    expect(screen.getByRole("textbox", { name: "Prompt" })).toHaveProperty("value", "half written")
    fireEvent.keyDown(box, { key: "r", ctrlKey: true })
    fireEvent.change(screen.getByRole("combobox", { name: "Search your prompts" }), { target: { value: "login" } })
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Search your prompts" }), { key: "Enter" })
    expect(screen.queryByRole("combobox", { name: "Search your prompts" })).toBeNull()
    expect(screen.getByRole("textbox", { name: "Prompt" })).toHaveProperty("value", "Fix the login test")
  })
})
