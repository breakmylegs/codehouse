// @vitest-environment jsdom
// /init and /security-review: Claude Code's own command when the session offers it, the same asked in words when not,
// and Codehouse's own findings on the changed lines given to the review.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { builtinPrompt } from "../src/lib/builtinCommands"
import { send, useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

const finding = { file: "src/db.ts", line: 12, severity: "Severe", title: "SQL built from strings" }
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return {
    ...actual,
    send: vi.fn(async (c: { type: string }) =>
      c.type === "change_findings" ? { ok: true, data: { findings: [finding] } } : { ok: true },
    ),
  }
})
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })),
}))
vi.mock("react-virtuoso", () => ({ Virtuoso: () => null }))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }), Toaster: () => null }))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

const session = {
  id: "s1",
  cwd: "/dev/Test",
  project: "Test",
  mode: "default" as const,
  state: "idle" as const,
  pendingApprovals: 0,
  createdAt: "2026-11-30T09:00:00Z",
}
const meta = (slashCommands: string[]) => ({ s1: { slashCommands, skills: [], connectors: [], plugins: [] } })

function setUp(commands: string[], kind?: "chat") {
  useStore.setState({
    conn: "open",
    sessions: { s1: { ...session, ...(kind ? { kind } : {}) } },
    meta: meta(commands),
    transcripts: {},
    activity: {},
    pending: {},
    resolved: {},
    decisions: {},
    panes: [],
    selectedSession: "s1",
    route: "workspace",
  })
}
const type = (text: string) => {
  const box = screen.getByRole("textbox", { name: "Prompt" })
  fireEvent.change(box, { target: { value: text } })
  fireEvent.keyDown(box, { key: "Enter" })
}
const prompts = () =>
  vi.mocked(send).mock.calls.map(([c]) => c as { type: string; text?: string }).filter((c) => c.type === "prompt").map((c) => c.text)

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.mocked(send).mockClear()
})

describe("/init and /security-review", () => {
  it("send Claude Code's own command when the session offers it", async () => {
    setUp(["init", "security-review"])
    render(<Workspace />)
    type("/init")
    await vi.waitFor(() => expect(prompts()).toEqual(["/init"]))
    type("/security-review")
    await vi.waitFor(() => expect(prompts()).toEqual(["/init", "/security-review"]))
    expect(vi.mocked(send)).toHaveBeenCalledWith({ type: "change_findings", sessionId: "s1" })
  })

  it("ask in words when it does not, with Codehouse's own findings in the review", async () => {
    setUp([])
    render(<Workspace />)
    type("/security-review the login code")
    await vi.waitFor(() => expect(prompts()).toHaveLength(1))
    expect(prompts()[0]).toMatch(/^Do a security review of the changes on the current branch[\s\S]*the login code[\s\S]*- Severe: SQL built from strings, src\/db\.ts line 12$/)
    type("/init")
    await vi.waitFor(() => expect(prompts()[1]).toMatch(/write a CLAUDE\.md at its root/))
  })

  it("are refused in a chat", async () => {
    setUp(["init"], "chat")
    render(<Workspace />)
    type("/init")
    await new Promise((r) => setTimeout(r, 50))
    expect(prompts()).toEqual([])
  })

  it("keep what you typed after an offered command", () => {
    expect(builtinPrompt("init", true, "focus on the API")).toBe("/init focus on the API")
    expect(builtinPrompt("security-review", true, "", [finding])).toBe("/security-review")
  })
})
