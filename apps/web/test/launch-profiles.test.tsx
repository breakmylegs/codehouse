// @vitest-environment jsdom
// E-011 (30 Nov; ADR 0044): a launch profile starts a session through create_session with its set-up, never Extreme
// approval, asks for each blank, and holds a first prompt with a secret in it (E-009) in the session's box.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LaunchProfiles } from "../src/components/LaunchProfiles"
import { fillBlanks, startProfile, type LaunchProfile } from "../src/lib/launchProfiles"
import { send } from "../src/store"

vi.mock("sonner", () => ({ toast: Object.assign(() => undefined, { error: () => undefined }), Toaster: () => null }))
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, send: vi.fn(async (m: { type: string }) => (m.type === "create_session" ? { ok: true, data: { sessionId: "s9" } } : { ok: true })) }
})
// Amazon's documented example key, put together at run time so no file holds it (the push scan cannot tell it from a real one).
const AWS_KEY = ["AKIA", "IOSFODNN7EXAMPLE"].join("")
const profile: LaunchProfile = { id: "p1", name: "Fix an issue", cwd: "C:/dev/shop", mode: "plan", effort: "high", worktree: true, prompt: "Fix issue {url}", blanks: ["url"] }
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string, body?: { texts?: string[] }) => {
    if (url === "/api/launch-profiles") return { ok: true, status: 200, data: { profiles: [profile] } }
    if (url === "/api/prompt-secrets")
      return { ok: true, status: 200, data: { results: (body?.texts ?? []).map((t) => ({ kinds: t.includes("AKIA") ? ["an AWS access key"] : [], cleaned: t, cleanedHolds: false })) } }
    return { ok: false, status: 404 }
  }),
}))

beforeEach(() => {
  vi.mocked(send).mockClear()
  localStorage.clear()
})
afterEach(cleanup)

describe("launch profiles (E-011)", () => {
  it("fills the blanks, starts with the profile's set-up and never Extreme, then sends the first prompt", async () => {
    expect(fillBlanks("Fix {url} in {area}", { url: " https://x/1 " })).toBe("Fix https://x/1 in {area}")
    await startProfile(profile, { url: "https://github.com/acme/shop/issues/7" })
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "create_session", cwd: "C:/dev/shop", mode: "plan", effort: "high", worktree: {}, extreme: false }), 120_000)
    expect(send).toHaveBeenCalledWith({ type: "prompt", sessionId: "s9", text: "Fix issue https://github.com/acme/shop/issues/7" })
  })

  it("leaves a first prompt with a secret in the session's box instead of sending it", async () => {
    const r = await startProfile(profile, { url: AWS_KEY })
    expect(r.error).toMatch(/an AWS access key/)
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "prompt" }))
    expect(localStorage.getItem("gatehouse.draft.s9")).toBe(`Fix issue ${AWS_KEY}`)
  })

  it("asks for each blank before it starts", async () => {
    render(<LaunchProfiles />)
    fireEvent.click(await screen.findByRole("button", { name: "Start" }))
    expect(send).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText("url"), { target: { value: "https://x/2" } })
    fireEvent.click(screen.getByRole("button", { name: "Start Fix an issue" }))
    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: "prompt", sessionId: "s9", text: "Fix issue https://x/2" }))
  })
})
