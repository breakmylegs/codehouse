// @vitest-environment jsdom
// The sidebar (owner, 11 Dec): code sessions only. Ask about code is a button on each code session, its questions in
// that session's side panel. groupChats, below, is the grouping
// the sidebar used for chats; it stays tested while that code remains.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { groupChats, recencyOf } from "../src/lib/rail"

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
startConnection()

const base = { mode: "default" as const, state: "idle" as const, pendingApprovals: 0 }
const code = {
  ...base,
  id: "c1",
  cwd: "C:\\dev\\shop",
  project: "shop",
  createdAt: "2026-11-02T08:00:00Z",
}
const chat = (id: string, title: string, at: string, extra: Record<string, unknown> = {}) => ({
  ...base,
  id,
  kind: "chat" as const,
  mode: "plan" as const,
  cwd: `C:\\data\\chats\\${id}`,
  project: id,
  title,
  createdAt: at,
  ...extra,
})

beforeEach(() => {
  localStorage.clear()
  useStore.setState({
    route: "sessions",
    selectedSession: undefined,
    panes: [],
    sessions: {
      c1: code,
      h1: chat("h1", "Prague trip", "2026-11-01T10:00:00Z"),
      h2: chat("h2", "RFP talking points", "2026-11-02T10:00:00Z", { chatProject: "Centrica" }),
      h3: chat("h3", "Volumes", "2026-11-02T09:00:00Z", { chatProject: "Centrica" }),
    },
  })
})
afterEach(cleanup)

describe("the sidebar lists code sessions only (owner, 11 Dec)", () => {
  it("has no Ask about code side: no switch, no chats, and New session", () => {
    // A choice of the old Ask side kept from before is read as Code.
    localStorage.setItem("gatehouse.railMode", "chat")
    render(<Rail onHide={() => undefined} />)
    expect(screen.queryByRole("radiogroup", { name: "Chats or coding" })).toBeNull()
    expect(screen.getByText("shop")).toBeTruthy()
    expect(screen.queryByText("Prague trip")).toBeNull()
    expect(screen.queryByText("RFP talking points")).toBeNull()
    expect(screen.getByRole("button", { name: /New session/ })).toBeTruthy()
    expect(screen.queryByRole("button", { name: /New question/ })).toBeNull()
    // Opening a question does not turn the sidebar over to chats.
    act(() => useStore.setState({ route: "workspace", selectedSession: "h1" }))
    expect(screen.getByText("shop")).toBeTruthy()
    expect(screen.queryByText("Prague trip")).toBeNull()
  })

  it("asks about a code session from its menu: the session opens, with its Ask panel asked for", async () => {
    const opened: string[] = []
    const { onAskOpen } = await import("../src/lib/askAbout")
    render(<Rail onHide={() => undefined} />)
    fireEvent.click(screen.getByRole("button", { name: "Actions for shop" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ask about this session..." }))
    expect(useStore.getState()).toMatchObject({ route: "workspace", selectedSession: "c1" })
    // The pane, when it is on screen, hears that its Ask panel was asked for.
    const stop = onAskOpen("c1", () => opened.push("c1"))
    stop()
    expect(opened).toEqual(["c1"])
  })
})

// Owner, 27 Dec: "Codehouse session is running but its not in the left hand sessions menu". It was archived.
describe("an archived session in the sidebar", () => {
  it("shows while it works or waits on you, and leaves again when it is idle", async () => {
    const { groupByFolder } = await import("../src/lib/rail")
    const code = (id: string, state: string) =>
      ({ id, cwd: `C:/ClaudeDev/${id}`, project: id, mode: "default", state, pendingApprovals: 0, createdAt: "2026-12-27T08:00:00Z", archived: true }) as never
    const ids = (state: string) => groupByFolder([code("Codehouse", state)], { ended: false, working: true }).flatMap((g) => g.sessions.map((s) => s.id))
    expect(ids("running")).toEqual(["Codehouse"])
    expect(ids("waiting")).toEqual(["Codehouse"])
    // Coming back after an update, before it works (owner, 27 Dec).
    expect(ids("starting")).toEqual(["Codehouse"])
    expect(ids("idle")).toEqual([])
  })
})

describe("chats grouped for the Chat side", () => {
  it("puts pinned first, then each project by name, then chats in no project, newest first, without archived ones", () => {
    const list = [
      chat("a", "A", "2026-11-01T00:00:00Z", { chatProject: "Zeta" }),
      chat("b", "B", "2026-11-02T00:00:00Z"),
      chat("c", "C", "2026-11-03T00:00:00Z", { chatProject: "Alpha" }),
      chat("d", "D", "2026-11-04T00:00:00Z", { pinned: true, chatProject: "Alpha" }),
      chat("e", "E", "2026-11-05T00:00:00Z", { archived: true }),
      chat("f", "F", "2026-11-06T09:00:00Z"),
    ]
    const now = new Date(2026, 10, 6, 18)
    expect(
      groupChats(list, undefined, now).map((g) => [g.label, g.sessions.map((s) => s.id)]),
    ).toEqual([
      ["Pinned", ["d"]],
      ["Alpha", ["c"]],
      ["Zeta", ["a"]],
      ["Today", ["f"]],
      ["Previous 7 days", ["b"]],
    ])
  })

  it("puts chats in no project under when they were started, as in Claude's desktop app (CH-03)", () => {
    const now = new Date(2026, 10, 6, 18)
    const at = (d: number, h = 12) => new Date(2026, 10, d, h).toISOString()
    expect(recencyOf(at(6, 0), now)).toBe("Today")
    expect(recencyOf(at(5, 23), now)).toBe("Yesterday")
    expect(recencyOf(at(5, 0), now)).toBe("Yesterday")
    expect(recencyOf(at(4), now)).toBe("Previous 7 days")
    expect(recencyOf(at(-1), now)).toBe("Previous 7 days")
    expect(recencyOf(at(-10), now)).toBe("Previous 30 days")
    expect(recencyOf(new Date(2026, 8, 1).toISOString(), now)).toBe("Older")
    expect(recencyOf("not a date", now)).toBe("Older")
    expect(recencyOf(at(9), now)).toBe("Today")
  })
})
