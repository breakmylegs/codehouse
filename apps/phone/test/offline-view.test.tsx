// @vitest-environment jsdom
// E-047: with no signal at unlock, the phone offers the last view after Face ID on the phone, marked with its age, and
// it can answer nothing from it.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

class RelayError extends Error {
  constructor(
    public status: number,
    m: string,
  ) {
    super(m)
  }
}
const checks = vi.fn(async () => undefined)
vi.mock("../src/core", () => ({
  RelayError,
  isStandalone: () => true,
  isIos: () => true,
  unlock: vi.fn(async () => {
    throw new RelayError(0, "Could not reach Codehouse. Check your connection and try again.")
  }),
  checkHere: checks,
  readLastView: vi.fn(async () => ({
    at: new Date(Date.now() - 12 * 60_000).toISOString(),
    items: [{ relayId: "r1", expiresAt: new Date(Date.now() + 60_000).toISOString(), opened: { payload: { kind: "permission", toolName: "Bash", project: "atlas", verdict: { risk: 72 } } } }],
    sessions: { at: "", sessions: [{ id: "s1", project: "atlas", title: "Basket work", state: "running", waiting: 1, latest: "" }] },
  })),
  renewNotifications: vi.fn(async () => undefined),
  loadPending: vi.fn(),
  loadSessions: vi.fn(),
}))
vi.mock("../src/storage", () => ({
  storage: {
    device: async () => ({ phoneId: "p", hostPublicKey: "k", rpId: "x", origin: "x", credentialId: "c", name: "Phone" }),
    keys: async () => ({ privateKey: {}, publicKey: "pk" }),
    settings: async () => ({ lockScreenDetail: false }),
  },
}))
const { App } = await import("../src/App")

afterEach(cleanup)

describe("E-047: the last view with no connection", () => {
  it("is offered when unlock cannot reach Codehouse, after Face ID, read only and with its age", async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole("button", { name: "Unlock with Face ID" }))
    const see = await screen.findByRole("button", { name: "See how things were" })
    expect(checks).not.toHaveBeenCalled()
    fireEvent.click(see)
    expect((await screen.findByRole("status")).textContent).toMatch(/^No connection\. This is how things were 12 minutes ago .*Deciding needs a connection\.$/)
    expect(checks).toHaveBeenCalledTimes(1)
    expect(screen.getByText("Run shell command")).toBeTruthy()
    expect(screen.getByText("Basket work: running, 1 waiting")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /allow|deny/i })).toBeNull()
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
  })

  it("is not offered when unlock failed for another reason (Face ID cancelled)", async () => {
    const { unlock } = await import("../src/core")
    vi.mocked(unlock).mockRejectedValueOnce(Object.assign(new Error("cancelled"), { name: "NotAllowedError" }))
    render(<App />)
    fireEvent.click(await screen.findByRole("button", { name: "Unlock with Face ID" }))
    expect(await screen.findByRole("alert")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "See how things were" })).toBeNull()
  })
})
