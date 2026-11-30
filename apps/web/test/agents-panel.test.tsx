// @vitest-environment jsdom
// /agents: the project's subagents and yours, the one Codehouse will not run named, and a new one made from a form.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AgentsPanel } from "../src/components/AgentsPanel"
import { send } from "../src/store"

const listed = [
  { name: "reviewer", description: "Reviews diffs", source: "project", file: ".claude/agents/reviewer.md", model: "sonnet" },
  { name: "yolo", description: "", source: "user", file: "yolo.md", problem: 'it asks for the permission mode "bypassPermissions", which Codehouse never allows' },
]
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
vi.mock("../src/store", async (orig) => ({
  ...(await orig<typeof import("../src/store")>()),
  send: vi.fn(async (c: { type: string; name?: string }) =>
    c.type === "agents_list"
      ? { ok: true, data: { agents: listed } }
      : { ok: true, data: { file: `.claude/agents/${c.name}.md`, agents: [...listed, { name: c.name, description: "Writes tests", source: "project", file: `.claude/agents/${c.name}.md` }] } },
  ),
}))
afterEach(cleanup)

describe("/agents", () => {
  it("lists them with where each is from, names the one not used, and makes a new one", async () => {
    render(<AgentsPanel sessionId="s1" onClose={() => undefined} />)
    const list = await screen.findByRole("list", { name: "Subagents" })
    expect(within(list).getByText(/this project, \.claude\/agents\/reviewer\.md, sonnet/)).toBeTruthy()
    expect(within(list).getByRole("note").textContent).toMatch(/^Not used: it asks for the permission mode "bypassPermissions"/)
    fireEvent.click(screen.getByRole("button", { name: "New agent for this project..." }))
    const form = screen.getByRole("form", { name: "New agent" })
    fireEvent.change(within(form).getByRole("textbox", { name: "Name" }), { target: { value: "test-writer" } })
    fireEvent.change(within(form).getByRole("textbox", { name: "When Claude should use it" }), { target: { value: "Writes tests" } })
    fireEvent.change(within(form).getByRole("textbox", { name: "Its instructions" }), { target: { value: "Write tests." } })
    fireEvent.change(within(form).getByRole("textbox", { name: /^Tools it may use/ }), { target: { value: "Read, Edit" } })
    fireEvent.click(within(form).getByRole("button", { name: "Make the agent" }))
    expect(await within(await screen.findByRole("list", { name: "Subagents" })).findByText("test-writer")).toBeTruthy()
    expect(send).toHaveBeenCalledWith({ type: "agent_create", sessionId: "s1", name: "test-writer", description: "Writes tests", prompt: "Write tests.", tools: ["Read", "Edit"] })
  })
})
