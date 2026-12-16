// @vitest-environment jsdom
// Owner, 11 Dec: "Instead of ask about the code being a completely separate section it should be an option along the
// top for every code session. The chat will pop out on the right hand pane." Ask on a code session's bar opens its
// questions in the side panel: a new one is asked there, its answer read there, and the conversation carried on there.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { send, useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"
import { askAbout } from "../src/lib/askAbout"

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }), Toaster: () => null }))
vi.mock("../src/store", async (orig) => ({
  ...(await orig<typeof import("../src/store")>()),
  send: vi.fn(async (m: { type: string }) => (m.type === "create_session" ? { ok: true, data: { sessionId: "q-new" } } : { ok: true, data: {} })),
}))
vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })) }))
vi.mock("react-virtuoso", () => ({ Virtuoso: () => null }))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

const base = { mode: "default" as const, state: "idle" as const, pendingApprovals: 0 }
const shop = { ...base, id: "s1", cwd: "/dev/shop", project: "shop", title: "Shop", createdAt: "2026-12-11T09:00:00Z" }
const about = { id: "s1", title: "Shop", cwd: "/dev/shop" }
const question = (id: string, title: string, at: string, extra: Record<string, unknown> = {}) => ({
  ...base,
  id,
  kind: "chat" as const,
  mode: "plan" as const,
  cwd: `/data/chats/${id}`,
  project: id,
  title,
  createdAt: at,
  about,
  ...extra,
})

beforeEach(() => {
  localStorage.clear()
  useStore.setState({
    conn: "open",
    sessions: {
      s1: shop,
      q1: question("q1", "Shop: how far has it got", "2026-12-11T10:00:00Z"),
      q2: question("q2", "Shop: what changed", "2026-12-11T11:00:00Z"),
      // About another session: not listed here.
      q3: question("q3", "Blog: why", "2026-12-11T12:00:00Z", { about: { id: "s9", title: "Blog", cwd: "/dev/blog" } }),
    },
    transcripts: {
      q1: {
        items: [
          { id: "u1", kind: "user", text: "How far has it got?" },
          { id: "t1", kind: "text", text: "It has **finished** the login page." },
        ],
        todos: [],
        seq: 2,
      },
    },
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

const bar = () => within(screen.getByRole("group", { name: "Side panels" }))

describe("Ask on a code session (owner, 11 Dec)", () => {
  it("opens this session's questions on the right, newest first, and only this session's", () => {
    render(<Workspace />)
    fireEvent.click(bar().getByRole("button", { name: "Ask" }))
    const panel = within(screen.getByRole("complementary", { name: "Ask" }))
    const listed = panel.getAllByRole("button", { name: /^Shop:/ }).map((b) => b.textContent)
    expect(listed).toEqual([expect.stringContaining("what changed"), expect.stringContaining("how far has it got")])
    expect(panel.queryByText(/Blog: why/)).toBeNull()
  })

  it("asks a new question about this session, in Plan mode, and shows it in the panel", async () => {
    render(<Workspace />)
    fireEvent.click(bar().getByRole("button", { name: "Ask" }))
    const panel = within(screen.getByRole("complementary", { name: "Ask" }))
    fireEvent.change(panel.getByRole("textbox", { name: "New question" }), { target: { value: "What is left to do?" } })
    fireEvent.click(panel.getByRole("button", { name: "Ask" }))
    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "create_session", kind: "chat", mode: "plan", about: "s1" }), expect.any(Number)),
    )
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: "prompt", sessionId: "q-new", text: "What is left to do?" }))
  })

  it("keeps working when the new question's session arrives from the Host, starting and then answering", async () => {
    render(<Workspace />)
    fireEvent.click(bar().getByRole("button", { name: "Ask" }))
    const panel = within(screen.getByRole("complementary", { name: "Ask" }))
    fireEvent.change(panel.getByRole("textbox", { name: "New question" }), { target: { value: "What is left to do?" } })
    fireEvent.click(panel.getByRole("button", { name: "Ask" }))
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: "prompt", sessionId: "q-new", text: "What is left to do?" }))
    // As the Host does: the question's session appears, starts, then runs.
    for (const state of ["starting", "running", "idle"] as const)
      act(() =>
        useStore.setState((s) => ({
          sessions: { ...s.sessions, "q-new": question("q-new", "Shop: what is left to do", "2026-12-16T16:00:00Z", { state }) },
        })),
      )
    // Claude's answer arrives, with the Markdown a real answer has.
    const answer = [
      "Here's roughly the order:",
      "",
      "1. **Login** is done ([see the PR](https://github.com/x/y/pull/1)).",
      "2. Tests: `npm test`",
      "",
      "| Step | State |",
      "| --- | --- |",
      "| Build | ~~open~~ done |",
      "",
      "```ts",
      "const x = 1",
      "```",
      "",
      "- [x] checkout",
      "- [ ] payments[^1]",
      "",
      "[^1]: Stripe.",
    ].join("\n")
    act(() =>
      useStore.setState((s) => ({
        transcripts: {
          ...s.transcripts,
          "q-new": { items: [{ id: "u", kind: "user", text: "What is left to do?" }, { id: "a", kind: "text", text: answer }], todos: [], seq: 2 },
        },
      })),
    )
    const now = within(screen.getByRole("complementary", { name: "Ask" }))
    expect(now.getByRole("list", { name: "The conversation" }).textContent).toMatch(/roughly the order/)
  })

  it("keeps working where the browser's scrollIntoView returns a Promise, as the window's does (2.0.835, owner 16 Dec)", () => {
    // Edge returns a Promise from scrollIntoView. An effect that returned it had React call it as its clean-up when the
    // next message arrived: "l is not a function", and the whole screen stopped.
    const before = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function () {
      return Promise.resolve() as never
    }
    const crashes: unknown[] = []
    const spy = vi.spyOn(console, "error").mockImplementation((...a) => void crashes.push(a))
    try {
      render(<Workspace />)
      fireEvent.click(bar().getByRole("button", { name: "Ask" }))
      fireEvent.click(within(screen.getByRole("complementary", { name: "Ask" })).getByRole("button", { name: /how far has it got/ }))
      // Claude answers again: the conversation grows and the scroll effect runs again.
      act(() =>
        useStore.setState((s) => ({
          transcripts: { ...s.transcripts, q1: { ...s.transcripts.q1!, items: [...s.transcripts.q1!.items, { id: "t2", kind: "text", text: "And the tests pass." }], seq: 3 } },
        })),
      )
      expect(within(screen.getByRole("complementary", { name: "Ask" })).getByText("And the tests pass.")).toBeTruthy()
      expect(crashes.filter((c) => /not a function|must not return/.test(String((c as unknown[]).join(" "))))).toEqual([])
    } finally {
      spy.mockRestore()
      Element.prototype.scrollIntoView = before
    }
  })

  it("shows a question's conversation, and carries it on from the panel", async () => {
    render(<Workspace />)
    fireEvent.click(bar().getByRole("button", { name: "Ask" }))
    let panel = within(screen.getByRole("complementary", { name: "Ask" }))
    fireEvent.click(panel.getByRole("button", { name: /how far has it got/ }))
    panel = within(screen.getByRole("complementary", { name: "Ask" }))
    const said = within(panel.getByRole("list", { name: "The conversation" }))
    expect(said.getByText("How far has it got?")).toBeTruthy()
    // Claude's words are formatted from their Markdown.
    expect(said.getByText("finished").tagName).toBe("STRONG")
    fireEvent.change(panel.getByRole("textbox", { name: "Reply" }), { target: { value: "And the tests?" } })
    fireEvent.click(panel.getByRole("button", { name: "Send" }))
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ type: "prompt", sessionId: "q1", text: "And the tests?" }))
    fireEvent.click(panel.getByRole("button", { name: "All questions" }))
    expect(within(screen.getByRole("complementary", { name: "Ask" })).getByRole("textbox", { name: "New question" })).toBeTruthy()
  })

  it("is on code sessions only, and Ask about this session... opens it", () => {
    render(<Workspace />)
    expect(screen.queryByRole("complementary", { name: "Ask" })).toBeNull()
    act(() => askAbout("s1"))
    expect(screen.getByRole("complementary", { name: "Ask" })).toBeTruthy()
    // A question itself has no Ask button: it is the chat.
    cleanup()
    act(() => useStore.setState({ selectedSession: "q1" }))
    render(<Workspace />)
    expect(bar().queryByRole("button", { name: "Ask" })).toBeNull()
  })
})
