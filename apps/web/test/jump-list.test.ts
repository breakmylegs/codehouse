// @vitest-environment jsdom
// E-041: what the page sends for the jump list and Dock menu, and what their items do: open, start or interrupt after
// you confirm, never allow.
import { beforeEach, describe, expect, it, vi } from "vitest"

const sent: Array<Record<string, unknown>> = []
const toasts: Array<{ text: string; action?: { label: string; onClick: () => void } }> = []
vi.mock("sonner", () => ({
  toast: Object.assign((text: string, o?: { action?: { label: string; onClick: () => void } }) => toasts.push({ text, ...(o?.action ? { action: o.action } : {}) }), { error: vi.fn() }),
}))
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, send: vi.fn(async (cmd: Record<string, unknown>) => (sent.push(cmd), { ok: true })) }
})
const { useStore } = await import("../src/store")
const { jumpListMessage, readMenuAction, runMenuAction, takeWantedProfile } = await import("../src/lib/jumpList")

beforeEach(() => {
  sent.length = 0
  toasts.length = 0
})

describe("E-041: the jump list and Dock menu", () => {
  it("sends folders and profiles as tab-separated lines, leaving out what the window would refuse", () => {
    expect(
      jumpListMessage(
        [
          { cwd: "C:\\dev\\shop", name: "shop" },
          { cwd: 'C:\\dev\\a" --check', name: "x" },
        ],
        [
          { id: "nightly-1", name: "Nightly\tchecks" },
          { id: "bad id", name: "x" },
        ],
      ),
    ).toBe("jumplist:folder\tC:\\dev\\shop\tshop\nprofile\tnightly-1\tNightly checks")
  })

  it("knows only open, next, pause and a profile", () => {
    expect(readMenuAction("menu:next")).toEqual({ kind: "next" })
    expect(readMenuAction("menu:profile:nightly-1")).toEqual({ kind: "profile", id: "nightly-1" })
    for (const m of ["menu:allow", "menu:profile:a b", "open-link:x"]) expect(readMenuAction(m)).toBeUndefined()
  })

  it("interrupts the working sessions only after you confirm, and asks for a profile on Sessions", () => {
    useStore.setState({
      sessions: {
        a: { id: "a", state: "running" },
        b: { id: "b", state: "idle" },
      } as never,
    })
    runMenuAction({ kind: "pause" })
    expect(sent).toEqual([])
    expect(toasts[0]!.text).toBe("Interrupt the session working now?")
    toasts[0]!.action!.onClick()
    expect(sent).toEqual([{ type: "interrupt", sessionId: "a" }])
    runMenuAction({ kind: "profile", id: "nightly-1" })
    expect(useStore.getState().route).toBe("sessions")
    expect(takeWantedProfile()).toBe("nightly-1")
    runMenuAction({ kind: "next" })
    expect(useStore.getState().route).toBe("approvals")
  })
})
