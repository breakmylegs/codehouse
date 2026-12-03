// @vitest-environment jsdom
// E-042: the readiness panel on Insights: the score, then each gap with its fix, the biggest first.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("../src/lib/api", () => ({
  api: vi.fn(async () => ({
    ok: true,
    data: {
      project: "shop",
      score: 60,
      checks: [
        { id: "instructions", label: "Instructions for agents", weight: 20, ok: true, detail: "CLAUDE.md is there." },
        { id: "cap", label: "An autonomy cap", weight: 10, ok: false, detail: "No cap." },
        { id: "tests", label: "A test command", weight: 20, ok: false, detail: "No test command found." },
      ],
    },
  })),
}))
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, useSessionList: () => [{ id: "s1", title: "Shop work", project: "shop", state: "idle" }] }
})
const { AgentReadiness } = await import("../src/components/AgentReadiness")

afterEach(cleanup)

describe("E-042: Ready for agents", () => {
  it("shows the score and the gaps, the biggest first", async () => {
    render(<AgentReadiness />)
    fireEvent.click(screen.getByRole("button", { name: "Check the project" }))
    expect((await screen.findByRole("status")).textContent).toBe("60 out of 100 for shop. 2 things to do, the biggest first:")
    const items = screen.getAllByRole("listitem").map((li) => li.textContent)
    expect(items[0]).toMatch(/^○A test command \(0 of 20\), to do: No test command found\.$/)
    expect(items[1]).toMatch(/An autonomy cap \(0 of 10\)/)
    expect(items[2]).toMatch(/Instructions for agents \(20 of 20\), done/)
  })
})
