// @vitest-environment jsdom
// E-039: Pair with this session on a worktree, what pairing shows, and Stop pairing.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const calls: Array<{ method: string; url: string; body?: unknown }> = []
let paired = false
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (method: string, url: string, body?: unknown) => {
    calls.push({ method, url, body })
    if (url === "/api/worktrees")
      return {
        ok: true,
        data: {
          worktrees: [
            {
              path: "C:\\dev\\shop.worktrees\\a",
              branch: "feat/a-1f2",
              repo: "C:\\dev\\shop",
              baseName: "HEAD",
              createdAt: "2026-12-03T00:00:00Z",
              exists: true,
              bytes: 1e6,
              changed: 1,
              commits: 0,
              open: true,
              ...(paired ? { pairing: { repo: "C:\\dev\\shop", was: "main", mirrored: 2, kept: ["app.js"] } } : {}),
            },
          ],
        },
      }
    if (url === "/api/worktrees/pair") {
      paired = (body as { on: boolean }).on
      return { ok: true, data: paired ? { pairing: {} } : { restored: true, was: "main", kept: [] } }
    }
    return { ok: true, data: {} }
  }),
}))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
const { WorktreesPanel } = await import("../src/components/WorktreesPanel")

afterEach(cleanup)

describe("E-039: pairing from the worktrees panel", () => {
  it("pairs, says what is mirrored and what is yours, and stops", async () => {
    render(<WorktreesPanel />)
    fireEvent.click(await screen.findByRole("button", { name: "Pair with this session" }))
    expect(await screen.findByText(/2 files mirrored/)).toBeTruthy()
    expect(screen.getByText(/You changed app\.js/)).toBeTruthy()
    expect((screen.getByRole("button", { name: "Remove the worktree feat/a-1f2" }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: "Stop pairing" }))
    expect(await screen.findByRole("button", { name: "Pair with this session" })).toBeTruthy()
    expect(calls.filter((c) => c.url === "/api/worktrees/pair").map((c) => c.body)).toEqual([
      { path: "C:\\dev\\shop.worktrees\\a", on: true },
      { path: "C:\\dev\\shop.worktrees\\a", on: false },
    ])
  })
})
