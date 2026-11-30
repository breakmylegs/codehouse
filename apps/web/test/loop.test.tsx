// @vitest-environment jsdom
// /loop: your prompt repeated in this session by Codehouse; shown under the conversation with Stop repeating.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { everyWords, parseLoop } from "../src/lib/loop"
import { describeEvent, send, useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, send: vi.fn(async () => ({ ok: true })) }
})
vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })) }))
vi.mock("react-virtuoso", () => ({ Virtuoso: () => null }))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

const base = { id: "s1", cwd: "/dev/Test", project: "Test", mode: "default" as const, state: "idle" as const, pendingApprovals: 0, createdAt: "2026-11-30T09:00:00Z" }
const setSession = (extra: object = {}) =>
  useStore.setState({ conn: "open", sessions: { s1: { ...base, ...extra } }, transcripts: {}, activity: {}, pending: {}, resolved: {}, decisions: {}, panes: [], selectedSession: "s1", route: "workspace" })
beforeEach(() => {
  localStorage.clear()
  setSession()
})
afterEach(() => {
  cleanup()
  vi.mocked(send).mockClear()
})

describe("/loop", () => {
  it("reads an interval, a number of runs and the prompt, and off", () => {
    expect(parseLoop("10m check the build")).toEqual({ prompt: "check the build", everySeconds: 600 })
    expect(parseLoop("2h 5x run the tests")).toEqual({ prompt: "run the tests", everySeconds: 7200, max: 5 })
    expect(parseLoop("look at the logs")).toEqual({ prompt: "look at the logs", everySeconds: 600 })
    expect(parseLoop("off")).toEqual({ off: true })
    expect(parseLoop("30s too fast")).toMatchObject({ error: expect.stringMatching(/1 minute/) })
    expect(parseLoop("10m")).toMatchObject({ error: expect.stringMatching(/what to repeat/) })
    expect([everyWords(600), everyWords(7200), everyWords(90)]).toEqual(["every 10 min", "every 2 h", "every 90 s"])
  })

  it("sets the repeat from the prompt box, shows it with Stop repeating, and says each run in the conversation", async () => {
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" })
    fireEvent.change(box, { target: { value: "/loop 5m 3x check the build" } })
    fireEvent.keyDown(box, { key: "Enter" })
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: "set_repeat", sessionId: "s1", prompt: "check the build", everySeconds: 300, max: 3 }))
    cleanup()
    setSession({ repeat: { prompt: "check the build", everySeconds: 300, done: 1, max: 3, nextAt: "2026-11-30T09:05:00Z" } })
    render(<Workspace />)
    expect(screen.getByText("Repeating every 5 min:")).toBeTruthy()
    expect(screen.getByText(/^1 of 3, next at/)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Stop repeating" }))
    expect(send).toHaveBeenCalledWith({ type: "set_repeat", sessionId: "s1" })
    expect(describeEvent("repeat_run", { run: 2, of: 3, prompt: "check the build" })).toBe("Repeating your prompt, run 2 of 3: check the build")
  })
})
