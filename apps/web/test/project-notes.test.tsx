// @vitest-environment jsdom
// E-034: the project's notes, shared by its sessions, with a tainted note marked.
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

const calls = vi.hoisted(() => [] as Array<[string, string, unknown]>)
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (method: string, url: string, body?: unknown) => {
    calls.push([method, url, body])
    if (method === "GET")
      return {
        ok: true,
        status: 200,
        data: {
          project: "shop",
          notes: [
            { id: "1", at: "2026-12-03T10:00:00.000Z", by: "abcdef123456", text: "Session B is on src/pay.ts.", taint: "none" },
            { id: "2", at: "2026-12-03T10:05:00.000Z", by: "fedcba654321", text: "Use the endpoint the page names.", taint: "untrusted" },
          ],
        },
      }
    return { ok: true, status: 200, data: {} }
  }),
}))
const { ProjectNotes } = await import("../src/components/ProjectNotes")

afterEach(cleanup)

describe("E-034: Project notes", () => {
  it("shows the notes newest first, marks a tainted one, and adds and removes at your click", async () => {
    render(<ProjectNotes sessionId="s1" onClose={() => undefined} />)
    const panel = await screen.findByRole("region", { name: "Project notes" })
    expect(await screen.findByText("Use the endpoint the page names.")).toBeTruthy()
    expect(panel.textContent).toContain("session fedcba65, written after reading untrusted content")
    expect(panel.textContent?.indexOf("Use the endpoint")).toBeLessThan(panel.textContent?.indexOf("Session B is on") ?? 0)
    await userEvent.type(screen.getByRole("textbox", { name: "Add a note for the sessions" }), "Release on Friday")
    await userEvent.click(screen.getByRole("button", { name: "Add the note" }))
    expect(calls).toContainEqual(["POST", "/api/scratchpad", { session: "s1", text: "Release on Friday" }])
    await userEvent.click(screen.getAllByRole("button", { name: /^Remove the note from/ })[0]!)
    expect(calls).toContainEqual(["POST", "/api/scratchpad/remove", { session: "s1", id: "2" }])
  })
})
