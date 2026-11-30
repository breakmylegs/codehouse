// @vitest-environment jsdom
// Fast mode: a button by the effort picker and /fast, each sending set_fast; the folded line says Fast.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { send, useStore } from "../src/store"
import { fastTitle, settingsSummary, Workspace } from "../src/surfaces/Workspace"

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
  useStore.setState({
    conn: "open",
    sessions: { s1: session },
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

describe("fast mode", () => {
  it("is switched by its button and by /fast", async () => {
    render(<Workspace />)
    const button = document.querySelector<HTMLButtonElement>('[data-picker="fast"]')!
    expect(button.getAttribute("aria-pressed")).toBe("false")
    fireEvent.click(button)
    expect(send).toHaveBeenCalledWith({ type: "set_fast", sessionId: "s1", on: true })
    const box = screen.getByRole("textbox", { name: "Prompt" })
    fireEvent.change(box, { target: { value: "/fast off" } })
    fireEvent.keyDown(box, { key: "Enter" })
    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledWith({ type: "set_fast", sessionId: "s1", on: false }),
    )
  })

  it("says it is on in the folded line, and why it cannot serve when Claude Code says", () => {
    expect(settingsSummary({ ...session, fast: true }, false)).toContain("Fast")
    expect(settingsSummary(session, false)).not.toContain("Fast")
    expect(fastTitle({ ...session, fast: true, fastUnavailable: "extra_usage_disabled" })).toMatch(
      /cannot serve now \(extra usage disabled\)/,
    )
  })
})
