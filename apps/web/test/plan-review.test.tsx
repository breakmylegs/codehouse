// @vitest-environment jsdom
// E-005 (30 Nov; ADR 0039): reviewing a plan. Notes on parts of it go back as one Keep planning message (a deny with
// a message), a revised plan shows what changed since the session's last one, and writing a note never decides the
// plan by the card's keys.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PlanReview } from "../src/components/PlanReview"
import { lineDiff, planFeedback, seePlan } from "../src/lib/planReview"

afterEach(() => {
  cleanup()
  sessionStorage.clear()
})

function Harness({ plan, onKeep, onCardKey, id = "r1" }: { plan: string; onKeep: (m: string) => Promise<boolean>; onCardKey?: () => void; id?: string }) {
  const box = useRef<HTMLPreElement>(null)
  return (
    <div onKeyDown={onCardKey}>
      <p data-testid="outside">Words outside the plan</p>
      <pre ref={box} data-testid="plan">
        {plan}
      </pre>
      <PlanReview plan={plan} sessionId="s1" requestId={id} planRef={box} disabled={false} onKeepPlanning={onKeep} />
    </div>
  )
}

/** Selects the first occurrence of some text inside the plan, as a person dragging over it would. */
function select(text: string, where = "plan") {
  const node = screen.getByTestId(where).firstChild!
  const at = node.textContent!.indexOf(text)
  const range = document.createRange()
  range.setStart(node, at)
  range.setEnd(node, at + text.length)
  const s = document.getSelection()!
  s.removeAllRanges()
  s.addRange(range)
  fireEvent(document, new Event("selectionchange"))
}

describe("reviewing a plan (E-005)", () => {
  it("sends notes on parts of the plan, and an overall note, as one Keep planning message", () => {
    expect(planFeedback([], " ")).toBe("")
    const m = planFeedback(
      [
        { kind: "comment", quote: "Add a cache", text: "Which one?" },
        { kind: "comment", quote: "Ignored", text: " " },
        { kind: "remove", quote: "Rewrite  the\nparser", text: "" },
        { kind: "replace", quote: "Use npm", text: "Use pnpm" },
      ],
      "Smaller steps.",
    )
    expect(m).toMatch(/^Keep planning: revise the plan/)
    expect(m).toContain('1. On "Add a cache": Which one?')
    expect(m).toContain('2. Remove "Rewrite the parser".')
    expect(m).toContain('3. Replace "Use npm" with: Use pnpm')
    expect(m).not.toContain("Ignored")
    expect(m).toMatch(/Overall:\nSmaller steps\.$/)
  })

  it("shows what changed since the session's last plan, and nothing for the first", () => {
    expect(lineDiff("a\nb\nc", "a\nc\nd")).toEqual([
      { kind: "same", text: "a" },
      { kind: "removed", text: "b" },
      { kind: "same", text: "c" },
      { kind: "added", text: "d" },
    ])
    expect(seePlan("s", "r1", "one")).toBeUndefined()
    expect(seePlan("s", "r2", "two")).toBe("one")
    // The same card drawn again still compares with the plan before it, not with itself.
    expect(seePlan("s", "r2", "two")).toBe("one")
    expect(seePlan("other", "r3", "x")).toBeUndefined()
  })

  it("notes a selection inside the plan and sends it; its keys never reach the card", async () => {
    const onKeep = vi.fn(async () => true)
    const onCardKey = vi.fn()
    render(<Harness plan={"1. Read the code\n2. Delete the tests\n3. Ship it"} onKeep={onKeep} onCardKey={onCardKey} />)
    fireEvent.click(screen.getByRole("button", { name: "Add notes to the plan" }))
    expect(screen.getByRole("button", { name: "Comment" })).toBeDisabled()
    // Only the plan can be noted.
    select("outside", "outside")
    expect(screen.getByRole("button", { name: "Comment" })).toBeDisabled()
    select("Delete the tests")
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))
    select("Ship it")
    fireEvent.click(screen.getByRole("button", { name: "Comment" }))
    const comment = screen.getByLabelText("Your comment, note 2")
    fireEvent.change(comment, { target: { value: "Only after review." } })
    fireEvent.keyDown(comment, { key: "Enter", ctrlKey: true })
    fireEvent.keyDown(comment, { key: "Escape" })
    expect(onCardKey).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Add notes to the plan" }))
    fireEvent.click(screen.getByRole("button", { name: "Keep planning" }))
    expect(onKeep).toHaveBeenCalledTimes(1)
    const sent = (onKeep.mock.calls[0] as unknown as [string])[0]
    expect(sent).toContain('1. Remove "Delete the tests".')
    expect(sent).toContain('2. On "Ship it": Only after review.')
  })

  it("draws the changes for a revised plan", () => {
    const keep = async () => true
    const first = render(<Harness plan={"1. A\n2. B"} onKeep={keep} id="p1" />)
    expect(screen.queryByText(/What changed since the last plan/)).toBeNull()
    first.unmount()
    render(<Harness plan={"1. A\n2. C"} onKeep={keep} id="p2" />)
    expect(screen.getByText(/What changed since the last plan \(2 lines\)/)).toBeTruthy()
    expect(screen.getByLabelText("Changes since the last plan").textContent).toContain("+ 2. C")
  })
})
