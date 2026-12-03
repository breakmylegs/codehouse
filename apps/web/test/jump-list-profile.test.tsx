// @vitest-environment jsdom
// E-041: a launch profile chosen from the jump list or Dock menu starts on Sessions; one with blanks asks for them first.
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const started: string[] = []
vi.mock("../src/lib/launchProfiles", () => ({
  listProfiles: async () => ({
    ok: true,
    data: {
      profiles: [
        { id: "nightly", name: "Nightly", cwd: "C:\\dev\\shop", blanks: [] },
        { id: "fix", name: "Fix a bug", cwd: "C:\\dev\\shop", blanks: ["issue"] },
      ],
    },
  }),
  startProfile: async (p: { id: string }) => (started.push(p.id), {}),
  saveProfile: vi.fn(),
  removeProfile: vi.fn(),
}))
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
const { runMenuAction } = await import("../src/lib/jumpList")
const { LaunchProfiles } = await import("../src/components/LaunchProfiles")

afterEach(cleanup)

describe("E-041: a launch profile from the menu", () => {
  it("starts one without blanks, and asks for the blanks of one that has them", async () => {
    runMenuAction({ kind: "profile", id: "nightly" })
    render(<LaunchProfiles />)
    await vi.waitFor(() => expect(started).toEqual(["nightly"]))
    runMenuAction({ kind: "profile", id: "fix" })
    expect(await screen.findByText("issue")).toBeTruthy()
    expect(started).toEqual(["nightly"])
  })
})
