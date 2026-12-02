// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

const calls = vi.hoisted(() => ({ composed: [] as string[] }))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string) =>
    url.startsWith("/api/session/conflicts")
      ? { ok: true, status: 200, data: { conflicts: [{ branch: "a", with: "b", files: ["price.ts"], prompt: "Merge b into a. Do not commit until I say so." }] } }
      : { ok: true, status: 200, data: { file: "price.ts", base: "export const price = 10\n", ours: "export const price = 12\n", theirs: "export const price = 15\n" } },
  ),
}))
vi.mock("../src/lib/compose", () => ({ composeIn: (_id: string, text: string) => calls.composed.push(text) }))

import { ConflictPanel } from "../src/components/ConflictPanel"

afterEach(cleanup)

describe("E-020: the Merge conflicts panel", () => {
  it("shows what each branch changed, and puts the request in the box without sending it", async () => {
    render(<ConflictPanel sessionId="s1" onClose={() => undefined} />)
    await userEvent.click(await screen.findByRole("button", { name: "price.ts" }))
    const ours = await screen.findByLabelText("What a changed")
    expect([...ours.querySelectorAll("mark.diff-word")].map((m) => m.textContent)).toEqual(["10", "12"])
    const theirs = screen.getByLabelText("What b changed")
    expect([...theirs.querySelectorAll("mark.diff-word")].map((m) => m.textContent)).toEqual(["10", "15"])
    await userEvent.click(screen.getByRole("button", { name: "Ask this session to resolve" }))
    expect(calls.composed).toEqual(["Merge b into a. Do not commit until I say so."])
  })
})
