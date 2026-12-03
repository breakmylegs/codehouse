// @vitest-environment jsdom
// E-041: the main window sends the jump list (recent folders, launch profiles) after start, and acts on a menu item.
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("sonner", () => ({ toast: Object.assign(() => undefined, { error: () => undefined }) }))
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return {
    ...actual,
    send: vi.fn(async (c: { type: string }) =>
      c.type === "list_history" ? { ok: true, data: [{ cwd: "C:\\dev\\shop", lastModified: 2, meta: {} }] } : { ok: true },
    ),
  }
})
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string) => (url === "/api/launch-profiles" ? { ok: true, data: { profiles: [{ id: "nightly", name: "Nightly" }] } } : { ok: false })),
}))
const { startShell } = await import("../src/lib/quickKey")
const { useStore } = await import("../src/store")

afterEach(() => {
  vi.useRealTimers()
  delete (globalThis as { chrome?: unknown }).chrome
})

describe("E-041: the page and the window's menu", () => {
  it("sends the folders and profiles after start, and opens Approvals for Open the next decision", async () => {
    vi.useFakeTimers()
    const posted: string[] = []
    let deliver: ((e: { data: unknown }) => void) | undefined
    ;(globalThis as { chrome?: unknown }).chrome = {
      webview: {
        postMessage: (m: string) => posted.push(m),
        addEventListener: (_t: string, f: (e: { data: unknown }) => void) => (deliver = f),
        removeEventListener: () => (deliver = undefined),
      },
    }
    const stop = startShell()
    expect(posted.some((m) => m.startsWith("jumplist:"))).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(posted).toContain("jumplist:folder\tC:\\dev\\shop\tshop\nprofile\tnightly\tNightly")
    useStore.setState({ route: "workspace" })
    deliver?.({ data: "menu:next" })
    expect(useStore.getState().route).toBe("approvals")
    stop()
  })
})
