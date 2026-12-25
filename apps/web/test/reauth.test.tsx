// @vitest-environment jsdom
// Owner, 25 Dec: "I tried to approve a notice on CNW there for the Kestrel session and it said I needed to log in
// again even though I could see live updates." A Severe Allow through Neighbourhood Watch that wants a recent sign-in
// now asks you to confirm it is you where the Allow is, and is sent again once you have.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const sent: unknown[] = []
let replies: Array<{ ok: boolean; error?: { code: string; message: string } }> = []
vi.mock("../src/store", () => ({
  send: vi.fn(async (cmd: unknown) => {
    sent.push(cmd)
    return replies.shift() ?? { ok: true }
  }),
}))

const calls: Array<{ url: string; body: unknown }> = []
let passwordOk = true
beforeEach(() => {
  sent.length = 0
  calls.length = 0
  passwordOk = true
  replies = [{ ok: false, error: { code: "reauth", message: "This is Severe: sign in again on Neighbourhood Watch to allow it." } }]
  sessionStorage.setItem("cnw.csrf", "t")
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : undefined })
      if (url === "/api/me") return { ok: true, status: 200, json: async () => ({ access: "user", totp: false, passkeys: false }) }
      if (url === "/api/reauth")
        return passwordOk ? { ok: true, status: 200, json: async () => ({ ok: true }) } : { ok: false, status: 403, json: async () => ({ error: "That is not your password." }) }
      return { ok: false, status: 404, json: async () => ({}) }
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const allow = { type: "approve", requestId: "r1" } as const

describe("allowing a Severe request through Neighbourhood Watch after five minutes", () => {
  it("asks you to confirm it is you, then sends the Allow again by itself", async () => {
    const { ReauthDialog } = await import("../src/components/ReauthDialog")
    const { decideFull } = await import("../src/lib/decide")
    render(<ReauthDialog />)
    let result: { error?: string } | undefined
    const pending = decideFull(allow).then((r) => (result = r))
    const box = await screen.findByLabelText("Your Neighbourhood Watch password")
    expect(screen.getByRole("dialog", { name: "Confirm it is you" })).toBeTruthy()
    // A wrong password says so and keeps asking; nothing is sent again.
    passwordOk = false
    fireEvent.change(box, { target: { value: "not it" } })
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Confirm and allow" })))
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "That is not your password.")
    expect(sent).toHaveLength(1)
    passwordOk = true
    fireEvent.change(box, { target: { value: "a long password here" } })
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Confirm and allow" })))
    await pending
    expect(result).toEqual({})
    expect(sent).toEqual([allow, allow])
    expect(calls.filter((c) => c.url === "/api/reauth").map((c) => c.body)).toEqual([{ password: "not it" }, { password: "a long password here" }])
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("shows the refusal as before when you cancel, and sends nothing more", async () => {
    const { ReauthDialog } = await import("../src/components/ReauthDialog")
    const { decideFull } = await import("../src/lib/decide")
    render(<ReauthDialog />)
    const pending = decideFull(allow)
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }))
    expect(await pending).toEqual({ error: "This is Severe: sign in again on Neighbourhood Watch to allow it.", code: "reauth" })
    expect(sent).toEqual([allow])
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })
})
