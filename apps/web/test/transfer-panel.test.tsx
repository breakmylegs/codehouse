// @vitest-environment jsdom
// ADR 0090 (owner, 15 Dec): Settings, System, Bring in from another computer. The other computers paired with the same
// CNW, one not connected not choosable; everything ticked but secrets; Bring in asks with what is ticked and shows the
// check; what waits (MCP servers, skills) is accepted or discarded here.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { api } from "../src/lib/api"
import { TransferPanel } from "../src/components/TransferPanel"

const KINDS = ["settings", "rules", "prompts", "projects", "memory", "skills", "mcp", "sessions"]
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (method: string, url: string) => {
    if (url === "/api/transfer")
      return {
        ok: true,
        status: 200,
        data: {
          peers: [
            { id: "old", label: "Old laptop", online: true, hasKey: true },
            { id: "mac", label: "Mac", online: false, hasKey: true },
          ],
          transfers: [],
          proposals: [{ id: "t1", from: "Old laptop", at: "2026-12-15T10:00:00Z", items: [{ kind: "mcp", what: "MCP servers", files: ["data/mcp-servers.json"] }] }],
          kinds: KINDS,
        },
      }
    if (url === "/api/transfer/request") return { ok: true, status: 200, data: { id: "t2", check: "ABCDEF" } }
    return { ok: true, status: 200, data: { ok: true } }
  }),
}))
afterEach(() => {
  cleanup()
  vi.mocked(api).mockClear()
})

describe("Bring in from another computer (ADR 0090)", () => {
  it("asks for everything ticked from the chosen computer, secrets only when ticked, and shows the check", async () => {
    render(<TransferPanel />)
    const old = await screen.findByRole("radio", { name: /Old laptop/ })
    expect((screen.getByRole("radio", { name: /Mac/ }) as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole("checkbox", { name: /Secrets too/ }) as HTMLInputElement).checked).toBe(false)
    fireEvent.click(old)
    fireEvent.click(screen.getByRole("checkbox", { name: "Skills" }))
    fireEvent.click(screen.getByRole("button", { name: "Bring in" }))
    await waitFor(() => expect(api).toHaveBeenCalledWith("POST", "/api/transfer/request", { from: "old", kinds: KINDS.filter((k) => k !== "skills"), secrets: false }))
    expect((await screen.findByLabelText("The transfer's check")).textContent).toBe("ABCDEF")
  })

  it("keeps the chosen computer in step with what is ticked", async () => {
    render(<TransferPanel />)
    fireEvent.click(await screen.findByRole("radio", { name: /Old laptop/ }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Skills" }))
    const keep = screen.getByRole("checkbox", { name: /Keep in step with Old laptop/ }) as HTMLInputElement
    expect(keep.checked).toBe(false)
    fireEvent.click(keep)
    await waitFor(() => expect(api).toHaveBeenCalledWith("PUT", "/api/transfer/in-step", { peer: "old", kinds: KINDS.filter((k) => k !== "skills"), on: true }))
  })

  it("lists what waits, and accepts it here", async () => {
    render(<TransferPanel />)
    const waiting = within(await screen.findByRole("region", { name: "Waiting for you" }))
    expect(waiting.getByText(/MCP servers/)).toBeTruthy()
    fireEvent.click(waiting.getByRole("button", { name: "Accept" }))
    await waitFor(() => expect(api).toHaveBeenCalledWith("POST", "/api/transfer/proposals/t1/accept", {}))
  })
})
