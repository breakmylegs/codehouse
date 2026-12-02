// @vitest-environment jsdom
// E-022: Follow the agent: each file Claude reads or edits opens in the viewer as it happens, inside the folder only.
import { act, cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { followTarget } from "../src/lib/follow"
import { useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }), Toaster: () => null }))
vi.mock("../src/store", async (orig) => ({ ...(await orig<typeof import("../src/store")>()), send: vi.fn(async () => ({ ok: true, data: {} })) }))
vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })) }))
vi.mock("react-virtuoso", () => ({ Virtuoso: () => null }))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

const tool = (id: string, name: string, input: Record<string, unknown>) => ({ id, kind: "tool" as const, toolUseId: id, name, input })
const transcript = (items: unknown[]) => ({ s1: { items, todos: [], seq: items.length } })

beforeEach(() => {
  localStorage.clear()
  useStore.setState({
    conn: "open",
    sessions: { s1: { id: "s1", cwd: "C:/dev/Test", project: "Test", mode: "default", state: "running", pendingApprovals: 0, createdAt: "2026-12-02T09:00:00Z" } },
    transcripts: transcript([tool("t0", "Read", { file_path: "C:/dev/Test/old.ts" })]) as never,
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

describe("E-022: Follow the agent", () => {
  it("opens the next file Claude reads or edits, not one read before it was switched on", async () => {
    render(<Workspace />)
    expect(screen.queryByRole("region", { name: "Viewer" })).toBeNull()
    await userEvent.click(screen.getByRole("button", { name: /switch, open beside/ }))
    await userEvent.click(screen.getByRole("menuitemcheckbox", { name: "Follow the agent" }))
    expect(screen.queryByRole("region", { name: "Viewer" })).toBeNull()
    act(() =>
      useStore.setState({
        transcripts: transcript([tool("t0", "Read", { file_path: "C:/dev/Test/old.ts" }), tool("t1", "Edit", { file_path: "C:\\dev\\Test\\src\\price.ts", old_string: "a", new_string: "b" })]) as never,
      }),
    )
    const viewer = await screen.findByRole("region", { name: "Viewer" })
    expect(viewer.textContent).toContain("src/price.ts")
  })

  it("follows only files inside the session's folder, a read at its line", () => {
    expect(followTarget(tool("a", "Read", { file_path: "C:/dev/Test/src/a.ts", offset: 120 }), "C:/dev/Test")).toEqual({ rel: "src/a.ts", line: 120 })
    expect(followTarget(tool("b", "Write", { file_path: "C:/dev/Test/b.ts", content: "x" }), "C:/dev/Test")).toEqual({ rel: "b.ts" })
    expect(followTarget(tool("c", "Read", { file_path: "C:/Users/me/.ssh/id_rsa" }), "C:/dev/Test")).toBeUndefined()
    expect(followTarget(tool("d", "Bash", { command: "cat a.ts" }), "C:/dev/Test")).toBeUndefined()
    // A tool that is not one of Claude's file tools is not followed, whatever it names.
    expect(followTarget(tool("e", "mcp__files__upload", { file_path: "C:/dev/Test/a.ts" }), "C:/dev/Test")).toBeUndefined()
  })
})
