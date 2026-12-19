// @vitest-environment jsdom
// UX audit, 18 Dec (personas 20, 11): New session puts you in the start form's first field; All sessions does not.
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { forwardRef } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { askForNewSession } from "../src/lib/newSession"
import { Sessions } from "../src/surfaces/Sessions"

vi.mock("sonner", () => ({ toast: Object.assign(() => undefined, { error: () => undefined }), Toaster: () => null }))
vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })) }))
vi.mock("react-virtuoso", () => ({ Virtuoso: forwardRef(function V() { return <div /> }) }))

afterEach(cleanup)

describe("New session", () => {
  it("puts you in the start form when asked before the page opens", async () => {
    askForNewSession()
    render(<Sessions />)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /What should Claude do/ })))
  })

  it("leaves the focus alone when the page is opened as All sessions", async () => {
    render(<Sessions />)
    await new Promise((r) => setTimeout(r, 50))
    expect(document.activeElement).toBe(document.body)
  })

  it("puts you in the form when asked while the page is open", async () => {
    render(<Sessions />)
    askForNewSession()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /What should Claude do/ })))
  })
})
