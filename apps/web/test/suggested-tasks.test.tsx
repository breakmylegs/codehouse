// @vitest-environment jsdom
// E-031: side tasks Claude suggested, as cards: Start makes a session of its own, Drop forgets it.
import { act, cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const sent: Array<Record<string, unknown>> = []
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return {
    ...actual,
    send: vi.fn(async (c: Record<string, unknown>) => (sent.push(c), c.type === "create_session" ? { ok: true, data: { sessionId: "new-1" } } : { ok: true })),
  }
})
const { useStore } = await import("../src/store")
const { useSuggestions, suggestionOf } = await import("../src/lib/suggestions")
const { SuggestedTasks } = await import("../src/components/SuggestedTasks")

beforeEach(() => {
  sent.length = 0
  useSuggestions.setState({ bySession: {} })
  useStore.setState({ sessions: { s1: { id: "s1", cwd: "C:/dev/shop", project: "shop", mode: "default", state: "running", pendingApprovals: 0, createdAt: "2026-12-03T09:00:00Z" } } } as never)
})
afterEach(cleanup)

describe("E-031: suggested tasks", () => {
  it("arrive from the session and show as cards; Start makes a new session in the same folder with the prompt", async () => {
    act(() => useStore.getState().handleEvent({ type: "session_event", sessionId: "s1", event: "task_suggested", data: { id: "a", title: "Add a test for empty carts", prompt: "Write a test for an empty cart.", why: "it is missing" } } as never))
    render(<SuggestedTasks sessionId="s1" />)
    expect(screen.getByRole("region", { name: "Suggested tasks" }).textContent).toContain("Add a test for empty carts: it is missing")
    expect(sent).toEqual([])
    await userEvent.click(screen.getByRole("button", { name: "Start: Add a test for empty carts" }))
    expect(sent).toEqual([
      { type: "create_session", cwd: "C:/dev/shop", mode: "default" },
      { type: "prompt", sessionId: "new-1", text: "Write a test for an empty cart." },
    ])
    expect(useSuggestions.getState().bySession.s1).toEqual([])
    expect(useStore.getState().selectedSession).toBe("new-1")
  })

  it("drops one without starting anything, and takes nothing malformed", async () => {
    useSuggestions.getState().add("s1", { id: "b", title: "Tidy", prompt: "Tidy up." })
    render(<SuggestedTasks sessionId="s1" />)
    await userEvent.click(screen.getByRole("button", { name: "Drop: Tidy" }))
    expect(sent).toEqual([])
    expect(screen.queryByRole("region", { name: "Suggested tasks" })).toBeNull()
    expect(suggestionOf({ id: "x", title: "" , prompt: "y" })).toBeUndefined()
  })
})
