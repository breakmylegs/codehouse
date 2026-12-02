// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

const asked = vi.hoisted(() => [] as string[])
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string) => {
    asked.push(url)
    return { ok: true, status: 200, data: { suggestion: { to: { model: "claude-sonnet-5-5", effort: "high" }, words: "Claude-sonnet-5-5 at high effort has had the same verified rate here." } } }
  }),
}))

import { ModelAdvice, projectOf } from "../src/components/ModelAdvice"

afterEach(cleanup)

describe("E-027: advice where you start a session", () => {
  it("says what your history suggests for the folder's project, and Use these only fills the fields", async () => {
    const used: string[][] = []
    render(<ModelAdvice cwd="C:\\dev\\shop\\" models={["claude-sonnet-5-5", "claude-opus-5-5"]} onUse={(m, e) => used.push([m, e])} />)
    expect(await screen.findByText(/From your history in shop:/)).toBeTruthy()
    expect(asked.at(-1)).toBe("/api/insights/advice?project=shop")
    await userEvent.click(screen.getByRole("button", { name: "Use these" }))
    expect(used).toEqual([["claude-sonnet-5-5", "high"]])
  })

  it("offers no button for a model the form does not have", async () => {
    render(<ModelAdvice cwd="/home/me/shop" models={["claude-opus-5-5"]} onUse={() => undefined} />)
    expect(await screen.findByRole("note")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Use these" })).toBeNull()
    expect(projectOf("/home/me/shop/")).toBe("shop")
  })
})
