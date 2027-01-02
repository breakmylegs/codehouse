// @vitest-environment jsdom
// The request waiting in a session's workspace (Stitch, R5): what it runs and why, and the same keys as the card.
// R-506: a plain Allow or Deny, with no rule and no risk.
import type { PendingView } from "@gatehouse/shared/ws-protocol"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { QuickDecision } from "../src/components/QuickDecision"
import { useStore } from "../src/store"

const sent: unknown[] = []
let reply: (cmd: Record<string, unknown>) => unknown = () => ({ ok: true })
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return {
    ...actual,
    send: vi.fn(async (cmd: Record<string, unknown>) => (sent.push(cmd), reply(cmd))),
  }
})

const view = (risk: number): PendingView => ({
  request: {
    id: "q1",
    nonce: "n",
    kind: "permission",
    sessionId: "s1",
    toolUseId: "tu1",
    toolName: "Bash",
    input: { command: "git push --force" },
    cwd: "C:\\dev\\atlas",
    project: "atlas",
    verdict: {
      outcome: "escalate",
      ruleId: "force-push",
      reason: "A force push can overwrite shared history.",
      risk,
      decidedBy: "rules",
      policyHash: "h",
    },
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    payloadHash: "p",
  },
  rawInput: { command: "git push --force" },
  defaultToNo: risk >= 70,
  phone: "none",
  hardDeadline: new Date(Date.now() + 1_800_000).toISOString(),
})

beforeEach(() => {
  useStore.setState({ conn: "open" })
  sent.length = 0
  reply = () => ({ ok: true })
})
afterEach(cleanup)

describe("the request in the workspace", () => {
  it("shows why and the command, with no rule or risk (R-506)", () => {
    render(<QuickDecision view={view(0)} variant="panel" />)
    expect(screen.getByText("A force push can overwrite shared history.")).toBeInTheDocument()
    expect(screen.getByText("git push --force")).toBeInTheDocument()
    expect(screen.queryByText(/force-push/)).toBeNull()
    expect(screen.queryByText(/risk/i)).toBeNull()
    expect(document.querySelector(".quick-decision")?.hasAttribute("data-risk")).toBe(false)
  })

  it("allows only with Ctrl+Enter inside it, and Esc denies", async () => {
    render(<QuickDecision view={view(0)} variant="panel" />)
    const box = screen.getByRole("region", { name: "Run shell command" })
    fireEvent.keyDown(box, { key: "Enter" })
    fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true })
    expect(sent).toEqual([])
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true })
    await waitFor(() => expect(sent).toEqual([{ type: "approve", requestId: "q1", opened: false, shownMs: expect.any(Number) }]))
    fireEvent.keyDown(box, { key: "Escape" })
    await waitFor(() => expect(sent.at(-1)).toEqual({ type: "deny", requestId: "q1" }))
  })

  it("after approvals too fast to read, waits two seconds and then sends the deliberate approval (owner, 16 Nov)", async () => {
    // Before, it sent the same plain allow again, and the Host refused it however long you waited.
    reply = (cmd) =>
      cmd.type === "approve" && !cmd.deliberate
        ? { ok: false, error: { code: "friction", message: "Look again" } }
        : { ok: true }
    render(<QuickDecision view={view(0)} variant="panel" />)
    fireEvent.click(screen.getByRole("button", { name: /Allow once/ }))
    const wait = await screen.findByRole("button", { name: /^Read it first/ })
    expect(wait).toBeDisabled()
    expect(screen.getByRole("alert").textContent).toMatch(/works again in two seconds/)
    const yes = await screen.findByRole("button", { name: /^Yes, allow it/ }, { timeout: 4000 })
    fireEvent.click(yes)
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ type: "approve", requestId: "q1", deliberate: true }))
    expect(sent).toHaveLength(2)
  })
})

describe("a row of the queue", () => {
  it("has Allow once and Deny, each one click, and no grant (R-506)", async () => {
    render(<QuickDecision view={view(0)} variant="row" />)
    expect(screen.queryByRole("button", { name: "Read it first" })).toBeNull()
    expect(screen.queryByRole("button", { name: /Allow all/ })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /Allow once/ }))
    await waitFor(() => expect(sent[0]).toMatchObject({ type: "approve", requestId: "q1" }))
    fireEvent.click(screen.getByRole("button", { name: /Deny/ }))
    await waitFor(() => expect(sent.at(-1)).toEqual({ type: "deny", requestId: "q1" }))
  })
})
