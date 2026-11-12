// @vitest-environment jsdom
// D-091, narrated diffs: each change's accessible text comes in a fixed order (place, file, kind, lines, risk), and
// Alt+Down and Alt+Up move between the changes.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { moveBetween, narrate } from "../src/lib/narrate"

afterEach(cleanup)

const files = [
  { path: "src/cart.ts", change: "modified" as const, added: 12, removed: 3 },
  { path: "src/new.ts", change: "added" as const, added: 1, removed: 0 },
  { path: "logo.png", change: "deleted" as const, added: 0, removed: 0, binary: true },
]

describe("narrated diffs (D-091)", () => {
  it("says each change in a fixed order: place, file, kind, lines, risk", () => {
    expect(files.map((f, i) => narrate(f, i, files.length, i === 0 ? [{ severity: "Severe" }, { severity: "High" }] : []))).toEqual([
      "Change 1 of 3: src/cart.ts, changed, 12 lines added, 3 removed, risk Severe, 1 finding",
      "Change 2 of 3: src/new.ts, added, 1 line added, 0 removed, no findings",
      "Change 3 of 3: logo.png, deleted, a binary file, no findings",
    ])
  })

  it("moves between the changes with Alt+Down and Alt+Up, in that order", () => {
    render(
      <ul aria-label="Changed files" onKeyDown={moveBetween}>
        {files.map((f, i) => (
          <li key={f.path}>
            <button type="button" data-narrated="" aria-label={narrate(f, i, files.length, [])}>
              {f.path}
            </button>
          </li>
        ))}
      </ul>,
    )
    const buttons = screen.getAllByRole("button")
    expect(buttons.map((b) => b.getAttribute("aria-label")?.split(":")[0])).toEqual(["Change 1 of 3", "Change 2 of 3", "Change 3 of 3"])
    buttons[0]!.focus()
    fireEvent.keyDown(buttons[0]!, { key: "ArrowDown", altKey: true })
    expect(document.activeElement).toBe(buttons[1])
    fireEvent.keyDown(buttons[1]!, { key: "ArrowDown", altKey: true })
    expect(document.activeElement).toBe(buttons[2])
    fireEvent.keyDown(buttons[2]!, { key: "ArrowUp", altKey: true })
    expect(document.activeElement).toBe(buttons[1])
    // Without Alt, the keys are left alone.
    fireEvent.keyDown(buttons[1]!, { key: "ArrowDown" })
    expect(document.activeElement).toBe(buttons[1])
  })
})
