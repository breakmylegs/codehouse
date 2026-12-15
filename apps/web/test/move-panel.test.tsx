// @vitest-environment jsdom
// ADR 0089 (owner, 15 Dec): Settings, System, Move to another computer. Send shows the one-time code; Collect shows what
// the move holds, each session with its brief and each secret by name, none ticked; Apply sends only the ticked ones.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { api } from "../src/lib/api"
import { MovePanel } from "../src/components/MovePanel"

vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (method: string, url: string) => {
    if (url === "/api/move") return { ok: true, status: 200, data: { pending: null, canRestart: true } }
    if (url === "/api/move/send") return { ok: true, status: 200, data: { code: "ABCD-EFGH-JKLM-NPQR-STUV", parts: 3, files: 40, sessions: 2, secrets: ["slack"], skipped: [] } }
    if (url === "/api/move/receive")
      return {
        ok: true,
        status: 200,
        data: {
          from: "OLD-LAPTOP",
          at: "2026-12-15T10:00:00Z",
          settings: ["data/config.json"],
          mcpServers: ["ha"],
          sessions: [{ id: "s1", title: "Shop checkout", cwd: "C:\\dev\\shop", state: "open", brief: "Payment next.", folderHere: false }],
          secrets: [{ name: "slack", kind: "sealed" }, { name: "GitHub command line sign-in", kind: "gh" }],
          skipped: [],
          bytes: 1048576,
        },
      }
    if (url === "/api/move/apply") return { ok: true, status: 200, data: { files: 40, secrets: ["slack"], failed: [], sessionsWithoutFolder: ["Shop checkout (C:\\dev\\shop)"] } }
    return { ok: true, status: 200, data: { ok: true } }
  }),
}))
afterEach(() => {
  cleanup()
  vi.mocked(api).mockClear()
})

describe("Move to another computer (ADR 0089)", () => {
  it("sends without secrets unless ticked, and shows the code once", async () => {
    render(<MovePanel />)
    fireEvent.click(screen.getByRole("button", { name: "Send" }))
    expect((await screen.findByLabelText("The move code")).textContent).toBe("ABCD-EFGH-JKLM-NPQR-STUV")
    expect(api).toHaveBeenCalledWith("POST", "/api/move/send", { secrets: false })
  })

  it("shows what the move holds, ticks no secret by itself, and applies only the ticked ones", async () => {
    render(<MovePanel />)
    fireEvent.change(screen.getByRole("textbox", { name: /code the other computer shows/ }), { target: { value: "abcd efgh jklm npqr stuv" } })
    fireEvent.click(screen.getByRole("button", { name: "Collect" }))
    expect(await screen.findByText("Shop checkout")).toBeTruthy()
    expect(screen.getByText("Payment next.")).toBeTruthy()
    expect(screen.getByText(/not on this computer/)).toBeTruthy()
    expect(screen.getByText(/MCP servers: ha/)).toBeTruthy()
    const secrets = within(screen.getByRole("group", { name: /Secrets/ }))
    for (const box of secrets.getAllByRole("checkbox")) expect((box as HTMLInputElement).checked).toBe(false)
    fireEvent.click(secrets.getByRole("checkbox", { name: "slack" }))
    fireEvent.click(screen.getByRole("button", { name: "Apply" }))
    await waitFor(() => expect(api).toHaveBeenCalledWith("POST", "/api/move/apply", { secrets: ["slack"] }))
    expect(await screen.findByText(/Clone these projects/)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Restart Codehouse now" }))
    await waitFor(() => expect(api).toHaveBeenCalledWith("POST", "/api/move/restart"))
  })
})
