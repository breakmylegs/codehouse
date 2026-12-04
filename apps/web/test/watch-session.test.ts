// @vitest-environment jsdom
// E-048: the desktop tells you when the session you asked about finishes, whatever the notification settings.
import { beforeEach, describe, expect, it, vi } from "vitest"

const toasts: string[] = []
vi.mock("sonner", () => ({ toast: Object.assign((t: string) => void toasts.push(t), { error: vi.fn(), warning: vi.fn(), success: vi.fn() }) }))
const { useStore } = await import("../src/store")

beforeEach(() => {
  toasts.length = 0
  useStore.setState({ notify: false, sessions: { s1: { id: "s1", title: "Basket work", project: "shop", state: "idle" } } as never })
})

describe("E-048: a watched session finishing", () => {
  it("is told with a toast even with notifications off, and an error says so", () => {
    useStore.getState().handleEvent({ type: "session_event", sessionId: "s1", event: "watch_done", data: { failed: false } } as never)
    expect(toasts).toContain("Basket work: Claude has finished")
    useStore.getState().handleEvent({ type: "session_event", sessionId: "s1", event: "watch_done", data: { failed: true } } as never)
    expect(toasts).toContain("Basket work: the turn ended with an error")
  })
})
