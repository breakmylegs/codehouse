// @vitest-environment jsdom
// Owner, 9 Dec (ADR 0088): a linked session says so, with its unread count; the transcript says when a link is made, a
// linked message arrives or one waits; Details lists the links, each request's state, and Unlink.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { LinkedBadge } from "../src/components/LinkedBadge"
import { LinkedSessions } from "../src/components/LinkedSessions"
import { describeEvent } from "../src/store"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("linked sessions on screen", () => {
  it("shows Linked, saying what it means and with no bare number, and nothing when unlinked", () => {
    // Owner, 17 Dec: "these notification numbers are pointless".
    const { rerender, container } = render(<LinkedBadge session={{ linked: { links: 1, unread: 41 } }} />)
    expect(container.textContent).toBe("Linked")
    expect(screen.getByLabelText(/^Linked to another session\. .*Details panel/)).toBeTruthy()
    rerender(<LinkedBadge session={{ linked: { links: 3, unread: 0 } }} />)
    expect(screen.getByLabelText(/^Linked to 3 other sessions\./)).toBeTruthy()
    rerender(<LinkedBadge session={{}} />)
    expect(container.textContent).toBe("")
  })

  it("says in the transcript when a link is made, a message arrives and one waits", () => {
    expect(describeEvent("link_created", { other: "Family Time", purpose: "fixes", origin: "consent" })).toBe("Linked to Family Time: fixes (you said yes).")
    expect(describeEvent("linked_message", { from: "Home Ops", refs: ["R-12"], held: true })).toBe("From linked session Home Ops: R-12, held until this turn ended.")
    expect(describeEvent("link_waiting", { other: "Family Time", count: 1 })).toMatch(/Family Time is closed: 1 message\(s\) wait/)
  })

  it("lists each link with its thread's states, and unlinks", async () => {
    const calls: Array<{ method: string; url: string }> = []
    const link = {
      id: "L-1",
      name: "Family Time",
      other: { cwd: "C:/dev/family-time", title: "Family Time" },
      purpose: "Fixes the deploy needs",
      autoRequests: false,
      origin: "you",
      unread: 1,
      open: 1,
      side: "a",
      thread: { messages: [], requests: [{ ref: "R-12", from: "a", text: "Fix the login", state: "in_progress", summary: "On it", at: "2026-12-09T10:00:00Z" }] },
    }
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { method?: string }) => {
        calls.push({ method: init?.method ?? "GET", url: String(url) })
        return new Response(JSON.stringify(String(url).includes("/api/links?") ? { links: [link], selfLinking: false } : { ok: true }), { status: 200, headers: { "content-type": "application/json" } })
      }),
    )
    render(<LinkedSessions session={{ id: "s1", cwd: "C:/dev/home-ops", project: "home-ops", state: "idle", mode: "default", pendingApprovals: 0, createdAt: "2026-12-09T09:00:00Z" } as never} />)
    expect(await screen.findByText("Family Time")).toBeTruthy()
    expect(screen.getByText("1 new message in the thread")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Thread" }))
    expect(await screen.findByText("In progress")).toBeTruthy()
    expect(screen.getByText("Latest report: On it")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Unlink" }))
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.url.includes("/api/links/L-1"))).toBe(true))
  })
})
