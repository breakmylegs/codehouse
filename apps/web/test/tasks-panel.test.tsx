// @vitest-environment jsdom
// /tasks: every session's background work and what ended, Stop for one running, the end of a finished one's output.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { send, useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return {
    ...actual,
    send: vi.fn(async (c: { type: string }) => (c.type === "task_output" ? { ok: true, data: { output: "built in 3 s" } } : { ok: true })),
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

const base = { cwd: "/dev/Test", mode: "default" as const, state: "idle" as const, pendingApprovals: 0, createdAt: "2026-11-30T09:00:00Z" }

beforeEach(() => {
  localStorage.clear()
  useStore.setState({
    conn: "open",
    sessions: {
      s1: { ...base, id: "s1", project: "Shop" },
      s2: {
        ...base,
        id: "s2",
        project: "Docs",
        backgroundTasks: [{ id: "m1", description: "watch the build", startedAt: new Date().toISOString(), type: "monitor", progress: "3 errors so far" }],
        finishedTasks: [{ id: "b1", description: "npm run build", status: "failed", endedAt: "2026-11-30T09:05:00Z", type: "shell", summary: "exit 1", output: true }],
      },
    },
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

describe("/tasks", () => {
  it("lists another session's background work, stops it, and shows a finished task's output", async () => {
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" })
    fireEvent.change(box, { target: { value: "/tasks" } })
    fireEvent.keyDown(box, { key: "Enter" })
    const panel = screen.getByRole("region", { name: "Background tasks" })
    const list = within(panel).getByRole("list", { name: "Docs, background tasks" })
    expect(within(list).getByText("3 errors so far")).toBeTruthy()
    expect(within(list).getByText("Failed")).toBeTruthy()
    fireEvent.click(within(list).getByRole("button", { name: "Stop watch the build" }))
    expect(send).toHaveBeenCalledWith({ type: "stop_task", sessionId: "s2", taskId: "m1" })
    fireEvent.click(within(list).getByRole("button", { name: "Show output" }))
    expect(await within(list).findByText("built in 3 s")).toBeTruthy()
    expect(send).toHaveBeenCalledWith({ type: "task_output", sessionId: "s2", taskId: "b1" })
    expect(within(panel).queryByRole("list", { name: "Shop, background tasks" })).toBeNull()
  })
})
