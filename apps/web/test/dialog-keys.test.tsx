// @vitest-environment jsdom
// Review, 19 Dec (Windows 4, 5 and 8): a dialog takes focus when it opens, keeps Tab inside, closes on Esc, and gives
// focus back to where it was.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { GoalDialog } from "../src/components/GoalDialog"
import { LeaseDialog } from "../src/components/LeaseDialog"

afterEach(cleanup)

describe("a dialog and the keyboard", () => {
  it("takes focus, keeps Tab inside, closes on Esc and gives focus back", () => {
    const opener = document.createElement("button")
    document.body.append(opener)
    opener.focus()
    const onClose = vi.fn()
    const { unmount } = render(<GoalDialog current={undefined} extreme={false} onSave={() => undefined} onClose={onClose} />)
    const dialog = screen.getByRole("dialog", { name: "Set a goal" })
    const field = screen.getByRole("textbox")
    expect(document.activeElement).toBe(field)
    // Tab from the last control comes round to the first, and Shift+Tab from the first to the last.
    const cancel = screen.getByRole("button", { name: "Cancel" })
    cancel.focus()
    fireEvent.keyDown(dialog, { key: "Tab" })
    expect(document.activeElement).toBe(field)
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true })
    expect(document.activeElement).toBe(cancel)
    fireEvent.keyDown(dialog, { key: "Escape" })
    expect(onClose).toHaveBeenCalledTimes(1)
    unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it("puts focus in the lease's paths first", () => {
    render(<LeaseDialog current={undefined} onSave={() => undefined} onClose={() => undefined} />)
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /Paths/ }))
  })
})
