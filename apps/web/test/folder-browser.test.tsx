// @vitest-environment jsdom
// Owner, 12 Dec: "On CNW if I want to start a new session i can't open the file browser link. It does nothing." Through
// CNW the new-session form browses the computer's folders on the page; at the computer it is still Windows' own window.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const calls: Array<{ method: string; url: string }> = []
vi.mock("../src/lib/api", async (orig) => ({
  ...(await orig<typeof import("../src/lib/api")>()),
  api: vi.fn(async (method: string, url: string) => {
    calls.push({ method, url })
    if (url === "/api/folders") return { ok: true, status: 200, data: { roots: [{ name: "dev", path: "C:\\dev" }] } }
    if (url === `/api/folders?path=${encodeURIComponent("C:\\dev")}`)
      return { ok: true, status: 200, data: { path: "C:\\dev", folders: [{ name: "shop", path: "C:\\dev\\shop" }], more: 0 } }
    if (url === `/api/folders?path=${encodeURIComponent("C:\\dev\\shop")}`)
      return { ok: true, status: 200, data: { path: "C:\\dev\\shop", parent: "C:\\dev", folders: [], more: 0 } }
    if (url === "/api/pick-folder") return { ok: true, status: 200, data: { path: "C:\\picked" } }
    return { ok: false, status: 404, error: "no route" }
  }),
}))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

beforeEach(() => {
  calls.length = 0
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  history.replaceState(null, "", "/")
})

async function form() {
  const { Sessions } = await import("../src/surfaces/Sessions")
  render(<Sessions />)
  return screen.getByRole("button", { name: "Choose a folder..." })
}

describe("choosing a folder for a new session (owner, 12 Dec)", () => {
  it("through CNW: browses the computer's folders on the page, and never opens a window on its screen", async () => {
    vi.stubEnv("VITE_CODEHOUSE_REMOTE", "cnw")
    history.replaceState(null, "", "/app/?computer=pc-7")
    fireEvent.click(await form())
    const browser = await screen.findByRole("region", { name: "Choose a folder" })
    fireEvent.click(await within(browser).findByRole("button", { name: /dev/ }))
    fireEvent.click(await within(browser).findByRole("button", { name: /shop/ }))
    await waitFor(() => expect(within(browser).getByLabelText("This folder").textContent).toBe("C:\\dev\\shop"))
    fireEvent.click(within(browser).getByRole("button", { name: "Use this folder" }))
    expect((screen.getByRole("textbox", { name: /^Folder/ }) as HTMLInputElement).value).toBe("C:\\dev\\shop")
    expect(screen.queryByRole("region", { name: "Choose a folder" })).toBeNull()
    expect(calls.some((c) => c.url === "/api/pick-folder")).toBe(false)
  })

  it("at the computer: Windows' own folder window, as before", async () => {
    fireEvent.click(await form())
    await waitFor(() => expect((screen.getByRole("textbox", { name: /^Folder/ }) as HTMLInputElement).value).toBe("C:\\picked"))
    expect(calls.some((c) => c.url.startsWith("/api/folders"))).toBe(false)
  })
})
