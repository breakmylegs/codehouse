// @vitest-environment jsdom
// Owner, 12 Dec: in a CNW tab, Dismiss on the "Codehouse was updated" banner said "Sign in again" though prompts worked.
// CNW's board opens a computer in a new tab (rel=noopener), which starts without the board tab's copy of CNW's CSRF
// token, so every change from that tab went without one. A change now fetches the token from CNW's /api/me when the tab
// has none, and fetches a fresh one once when CNW refuses the token it sent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

beforeEach(() => {
  vi.stubEnv("VITE_CODEHOUSE_REMOTE", "cnw")
  history.replaceState(null, "", "/app/?computer=pc-7")
  sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  history.replaceState(null, "", "/")
})

type Sent = { url: string; token?: string }
function cnw(current: string, me = current) {
  const sent: Sent[] = []
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const token = (init?.headers as Record<string, string> | undefined)?.["x-csrf-token"]
      sent.push({ url, ...(token !== undefined ? { token } : {}) })
      if (url === "/api/me") return new Response(JSON.stringify({ access: "user", csrf: me }), { status: 200 })
      return token === current ? new Response(JSON.stringify({ ok: true }), { status: 200 }) : new Response(JSON.stringify({ error: "Sign in again." }), { status: 403 })
    }),
  )
  return sent
}

describe("CNW's CSRF token in a computer's tab (owner, 12 Dec)", () => {
  it("is fetched from CNW when the tab opened without one, then kept", async () => {
    const sent = cnw("t-1")
    const { api } = await import("../src/lib/api")
    const r = await api("POST", "/api/update/dismiss")
    expect(r.ok).toBe(true)
    expect(sent).toEqual([{ url: "/api/me" }, { url: "/c/pc-7/api/update/dismiss", token: "t-1" }])
    expect(sessionStorage.getItem("cnw.csrf")).toBe("t-1")
    await api("POST", "/api/update/dismiss")
    expect(sent.filter((x) => x.url === "/api/me")).toHaveLength(1)
  })

  it("is fetched again once when CNW refuses a stale one, and the change goes through", async () => {
    sessionStorage.setItem("cnw.csrf", "old")
    const sent = cnw("t-2")
    const { api } = await import("../src/lib/api")
    const r = await api("POST", "/api/update/dismiss")
    expect(r.ok).toBe(true)
    expect(sent.map((x) => x.token ?? x.url)).toEqual(["old", "/api/me", "t-2"])
  })

  it("still says Sign in again when CNW really has signed you out, without asking over and over", async () => {
    const sent = cnw("t-3", "")
    const { api } = await import("../src/lib/api")
    const r = await api("POST", "/api/update/dismiss")
    expect(r).toMatchObject({ ok: false, status: 403, error: "Sign in again." })
    expect(sent.filter((x) => x.url !== "/api/me")).toHaveLength(1)
  })

  it("is not used for reading, nor at the computer itself", async () => {
    const sent = cnw("t-4")
    const { api } = await import("../src/lib/api")
    await api("GET", "/api/update")
    expect(sent).toEqual([{ url: "/c/pc-7/api/update", token: "" }])
  })
})
