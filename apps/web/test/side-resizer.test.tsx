// @vitest-environment jsdom
// Owner, 18 Dec: "I cant expand the pane to give me more room to see the content". A session's side panel can be made
// wider and narrower from its left edge, by the keyboard too, within limits, and the width is kept.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { setSideWidth, SIDE_DEFAULT, SIDE_MAX, SIDE_MIN, SideResizer, useSideWidth } from "../src/components/SideResizer"

function Panel() {
  const w = useSideWidth()
  return (
    <div className="pane-body" data-testid="body" style={{ ["--side-w" as string]: `${w}px` }}>
      <aside>
        <SideResizer label="Ask" />
      </aside>
    </div>
  )
}

afterEach(() => {
  cleanup()
  setSideWidth(SIDE_DEFAULT)
  localStorage.clear()
})

describe("the side panel's width", () => {
  it("grows with Left, shrinks with Right, goes back with Home, and is kept", () => {
    render(<Panel />)
    const edge = screen.getByRole("separator", { name: "Width of Ask" })
    expect(edge.getAttribute("aria-valuenow")).toBe(String(SIDE_DEFAULT))
    fireEvent.keyDown(edge, { key: "ArrowLeft" })
    fireEvent.keyDown(edge, { key: "ArrowLeft" })
    expect(Number(edge.getAttribute("aria-valuenow"))).toBe(SIDE_DEFAULT + 48)
    expect(screen.getByTestId("body").style.getPropertyValue("--side-w")).toBe(`${SIDE_DEFAULT + 48}px`)
    expect(localStorage.getItem("gatehouse.sidePanelWidth")).toBe(String(SIDE_DEFAULT + 48))
    fireEvent.keyDown(edge, { key: "ArrowRight" })
    expect(Number(edge.getAttribute("aria-valuenow"))).toBe(SIDE_DEFAULT + 24)
    fireEvent.keyDown(edge, { key: "Home" })
    expect(Number(edge.getAttribute("aria-valuenow"))).toBe(SIDE_DEFAULT)
    expect(localStorage.getItem("gatehouse.sidePanelWidth")).toBeNull()
  })

  it("stays within its limits", () => {
    setSideWidth(5)
    render(<Panel />)
    const edge = screen.getByRole("separator", { name: "Width of Ask" })
    expect(Number(edge.getAttribute("aria-valuenow"))).toBe(SIDE_MIN)
    act(() => setSideWidth(99_999))
    expect(Number(edge.getAttribute("aria-valuenow"))).toBe(SIDE_MAX)
  })
})
