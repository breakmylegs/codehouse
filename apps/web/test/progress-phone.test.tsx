// @vitest-environment jsdom
// Owner, 12 Dec: on a phone the transcript and the prompt box come first, so the plan's progress is its one line (how many
// done, the bar, how many assumptions to check) until you open the steps. At a computer it is as before.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PHONE_QUERY } from "../src/lib/phone"

vi.mock("../src/store", async (orig) => ({ ...(await orig<typeof import("../src/store")>()), send: vi.fn(async () => ({ ok: false })) }))

function media(phone: boolean) {
  window.matchMedia = ((q: string) => ({ matches: q === PHONE_QUERY ? phone : false, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia
}
afterEach(cleanup)

const todos = [
  { content: "Write the test", status: "completed" as const },
  { content: "Fix the login page", status: "in_progress" as const },
  { content: "Run the gate", status: "pending" as const },
]
const assumptions = [{ id: "a1", text: "The API keeps its shape", at: "2026-12-12T10:00:00Z" }]

describe("the plan's progress on a phone (owner, 12 Dec)", () => {
  it("is one line until you open the steps, and still says what is left to check", async () => {
    media(true)
    const { ProgressCard } = await import("../src/components/ProgressCard")
    render(<ProgressCard todos={todos} assumptions={assumptions} />)
    expect(screen.getByText("1 of 3 done")).toBeTruthy()
    expect(screen.getByText("1 to check")).toBeTruthy()
    expect(screen.queryByText("Fix the login page")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Steps" }))
    expect(screen.getByText("Fix the login page")).toBeTruthy()
    expect(screen.getByText(/The API keeps its shape/)).toBeTruthy()
  })

  it("at a computer shows the steps as before, with nothing to open", async () => {
    media(false)
    const { ProgressCard } = await import("../src/components/ProgressCard")
    render(<ProgressCard todos={todos} assumptions={assumptions} />)
    expect(screen.getByText("Fix the login page")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Steps" })).toBeNull()
  })
})
