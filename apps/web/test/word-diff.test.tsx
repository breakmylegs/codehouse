// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { EditDiff } from "../src/components/EditDiff"
import { editPairs, markDiff, patchLines } from "../src/lib/wordDiff"

afterEach(cleanup)

const changed = (parts: Array<{ text: string; changed: boolean }> | undefined) =>
  (parts ?? []).filter((p) => p.changed).map((p) => p.text.trim()).filter(Boolean)

describe("E-013: words that changed and lines that moved", () => {
  it("marks only the word that changed inside a changed line", () => {
    const m = markDiff([
      { kind: "removed", text: "const limit = retries * 2 // keep it short" },
      { kind: "added", text: "const limit = retries * 3 // keep it short" },
    ])
    expect(changed(m[0]!.parts)).toEqual(["2"])
    expect(changed(m[1]!.parts)).toEqual(["3"])
    expect(m.some((l) => l.moved)).toBe(false)
  })

  it("leaves a line rewritten beyond recognition as a whole line out and a whole line in", () => {
    const m = markDiff([
      { kind: "removed", text: "return items.filter(Boolean)" },
      { kind: "added", text: "throw new Error('no items were given')" },
    ])
    expect(m[0]!.parts).toBeUndefined()
    expect(m[1]!.parts).toBeUndefined()
  })

  it("marks a block that left one place and arrived in another as moved, on both sides", () => {
    const m = markDiff([
      { kind: "removed", text: "function helper(a: number) {" },
      { kind: "removed", text: "  return a * 2" },
      { kind: "same", text: "export function main() {" },
      { kind: "same", text: "  run()" },
      { kind: "same", text: "}" },
      { kind: "added", text: "  function helper(a: number) {" },
      { kind: "added", text: "    return a * 2" },
    ])
    expect(m.map((l) => !!l.moved)).toEqual([true, true, false, false, false, true, true])
  })

  it("never calls a short common line a move", () => {
    const m = markDiff([
      { kind: "removed", text: "}" },
      { kind: "same", text: "const x = makeTheThing()" },
      { kind: "added", text: "}" },
    ])
    expect(m.some((l) => l.moved)).toBe(false)
  })

  it("reads git's patch text, its headers left out and its hunk headings kept as they are", () => {
    const lines = patchLines(
      [
        "diff --git a/x.ts b/x.ts",
        "index 1..2 100644",
        "--- a/x.ts",
        "+++ b/x.ts",
        "@@ -1,2 +1,2 @@",
        " keep this line",
        "-const port = 8080",
        "+const port = 9090",
      ].join("\n"),
    )
    expect(lines.map((l) => [l.kind, l.head ?? false, l.mark])).toEqual([
      ["same", true, ""],
      ["same", false, " "],
      ["removed", false, "-"],
      ["added", false, "+"],
    ])
    expect(changed(lines[3]!.parts)).toEqual(["9090"])
  })

  it("finds the text an Edit or MultiEdit replaces, and nothing for other tools", () => {
    expect(editPairs("Edit", { file_path: "a", old_string: "x", new_string: "y" })).toEqual([{ oldText: "x", newText: "y" }])
    expect(editPairs("MultiEdit", { edits: [{ old_string: "a", new_string: "b" }, { old_string: 1 }] })).toEqual([{ oldText: "a", newText: "b" }])
    expect(editPairs("Bash", { command: "ls", old_string: "x", new_string: "y" })).toEqual([])
  })

  it("draws the changed word marked and a moved line labelled", () => {
    render(
      <EditDiff
        oldText={"let total = 1\nfunction tidyUp() {}\nkeep this line as it is\n"}
        newText={"let total = 2\nkeep this line as it is\nfunction tidyUp() {}\n"}
      />,
    )
    const box = screen.getByLabelText("Changes")
    const marks = [...box.querySelectorAll("mark.diff-word")].map((m) => m.textContent)
    expect(marks).toEqual(["1", "2"])
    expect(box.querySelectorAll(".diff-moved")).toHaveLength(2)
    expect(box.textContent).toContain("Moved here: ")
  })
})
