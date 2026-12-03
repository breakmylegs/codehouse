// @vitest-environment jsdom
// E-033: a run beside another, file by file, and a file taken from the other.
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const calls = vi.hoisted(() => [] as Array<[string, string, unknown]>)
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (method: string, url: string, body?: unknown) => {
    calls.push([method, url, body])
    if (url.startsWith("/api/runs/compare")) return { ok: true, status: 200, data: { files: [{ path: "src/price.ts", state: "different" }, { path: "README.md", state: "same" }] } }
    if (url.startsWith("/api/runs/file")) return { ok: true, status: 200, data: { a: "export const price = 12\n", b: "export const price = 15\n" } }
    return { ok: true, status: 200, data: { taken: "src/price.ts" } }
  }),
}))
const { useStore } = await import("../src/store")
const { RunFiles } = await import("../src/components/RunFiles")

beforeEach(() => {
  calls.length = 0
  useStore.setState({
    sessions: {
      a: { id: "a", cwd: "C:/w/a", project: "shop", mode: "default", state: "idle", pendingApprovals: 0, createdAt: "", worktree: { branch: "run-a" } },
      b: { id: "b", cwd: "C:/w/b", project: "shop", mode: "default", state: "idle", pendingApprovals: 0, createdAt: "", worktree: { branch: "run-b" } },
    },
  } as never)
})
afterEach(cleanup)

describe("E-033: compare files with another run", () => {
  it("lists only what differs, shows the two versions, and takes the other's into this run", async () => {
    render(<RunFiles sessionId="a" others={["b"]} />)
    await userEvent.click(await screen.findByRole("button", { name: "src/price.ts" }))
    expect(screen.queryByRole("button", { name: "README.md" })).toBeNull()
    const diff = await screen.findByLabelText("src/price.ts: this run, then run-b")
    expect([...diff.querySelectorAll("mark.diff-word")].map((m) => m.textContent)).toEqual(["12", "15"])
    await userEvent.click(screen.getByRole("button", { name: "Take this file from run-b" }))
    expect(calls.find(([m]) => m === "POST")).toEqual(["POST", "/api/runs/take", { into: "a", from: "b", file: "src/price.ts" }])
  })
})
