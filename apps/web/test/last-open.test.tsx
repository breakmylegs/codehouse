// @vitest-environment jsdom
// O54 (owner, 25 Nov): Work in the sidebar lands on the code session you last had open, in its panes, kept across
// restarts; the session list only when that session has gone or there is none. Since 11 Dec Ask about code is a button
// on each code session, not a side of the sidebar, so only the Code side is left. Shared code: the Mac and Windows agree.
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../src/lib/connection", () => ({
  takeToken: () => "token",
  Connection: class {
    start() {}
    send() {
      return Promise.resolve({ ok: true })
    }
  },
}))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })),
}))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

const { startConnection, useStore } = await import("../src/store")
const { Rail } = await import("../src/components/Rail")
const { lastOpenOf } = await import("../src/lib/lastOpen")
const { switchSide } = await import("../src/lib/switchSide")
startConnection()

const base = { mode: "default" as const, state: "idle" as const, pendingApprovals: 0, createdAt: "2026-11-02T08:00:00Z" }
const code = (id: string) => ({ ...base, id, cwd: `C:\\dev\\${id}`, project: id })
const chat = (id: string) => ({ ...base, id, kind: "chat" as const, mode: "plan" as const, cwd: `C:\\data\\chats\\${id}`, project: id, title: `Question ${id}` })
const all = { c1: code("c1"), c2: code("c2"), h1: chat("h1"), h2: chat("h2") }

const view = () => {
  const s = useStore.getState()
  return { route: s.route, selected: s.selectedSession, panes: s.panes }
}

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ route: "sessions", selectedSession: undefined, panes: [], focusPane: 0, sessions: { ...all } })
})
afterEach(cleanup)

describe("Work reopens what you last had open (O54)", () => {
  it("lands on the code session you left, in the split panes it was in, and never on a question", () => {
    render(<Rail onHide={() => undefined} />)
    act(() => useStore.setState({ route: "workspace", selectedSession: "c2", panes: ["c1", "c2"], focusPane: 1 }))
    // A question opened in full afterwards is not where Work lands.
    act(() => useStore.setState({ route: "workspace", selectedSession: "h1", panes: [] }))
    act(() => useStore.setState({ route: "sessions" }))
    switchSide("code")
    expect(view()).toEqual({ route: "workspace", selected: "c2", panes: ["c1", "c2"] })
    expect(useStore.getState().focusPane).toBe(1)
  })

  it("keeps it across a restart, and opens the session list when it was deleted", () => {
    localStorage.setItem("gatehouse.lastOpen", JSON.stringify({ code: { selected: "c2", panes: [] }, extra: 1 }))
    switchSide("code")
    expect(view()).toMatchObject({ route: "workspace", selected: "c2" })
    const { c2: _gone, ...rest } = all
    act(() => useStore.setState({ route: "sessions", sessions: rest }))
    switchSide("code")
    expect(view().route).toBe("sessions")
  })

  it("leaves out a deleted pane, and never reopens a session on the other side's record", () => {
    localStorage.setItem("gatehouse.lastOpen", JSON.stringify({ chat: { selected: "h1", panes: ["h1", "gone", "c1"] }, code: { selected: "h1", panes: [] } }))
    expect(lastOpenOf("chat", all)).toEqual({ selected: "h1", panes: [] })
    expect(lastOpenOf("code", all)).toBeUndefined()
    localStorage.setItem("gatehouse.lastOpen", "not json")
    expect(lastOpenOf("chat", all)).toBeUndefined()
  })
})
