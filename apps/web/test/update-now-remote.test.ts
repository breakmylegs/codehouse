// @vitest-environment jsdom
// Owner, 12 Dec: "When I click update now from within a CNW session it should update and restart the remote Codehouse
// app." In a page opened through Neighbourhood Watch, Update now asks CNW to update that computer and restart it (CNW's
// Update and restart now, which checks for the newest version first), and says what came back, success or not. At the
// computer it is the Host's own install, as before.
import { afterEach, describe, expect, it, vi } from "vitest"

const toasts: Array<{ kind: "info" | "error"; text: string }> = []
vi.mock("sonner", () => ({
  toast: Object.assign((text: string) => toasts.push({ kind: "info", text }), { error: (text: string) => toasts.push({ kind: "error", text }) }),
}))
const apiCalls: Array<{ method: string; url: string; body?: unknown }> = []
vi.mock("../src/lib/api", async (orig) => ({
  ...(await orig<typeof import("../src/lib/api")>()),
  api: vi.fn(async (method: string, url: string, body?: unknown) => {
    apiCalls.push({ method, url, body })
    return { ok: true, status: 200, data: { current: "2.0.816", available: true, canInstall: true, phase: "preparing", applyWhenReady: "2.0.817" } }
  }),
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  toasts.length = 0
  apiCalls.length = 0
  history.replaceState(null, "", "/")
})

describe("Update now (owner, 12 Dec)", () => {
  it("through CNW: asks CNW to update this computer and restart it, with CNW's token, and says what it answered", async () => {
    vi.stubEnv("VITE_CODEHOUSE_REMOTE", "cnw")
    history.replaceState(null, "", "/app/?computer=pc-7")
    sessionStorage.setItem("cnw.csrf", "tok")
    const fetched: Array<{ url: string; init: RequestInit }> = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        fetched.push({ url, init })
        return new Response(JSON.stringify({ ok: true, sent: "Work PC is updating to 2.0.817 and will restart." }), { status: 200 })
      }),
    )
    const { updateNow } = await import("../src/lib/update")
    await updateNow("2.0.816")
    expect(fetched).toHaveLength(1)
    expect(fetched[0]!.url).toBe("/api/computers/pc-7/update")
    expect(fetched[0]!.init).toMatchObject({ method: "POST", body: JSON.stringify({ now: true }) })
    expect((fetched[0]!.init.headers as Record<string, string>)["x-csrf-token"]).toBe("tok")
    expect(toasts).toEqual([{ kind: "info", text: "Work PC is updating to 2.0.817 and will restart." }])
    // Not the computer's own install, which a stale page could ask for an old version with; the bar then follows it.
    expect(apiCalls.some((c) => c.url === "/api/update/install")).toBe(false)
    expect(apiCalls.at(-1)).toMatchObject({ method: "GET", url: "/api/update" })
  })

  it("through CNW: says why when CNW refuses, a 404 included, and when CNW cannot be reached", async () => {
    vi.stubEnv("VITE_CODEHOUSE_REMOTE", "cnw")
    history.replaceState(null, "", "/app/?computer=pc-7")
    const { updateNow } = await import("../src/lib/update")
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "That computer is not connected." }), { status: 409 })))
    await updateNow("2.0.816")
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })))
    await updateNow("2.0.816")
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))))
    await updateNow("2.0.816")
    expect(toasts).toEqual([
      { kind: "error", text: "That computer is not connected." },
      { kind: "error", text: "Neighbourhood Watch answered 404, so the update was not asked for." },
      { kind: "error", text: "Neighbourhood Watch could not be reached, so nothing was asked." },
    ])
  })

  it("through CNW: the bar's Update now and the dialog's both ask CNW", async () => {
    vi.stubEnv("VITE_CODEHOUSE_REMOTE", "cnw")
    history.replaceState(null, "", "/app/?computer=pc-7")
    const urls: string[] = []
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (urls.push(url), new Response(JSON.stringify({ ok: true, sent: "Updating." }), { status: 200 }))))
    const { createElement } = await import("react")
    const { cleanup, fireEvent, render, screen, waitFor, within } = await import("@testing-library/react")
    const { UpdateNotice } = await import("../src/components/UpdateNotice")
    const { useStore } = await import("../src/store")
    const idle = { current: "2.0.816", kind: "release" as const, canInstall: true, settings: { checkEveryMinutes: 30, downloadInBackground: true, skipped: [] }, where: "", tokenSet: false, checking: false, available: true, latest: { version: "2.0.817", notes: "- x" }, phase: "idle" as const }
    useStore.setState({ conn: "closed", sessions: {}, update: idle })
    render(createElement(UpdateNotice))
    const bar = screen.getByRole("region", { name: "New version of Codehouse" })
    fireEvent.click(within(bar).getByRole("button", { name: "Update now" }))
    await waitFor(() => expect(urls).toEqual(["/api/computers/pc-7/update"]))
    // The computer's answer moved the bar on; back to idle, the dialog's Update now does the same.
    const { act } = await import("@testing-library/react")
    act(() => useStore.setState({ update: idle }))
    fireEvent.click(within(screen.getByRole("region", { name: "New version of Codehouse" })).getByRole("button", { name: "What is new" }))
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Update now" }))
    await waitFor(() => expect(urls).toEqual(["/api/computers/pc-7/update", "/api/computers/pc-7/update"]))
    cleanup()
  })

  it("at the computer: the Host's own install of that version, as before", async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal("fetch", fetchSpy)
    const { updateNow } = await import("../src/lib/update")
    await updateNow("2.0.817")
    expect(apiCalls).toEqual([{ method: "POST", url: "/api/update/install", body: { version: "2.0.817" } }])
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
