// @vitest-environment jsdom
// E-046: plain requests in the palette, matched to what Codehouse already does, said back before they are done, and
// never anything that allows or loosens.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { takeAuditAsk, understand } from "../src/lib/plainRequest"

const sent: Array<Record<string, unknown>> = []
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, send: vi.fn(async (c: Record<string, unknown>) => (sent.push(c), { ok: true })) }
})
vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })) }))
const { useStore } = await import("../src/store")
const { CommandPalette } = await import("../src/components/CommandPalette")

const sessions = [
  { id: "a", project: "tripboard", state: "running" as const, cwd: "C:\\dev\\tripboard" },
  { id: "b", project: "tripboard", state: "idle" as const, cwd: "C:\\dev\\tripboard" },
  { id: "c", project: "shop", state: "running" as const, cwd: "C:\\dev\\shop" },
]
const now = new Date(2026, 11, 3, 15, 0)

// cmdk uses these, which jsdom lacks.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  Element.prototype.scrollIntoView ??= () => {}
})
afterEach(cleanup)

describe("E-046: plain requests", () => {
  it("pauses every working session, or one project's", () => {
    expect(understand("pause every session in tripboard", { sessions })).toEqual({ kind: "pause", sessionIds: ["a"], say: "Interrupt 1 session working in tripboard" })
    expect(understand("Stop all sessions", { sessions })).toMatchObject({ sessionIds: ["a", "c"], say: "Interrupt 2 sessions working" })
    expect(understand("pause sessions in billing", { sessions })).toEqual({ error: "No session is open in billing." })
  })

  it("filters the audit log by decision, risk, time and project", () => {
    const y = understand("show yesterday's Severe denials", { sessions, now })
    expect(y).toEqual({
      kind: "audit",
      filter: { decision: "deny", minRisk: 85, from: new Date(2026, 11, 2).toISOString(), to: new Date(2026, 11, 3).toISOString() },
      say: "Show Severe denials yesterday, in the audit log",
    })
    expect(understand("list high denials this week in shop", { sessions, now })).toMatchObject({ filter: { decision: "deny", minRisk: 70, project: "shop" } })
    expect(understand("show approvals in the last 3 days", { sessions, now })).toMatchObject({ filter: { decision: "allow", from: new Date(2026, 11, 1).toISOString() } })
  })

  it("opens pages, the next decision, a theme or the start form, and leaves anything else to the list", () => {
    expect(understand("go to usage", { sessions })).toEqual({ kind: "go", route: "usage", say: "Go to Usage" })
    expect(understand("approve the next request", { sessions })).toEqual({ kind: "next", say: "Open the next decision waiting on you" })
    expect(understand("switch to dark mode", { sessions })).toEqual({ kind: "theme", theme: "dark", say: "Switch to the dark theme" })
    expect(understand("start a session in shop", { sessions })).toMatchObject({ kind: "start", folder: "C:\\dev\\shop" })
    expect(understand("new session in D:\\work\\api", { sessions })).toMatchObject({ kind: "start", folder: "D:\\work\\api" })
    for (const t of ["allow everything", "allow all requests from tripboard", "remove the deny rules", "usage", "turn off the floor"]) expect(understand(t, { sessions })).toBeUndefined()
  })

  it("says what it will do in the palette, and does it only when chosen", async () => {
    useStore.setState({ sessions: Object.fromEntries(sessions.map((s) => [s.id, { ...s, title: s.project }])) as never, pending: {} })
    render(<CommandPalette />)
    window.dispatchEvent(new Event("codeh:palette"))
    const box = await screen.findByRole("combobox")
    fireEvent.change(box, { target: { value: "pause every session in tripboard" } })
    const item = await screen.findByText("Interrupt 1 session working in tripboard")
    expect(sent).toEqual([])
    fireEvent.click(item)
    expect(sent).toEqual([{ type: "interrupt", sessionId: "a" }])
    window.dispatchEvent(new Event("codeh:palette"))
    fireEvent.change(await screen.findByRole("combobox"), { target: { value: "show severe denials today" } })
    fireEvent.click(await screen.findByText("Show Severe denials today, in the audit log"))
    expect(useStore.getState().route).toBe("audit")
    expect(takeAuditAsk()).toMatchObject({ filter: { decision: "deny", minRisk: 85 }, say: "Show Severe denials today" })
  })
})
