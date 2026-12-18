// @vitest-environment jsdom
// UX audit, 18 Dec (personas 5, 11): "?" opens the keyboard shortcuts, as in most apps, but never while you type.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { ShortcutSheet } from "../src/components/ShortcutSheet"

afterEach(cleanup)

describe("the shortcut sheet", () => {
  it("opens with ? when you are not typing", () => {
    render(<ShortcutSheet />)
    expect(screen.queryByRole("dialog")).toBeNull()
    fireEvent.keyDown(window, { key: "?" })
    expect(screen.getByRole("dialog")).toBeTruthy()
  })

  it("leaves ? alone in a text box", () => {
    render(
      <>
        <input aria-label="Prompt" />
        <ShortcutSheet />
      </>,
    )
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Prompt" }), { key: "?" })
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})
