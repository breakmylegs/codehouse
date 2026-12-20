// @vitest-environment jsdom
// E-006 (30 Nov; ADR 0041): every session in one list, grouped Needs you, Ready for review, Working and Completed. A
// finished session stays Ready for review until you look at it; Space peeks, Enter opens (a request on its own card),
// V marks it reviewed.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import { SessionTriage } from "../src/components/SessionTriage"
import { DONE_SHOWN, markViewed, triage } from "../src/lib/sessionTriage"
import { useStore } from "../src/store"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const T0 = "2026-11-30T09:00:00.000Z"
const s = (id: string, over: Partial<SessionInfo> = {}): SessionInfo =>
  ({ id, cwd: `C:\\p\\${id}`, project: id, mode: "default", state: "idle", pendingApprovals: 0, createdAt: T0, ...over }) as SessionInfo

describe("one list of every session (E-006)", () => {
  it("groups by what each needs, keeps finished work for review until you look, and hides what is over", () => {
    const sessions = {
      ask: s("ask", { state: "waiting", pendingApprovals: 2, activeAt: "2026-11-30T09:05:00.000Z" }),
      failed: s("failed", { state: "error", activeAt: "2026-11-30T09:06:00.000Z" }),
      run: s("run", { state: "running", activeAt: "2026-11-30T09:07:00.000Z" }),
      fresh: s("fresh", { activeAt: "2026-11-30T09:08:00.000Z" }),
      seen: s("seen", { activeAt: "2026-11-30T09:02:00.000Z" }),
      new: s("new"),
      gone: s("gone", { archived: true, activeAt: "2026-11-30T09:09:00.000Z" }),
      ended: s("ended", { state: "ended" }),
    }
    const rows = triage(sessions, [{ sessionId: "failed", kind: "failed", text: "Stopped with an error." }], { seen: "2026-11-30T09:03:00.000Z" })
    expect(rows.map((r) => [r.session.id, r.group])).toEqual([
      ["ask", "needs"],
      ["failed", "needs"],
      ["fresh", "review"],
      ["run", "working"],
      ["seen", "done"],
      ["new", "done"],
    ])
    expect(rows[0]!.why).toBe("2 requests waiting for you")
    const many = Object.fromEntries(Array.from({ length: DONE_SHOWN + 5 }, (_, i) => [`d${i}`, s(`d${i}`)]))
    expect(triage(many, [], {})).toHaveLength(DONE_SHOWN)
  })

  it("moves, peeks, marks reviewed and opens from the keyboard", () => {
    markViewed("other")
    const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
    useStore.setState({
      sessions: {
        a: s("a", { title: "Billing fix", createdAt: ago(60), activeAt: ago(2) }),
        b: s("b", { title: "Docs pass", createdAt: ago(60), activeAt: ago(3) }),
      },
      transcripts: { a: { items: [{ kind: "text", id: "1", text: "Done: 3 files changed, tests pass." }] } as never },
      route: "approvals",
    })
    render(<SessionTriage />)
    const list = screen.getByRole("listbox")
    expect(within(list).getAllByRole("option").map((o) => o.getAttribute("data-group"))).toEqual(["review", "review"])
    fireEvent.keyDown(list, { key: " " })
    expect(screen.getByLabelText("Peek at Billing fix").textContent).toContain("3 files changed")
    fireEvent.keyDown(list, { key: "ArrowDown" })
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true")
    fireEvent.keyDown(list, { key: "v" })
    expect(screen.getAllByRole("option").map((o) => o.getAttribute("data-group"))).toEqual(["review", "done"])
    fireEvent.keyDown(list, { key: "ArrowUp" })
    fireEvent.keyDown(list, { key: "Enter" })
    expect(useStore.getState().selectedSession).toBe("a")
    expect(useStore.getState().route).toBe("workspace")
  })
  it("keeps the session you chose selected when the list reorders under it (review, 19 Dec)", () => {
    markViewed("other")
    const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
    useStore.setState({
      sessions: {
        a: s("a", { title: "Billing fix", createdAt: ago(60), activeAt: ago(2) }),
        b: s("b", { title: "Docs pass", createdAt: ago(60), activeAt: ago(3) }),
      },
      transcripts: {},
      route: "approvals",
    })
    render(<SessionTriage />)
    const list = screen.getByRole("listbox")
    fireEvent.keyDown(list, { key: "ArrowDown" })
    expect(screen.getByRole("option", { selected: true }).id).toBe("triage-b")
    // b starts waiting on you and moves to the top: it is still the one chosen, in its new place.
    act(() => useStore.setState({ sessions: { ...useStore.getState().sessions, b: s("b", { title: "Docs pass", createdAt: ago(60), state: "waiting", pendingApprovals: 1, activeAt: ago(1) }) } }))
    expect(screen.getByRole("option", { selected: true }).id).toBe("triage-b")
  })
})
