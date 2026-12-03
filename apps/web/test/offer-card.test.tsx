// @vitest-environment jsdom
// O34: a chat's offer of a prompt to its code session (rule session-handoff) shown in full on the approval card: who
// offers it to whom, why, and the whole prompt, a long one included; and named, with its why, in the notification.
import type { PendingView } from "@gatehouse/shared/ws-protocol"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const toasts: string[] = []
vi.mock("sonner", () => ({ toast: Object.assign((t: string) => void toasts.push(t), { error: vi.fn(), success: vi.fn(), warning: vi.fn() }) }))
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, send: vi.fn(async () => ({ ok: true })) }
})
vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })) }))
const { useStore } = await import("../src/store")
const { ApprovalCard } = await import("../src/components/ApprovalCard")

const LONG = Array.from({ length: 60 }, (_, i) => `Step ${i + 1}: change the login query.`).join("\n") + "\nTHE LAST LINE"

function view(prompt: string, why = "Login scans every user, so it is slow."): PendingView {
  const input = { prompt, why }
  return {
    request: {
      id: "req-offer",
      nonce: "n",
      kind: "permission",
      sessionId: "chat1",
      toolUseId: "tu1",
      toolName: "mcp__companion__offer_to_session",
      input,
      cwd: "C:\\dev\\shop",
      project: "shop",
      verdict: { outcome: "escalate", ruleId: "session-handoff", reason: "A chat in Ask about code offers this prompt to its code session. You approve each one yourself.", risk: 85, decidedBy: "rules", policyHash: "h" },
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      payloadHash: "p",
    },
    rawInput: input,
    defaultToNo: true,
    phone: "desktop-only",
  } as unknown as PendingView
}

beforeEach(() => {
  toasts.length = 0
  useStore.setState({
    sessions: {
      chat1: { id: "chat1", title: "Why is login slow", project: "shop", state: "idle", about: { id: "code1", title: "Shop work", cwd: "C:\\dev\\shop" } },
      code1: { id: "code1", title: "Shop work", project: "shop", state: "idle" },
    } as never,
    pending: {},
  })
})
afterEach(cleanup)

describe("O34: a chat's offer on the approval card", () => {
  it("names the chat and the code session, and shows the why and the prompt", () => {
    render(<ApprovalCard view={view("Add an index on users.email.")} />)
    expect(screen.getByRole("heading", { name: 'The chat "Why is login slow" offers this prompt to the code session "Shop work"' })).toBeTruthy()
    expect(screen.getByText("Login scans every user, so it is slow.")).toBeTruthy()
    expect(screen.getByLabelText("The prompt offered to the code session").textContent).toBe("Add an index on users.email.")
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull()
  })

  it("holds all of a long prompt, and Show all opens the block to its full height", () => {
    render(<ApprovalCard view={view(LONG)} />)
    const block = screen.getByLabelText("The prompt offered to the code session")
    expect(block.textContent).toBe(LONG)
    expect(block.style.maxHeight).toBe("22em")
    fireEvent.click(screen.getByRole("button", { name: "Show all" }))
    expect(block.style.maxHeight).toBe("")
    expect(screen.getByText(/61 lines/)).toBeTruthy()
  })

  it("says so when parts were redacted", () => {
    render(<ApprovalCard view={view("Use the key [REDACTED:secret-key] to log in.")} />)
    expect(screen.getByRole("note").textContent).toMatch(/^Redacted: parts are marked \[REDACTED\]/)
  })

  it("names the chat and the why in the notification", () => {
    useStore.getState().handleEvent({ type: "approval_request", view: view("Add an index on users.email.\nThen test.") } as never)
    expect(toasts).toContain(
      'The chat "Why is login slow" offers a prompt to the code session "Shop work": "Add an index on users.email.". Why: Login scans every user, so it is slow.',
    )
  })
})
