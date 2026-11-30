// @vitest-environment jsdom
// Dev servers from .claude/launch.json in the browser panel: each with the command it runs; Start sends it to the
// session's terminal as yours, then opens its page.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BrowserBar } from "../src/components/BrowserBar"
import { send } from "../src/store"

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
vi.mock("../src/store", async (orig) => ({ ...(await orig<typeof import("../src/store")>()), send: vi.fn(async () => ({ ok: true })) }))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string) =>
    url.startsWith("/api/session/launch")
      ? { ok: true, status: 200, data: { configs: [{ name: "web", command: "npm run dev", port: 5173 }, { name: "docs", command: "npx serve docs" }] } }
      : { ok: true, status: 200, data: { ports: [] } },
  ),
}))
afterEach(cleanup)

describe("dev servers from .claude/launch.json", () => {
  it("shows each with its command, and Start runs it in the terminal and opens its page", async () => {
    const onOpen = vi.fn()
    render(<BrowserBar sessionId="s1" url="http://localhost:3000/" onOpen={onOpen} />)
    const web = await screen.findByRole("button", { name: /^Start web/ })
    expect(web.textContent).toContain("npm run dev")
    fireEvent.click(web)
    await vi.waitFor(() => expect(onOpen).toHaveBeenCalledWith("http://localhost:5173/"))
    expect(send).toHaveBeenCalledWith({ type: "term_run", sessionId: "s1", command: "npm run dev" })
    onOpen.mockClear()
    fireEvent.click(screen.getByRole("button", { name: /^Start docs/ }))
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: "term_run", sessionId: "s1", command: "npx serve docs" }))
    expect(onOpen).not.toHaveBeenCalled()
  })
})
