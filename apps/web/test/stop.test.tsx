// @vitest-environment jsdom
// A session doing work in the background says so, and Stop stops it there and then, with Force stop for one that
// does not stop when asked (owner, 30 Oct).
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const sent: Array<Record<string, unknown>> = []
/** What was sent that stops something (the window asks for other things as it draws). */
const stops = () => sent.filter((c) => ["interrupt", "stop_session", "force_stop", "kill"].includes(String(c.type)))
vi.mock("../src/lib/connection", () => ({
  takeToken: () => "token",
  Connection: class {
    start() {}
    send(cmd: Record<string, unknown>) {
      sent.push(cmd)
      return Promise.resolve({ ok: true, data: [] })
    }
  },
}))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })),
}))
vi.mock("react-virtuoso", () => ({
  Virtuoso: ({
    data,
    itemContent,
  }: {
    data: unknown[]
    itemContent: (i: number, d: unknown) => React.ReactNode
  }) => (
    <div>
      {data.map((d, i) => (
        <div key={i}>{itemContent(i, d)}</div>
      ))}
    </div>
  ),
}))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

const { startConnection, useStore } = await import("../src/store")
const { Workspace, FORCE_AFTER_MS } = await import("../src/surfaces/Workspace")
const { ARM_MS, MIN_GAP_MS } = await import("../src/lib/twoStep")
/** Past the gap a second press needs (REV-046 M4). Needs fake timers. */
const gap = () => act(() => vi.advanceTimersByTime(MIN_GAP_MS + 50))
const FOUR = ["Sweep the auth module", "Sweep billing", "Sweep docs", "Sweep tests"]
const { Rail } = await import("../src/components/Rail")
startConnection()

const ID = "019a0000-0000-7000-8000-00000000000a"
const session = (over: Record<string, unknown> = {}) => ({
  id: ID,
  cwd: "C:\\dev\\Proscenia",
  project: "Proscenia",
  mode: "default" as const,
  state: "idle" as const,
  pendingApprovals: 0,
  createdAt: "2026-10-30T09:00:00Z",
  ...over,
})

beforeEach(() => {
  sent.length = 0
  useStore.setState({
    conn: "open",
    sessions: { [ID]: session({ background: ["Sweep the auth module", "Sweep billing"] }) },
    transcripts: {},
    route: "workspace",
    selectedSession: ID,
    panes: [ID],
    setupDone: true,
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("work in the background", () => {
  it("says the session is working while background tasks run after the turn ended", () => {
    render(<Workspace />)
    const pane = screen.getByLabelText("Session Proscenia")
    expect(within(pane).getByText("Working in the background")).toBeTruthy()
    expect(within(pane).getByRole("status").textContent).toBe("2 tasks working in the background")
    expect(within(pane).getByText("Sweep the auth module, Sweep billing")).toBeTruthy()
    cleanup()
    render(<Rail onHide={() => undefined} />)
    const row = screen.getAllByRole("button", { name: /Proscenia/ })[0] as HTMLElement
    expect(row.textContent).toContain("Working")
  })

  // R-479 (owner FI-144): two presses; with only background work, the second stops it, and says how much.
  it("stops background work on a second press of Stop, and offers Force stop if it is still working", () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<Workspace />)
    expect(screen.queryByRole("button", { name: "Force stop" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    expect(stops()).toEqual([])
    gap()
    fireEvent.click(screen.getByRole("button", { name: "Press again to stop 2 background tasks" }))
    expect(sent.at(-1)).toEqual({ type: "stop_session", sessionId: ID })
    expect(screen.getByRole("button", { name: "Stopping" })).toBeTruthy()
    act(() => vi.advanceTimersByTime(FORCE_AFTER_MS + 1000))
    fireEvent.click(screen.getByRole("button", { name: "Force stop" }))
    expect(sent.at(-1)).toEqual({ type: "force_stop", sessionId: ID })
  })

  // R-479: an accidental press stops nothing; the first press only arms Stop, for a few seconds.
  it("stops nothing on one press, and the press wears off", () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<Workspace />)
    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    expect(screen.getByRole("button", { name: "Press again to stop 2 background tasks" })).toBeTruthy()
    act(() => vi.advanceTimersByTime(ARM_MS + 100))
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    expect(stops()).toEqual([])
  })

  // R-479: with a turn running, the second press stops the turn only; the background agents go on unless you stop them
  // too, with their own button that says how many.
  it("stops the turn only on a second press while it works, and the background tasks only when asked", () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    useStore.setState({ sessions: { [ID]: session({ state: "running", background: FOUR }) } })
    render(<Workspace />)
    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    expect(screen.getByRole("button", { name: "Also stop 4 background tasks" })).toBeTruthy()
    gap()
    fireEvent.click(screen.getByRole("button", { name: "Press again to stop" }))
    expect(stops()).toEqual([{ type: "interrupt", sessionId: ID }])
    cleanup()
    sent.length = 0
    render(<Workspace />)
    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    gap()
    fireEvent.click(screen.getByRole("button", { name: "Also stop 4 background tasks" }))
    expect(stops()).toEqual([{ type: "stop_session", sessionId: ID }])
  })

  // REV-046 H1: the second press lands where the first did. Stop stays first and in place when armed; "Also stop"
  // comes after it, never in its place.
  it("keeps Stop first and in place when armed, with Also stop after it", () => {
    useStore.setState({ sessions: { [ID]: session({ state: "running", background: FOUR }) } })
    render(<Workspace />)
    const stop = screen.getByRole("button", { name: "Stop" })
    const group = stop.parentElement as HTMLElement
    // REV-047 H1: the same elements before and after arming, so nothing on screen moves. Before, Also stop is there
    // but not seen, not pressable and not announced.
    const before = [...group.children]
    const also = group.querySelector(".stop-also") as HTMLButtonElement
    expect(also).toBeTruthy()
    expect(also.disabled).toBe(true)
    expect(also.style.visibility).toBe("hidden")
    fireEvent.click(stop)
    expect([...group.children]).toEqual(before)
    const buttons = within(group).getAllByRole("button")
    expect(buttons[0]).toBe(stop)
    expect(buttons[0]?.textContent).toBe("Press again to stop")
    expect(buttons[1]).toBe(also)
    expect(also.disabled).toBe(false)
    expect(also.style.visibility).toBe("")
  })

  // REV-047: a press on Also stop counts only after the same gap as Stop's, so a quick double tap never reaches it.
  it("ignores Also stop pressed straight after arming", () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    useStore.setState({ sessions: { [ID]: session({ state: "running", background: FOUR }) } })
    render(<Workspace />)
    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    act(() => vi.advanceTimersByTime(MIN_GAP_MS - 100))
    fireEvent.click(screen.getByRole("button", { name: "Also stop 4 background tasks" }))
    expect(stops()).toEqual([])
    act(() => vi.advanceTimersByTime(200))
    fireEvent.click(screen.getByRole("button", { name: "Also stop 4 background tasks" }))
    expect(stops()).toEqual([{ type: "stop_session", sessionId: ID }])
  })

  // REV-046 M4: a second press sooner than MIN_GAP_MS (a bounce, a double tap) does nothing, and a held key never counts.
  it("ignores a second press that comes too soon, and a held key", () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    useStore.setState({ sessions: { [ID]: session({ state: "running" }) } })
    render(<Workspace />)
    const stop = screen.getByRole("button", { name: "Stop" })
    fireEvent.click(stop)
    act(() => vi.advanceTimersByTime(MIN_GAP_MS - 100))
    fireEvent.click(stop)
    expect(stops()).toEqual([])
    expect(fireEvent.keyDown(stop, { key: "Enter", repeat: true })).toBe(false)
    act(() => vi.advanceTimersByTime(200))
    fireEvent.click(stop)
    expect(stops()).toEqual([{ type: "interrupt", sessionId: ID }])
  })

  // REV-046 M3: armed to stop the turn, then the turn ends: the next press arms the background tasks and says so; it never
  // stops them unannounced.
  it("re-arms rather than stops the background tasks when the turn ends while armed", () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    useStore.setState({ sessions: { [ID]: session({ state: "running", background: FOUR }) } })
    render(<Workspace />)
    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    act(() => useStore.setState({ sessions: { [ID]: session({ state: "idle", background: FOUR }) } }))
    gap()
    fireEvent.click(screen.getByRole("button", { name: "Press again to stop" }))
    expect(stops()).toEqual([])
    expect(screen.getByRole("button", { name: "Press again to stop 4 background tasks" })).toBeTruthy()
    gap()
    fireEvent.click(screen.getByRole("button", { name: "Press again to stop 4 background tasks" }))
    expect(stops()).toEqual([{ type: "stop_session", sessionId: ID }])
  })

  // REV-046 M2: once the turn you stopped has stopped, nothing says Stopping and Force stop is not offered, as the
  // background tasks were kept on purpose.
  it("clears Stopping, and offers no Force stop, once the stopped turn has ended", () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    useStore.setState({ sessions: { [ID]: session({ state: "running", background: FOUR }) } })
    render(<Workspace />)
    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    gap()
    fireEvent.click(screen.getByRole("button", { name: "Press again to stop" }))
    expect(screen.getByRole("button", { name: "Stopping" })).toBeTruthy()
    act(() => useStore.setState({ sessions: { [ID]: session({ state: "idle", background: FOUR }) } }))
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy()
    act(() => vi.advanceTimersByTime(FORCE_AFTER_MS + 1000))
    expect(screen.queryByRole("button", { name: "Force stop" })).toBeNull()
  })

  it("offers nothing to stop once the session has nothing to do", () => {
    useStore.setState({ sessions: { [ID]: session() } })
    render(<Workspace />)
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull()
  })

  it("says the session was force-stopped, keeping what is on screen", async () => {
    useStore.getState().addUserText(ID, "Sweep it all")
    useStore.getState().handleEvent({
      type: "session",
      info: session({ historyFrom: "sdk-1", restarted: { wasRunning: true, forced: true } }),
    })
    const items = useStore.getState().transcripts[ID]?.items ?? []
    expect(items.map((i) => i.kind)).toEqual(["user", "system"])
    expect(items[1]).toMatchObject({
      text: expect.stringContaining("You force-stopped this session"),
    })
    expect(sent.some((c) => c.type === "history_messages")).toBe(false)
  })

  it("says Claude Code crashed and was started again, rather than asking for a message", () => {
    const id = "crashed-1"
    useStore.getState().addUserText(id, "Build the next item")
    useStore.getState().handleEvent({
      type: "session",
      info: session({ id, historyFrom: "sdk-1", restarted: { wasRunning: true, crashed: true } }),
    })
    const items = useStore.getState().transcripts[id]?.items ?? []
    expect(items[1]).toMatchObject({
      text: "Claude Code stopped suddenly while working, so Codehouse started it again on the same conversation.",
    })
  })
})
