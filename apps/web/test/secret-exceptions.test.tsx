// @vitest-environment jsdom
// ADR 0086: secret exceptions on the Policy page: made with the fields the Host checks, a broad pattern refused with
// the reason shown, revoked; and the desktop's notice of a covered call names the exception and the file.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const calls: Array<{ method: string; url: string; body?: unknown }> = []
let list: unknown[] = []
let createReply: { ok: boolean; status: number; data?: unknown; error?: string } = { ok: true, status: 200, data: {} }
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (method: string, url: string, body?: unknown) => {
    calls.push({ method, url, ...(body !== undefined ? { body } : {}) })
    if (method === "GET" && url === "/api/secret-exceptions") return { ok: true, status: 200, data: { exceptions: list, rejected: [] } }
    if (method === "GET" && url === "/api/secret-exceptions/uses")
      return {
        ok: true,
        status: 200,
        data: { uses: [{ at: "2026-12-06T12:00:00Z", event: "secret_exception_used", session: "s1", command: 'ssh pve "bao kv put x v=- < /root/homarr/api.key"', exceptions: ["home-ops-keys"], uses: [{ path: "/root/homarr/api.key", use: "pipe", where: "pve" }], approvedBy: "human-desktop", masked: 1 }] },
      }
    if (method === "POST" && url === "/api/secret-exceptions") return createReply
    return { ok: true, status: 200, data: {} }
  }),
}))
const toasts: string[] = []
vi.mock("sonner", () => ({ toast: Object.assign((t: string) => void toasts.push(t), { error: vi.fn(), warning: vi.fn(), success: vi.fn() }) }))
const { SecretExceptions } = await import("../src/components/SecretExceptions")
const { useStore } = await import("../src/store")

beforeEach(() => {
  calls.length = 0
  toasts.length = 0
  list = []
  createReply = { ok: true, status: 200, data: {} }
})
afterEach(cleanup)

const fill = () => {
  fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "home-ops-keys" } })
  fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\dev\\home-services" } })
  fireEvent.change(screen.getByLabelText(/^Files, one a line/), { target: { value: "/root/homarr/api.key\n/root/gameyfin/api.key" } })
  fireEvent.change(screen.getByLabelText(/^Command form/), { target: { value: "ssh pve" } })
}

describe("ADR 0086: secret exceptions on the Policy page", () => {
  it("makes one with the fields the Host checks, and shows the uses", async () => {
    render(<SecretExceptions />)
    expect(await screen.findByText("None. Secrets files are blocked as usual.")).toBeTruthy()
    fill()
    fireEvent.click(screen.getByRole("button", { name: "Make the exception" }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === "POST")?.body).toEqual({
        id: "home-ops-keys",
        project: "C:\\dev\\home-services",
        paths: ["/root/homarr/api.key", "/root/gameyfin/api.key"],
        via: ["ssh pve"],
        allow: ["reference", "pipe"],
        hours: 24,
        endsWithSession: true,
      }),
    )
    expect(screen.getByText(/approved by you on the desktop/)).toBeTruthy()
  })

  it("shows why a broad pattern is refused", async () => {
    createReply = { ok: false, status: 400, error: "x", data: { errors: ["*.key is not an absolute path: say exactly where the file is."] } }
    render(<SecretExceptions />)
    fill()
    fireEvent.change(screen.getByLabelText(/^Files, one a line/), { target: { value: "*.key" } })
    fireEvent.click(screen.getByRole("button", { name: "Make the exception" }))
    expect((await screen.findByRole("alert")).textContent).toContain("*.key is not an absolute path")
  })

  it("revokes an active one", async () => {
    list = [{ id: "home-ops-keys", project: "C:\\dev\\home-services", paths: ["/root/homarr/api.key"], via: ["ssh pve"], allow: ["reference", "pipe"], expires: "2026-12-07T12:00:00Z", endsWithSession: true, createdAt: "2026-12-06T12:00:00Z", state: "active" }]
    render(<SecretExceptions />)
    fireEvent.click(await screen.findByRole("button", { name: "Revoke home-ops-keys" }))
    await waitFor(() => expect(calls).toContainEqual({ method: "POST", url: "/api/secret-exceptions/home-ops-keys/revoke", body: {} }))
  })

  it("names the exception and the file in the desktop's notice of a covered call", () => {
    const reason = "Secret exception home-ops-keys: /root/homarr/api.key (pipe, through ssh pve). Only you, on the desktop, can approve it, each time."
    useStore.getState().handleEvent({
      type: "approval_request",
      view: { request: { id: "r9", kind: "permission", sessionId: "s1", toolName: "Bash", input: {}, project: "home-services", verdict: { outcome: "escalate", ruleId: "secret-exception", risk: 95, reason, decidedBy: "rules", policyHash: "h" }, createdAt: new Date().toISOString() }, rawInput: {} },
    } as never)
    expect(toasts).toContain(reason)
  })
})
