// @vitest-environment jsdom
// # and a note in the prompt box goes to CLAUDE.md, not to Claude; /memory shows CLAUDE.md and Claude's own memory.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { MemoryPanel } from "../src/components/MemoryPanel"
import { send, useStore } from "../src/store"
import { isNote, Workspace } from "../src/surfaces/Workspace"

vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return {
    ...actual,
    send: vi.fn(async (c: { type: string }) =>
      c.type === "memory_read" ? { ok: true, data: { claudeMd: "## Notes from you\n\n- Use pnpm", auto: [{ name: "MEMORY.md", text: "- user prefers short answers" }] } } : { ok: true, data: { file: "CLAUDE.md" } },
    ),
  }
})
vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })) }))
vi.mock("react-virtuoso", () => ({ Virtuoso: () => null }))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

beforeEach(() => {
  localStorage.clear()
  useStore.setState({
    conn: "open",
    sessions: { s1: { id: "s1", cwd: "/dev/Test", project: "Test", mode: "default", state: "idle", pendingApprovals: 0, createdAt: "2026-11-30T09:00:00Z" } },
    transcripts: {},
    activity: {},
    pending: {},
    resolved: {},
    decisions: {},
    panes: [],
    selectedSession: "s1",
    route: "workspace",
  })
})
afterEach(() => {
  cleanup()
  vi.mocked(send).mockClear()
})

const type = (text: string) => {
  const box = screen.getByRole("textbox", { name: "Prompt" })
  fireEvent.change(box, { target: { value: text } })
  fireEvent.keyDown(box, { key: "Enter" })
}

describe("# in the prompt box", () => {
  it("is a note on one line starting with a single #, and a heading or many lines is a message", () => {
    expect([isNote("# use pnpm"), isNote("## Plan"), isNote("#nospace"), isNote("# a\nb"), isNote("say # this")]).toEqual([true, false, false, false, false])
  })

  it("adds the note to CLAUDE.md instead of sending it to Claude", async () => {
    render(<Workspace />)
    type("# always use pnpm")
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: "memory_note_add", sessionId: "s1", note: "# always use pnpm" }))
    expect(vi.mocked(send).mock.calls.some(([c]) => (c as { type: string }).type === "prompt")).toBe(false)
    await vi.waitFor(() => expect((screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement).value).toBe(""))
  })

  it("/memory shows CLAUDE.md and what Claude remembers", async () => {
    render(<MemoryPanel sessionId="s1" onClose={() => undefined} />)
    const panel = await screen.findByRole("region", { name: "Memory" })
    expect((await within(panel).findByLabelText("CLAUDE.md")).textContent).toContain("Use pnpm")
    expect(within(panel).getByText("MEMORY.md")).toBeTruthy()
  })
})
