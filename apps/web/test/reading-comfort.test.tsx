// @vitest-environment jsdom
// E-050: reading comfort: spacing (up to WCAG 1.4.12's text spacing) and a reading font from the system's own fonts,
// kept in the window, read tolerantly, and put on the page for conversations and diffs.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { applyAppearance, DEFAULT_APPEARANCE, readAppearance, READING_FONTS, saveAppearance } from "../src/lib/appearance"

beforeEach(() => {
  localStorage.clear()
  applyAppearance(DEFAULT_APPEARANCE)
})
afterEach(cleanup)

describe("E-050: reading comfort", () => {
  it("is usual unless chosen, and an unknown value read back is the usual one", () => {
    expect(readAppearance()).toMatchObject({ spacing: "usual", readingFont: "" })
    localStorage.setItem("gatehouse.appearance", JSON.stringify({ spacing: "huge", readingFont: "Papyrus" }))
    expect(readAppearance()).toMatchObject({ spacing: "usual", readingFont: "" })
  })

  it("puts the spacing and the font on the page, and takes them off again", () => {
    const root = document.documentElement
    saveAppearance({ ...DEFAULT_APPEARANCE, spacing: "wcag", readingFont: "verdana" })
    expect(root.dataset.spacing).toBe("wcag")
    expect(root.style.getPropertyValue("--font-reading")).toBe(READING_FONTS.verdana)
    expect(readAppearance()).toMatchObject({ spacing: "wcag", readingFont: "verdana" })
    saveAppearance(DEFAULT_APPEARANCE)
    expect(root.dataset.spacing).toBeUndefined()
    expect(root.style.getPropertyValue("--font-reading")).toBe("")
  })

  it("is chosen in Settings, beside the text size", async () => {
    const { AppearancePanel } = await import("../src/components/SettingsPanels")
    render(<AppearancePanel />)
    fireEvent.change(screen.getByLabelText("Reading spacing"), { target: { value: "relaxed" } })
    fireEvent.change(screen.getByLabelText("Reading font"), { target: { value: "georgia" } })
    expect(readAppearance()).toMatchObject({ spacing: "relaxed", readingFont: "georgia" })
    expect(document.documentElement.dataset.spacing).toBe("relaxed")
  })
})
