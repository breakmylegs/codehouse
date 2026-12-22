// @vitest-environment jsdom
// Persona round, 21 Dec (a screen reader user): Home names itself with a heading like every other page, kept off screen
// so the picture stays as the owner chose it.
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { Home } from "../src/surfaces/Home"

describe("Home", () => {
  it("has a heading 1 a screen reader announces, not shown on screen", () => {
    render(<Home />)
    const h = screen.getByRole("heading", { level: 1, name: "Home" })
    expect(h.className).toContain("sr-only")
  })
})
