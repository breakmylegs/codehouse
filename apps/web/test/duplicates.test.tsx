// @vitest-environment jsdom
// E-030: work done twice for nothing, what it cost, and a CLAUDE.md line that would save it.
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { DuplicatesPanel } from "../src/components/DuplicatesPanel"
import { duplicates } from "../src/lib/duplicates"
import type { Item } from "../src/lib/transcript"
import { useStore } from "../src/store"

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
afterEach(cleanup)

let n = 0
const tool = (name: string, input: Record<string, unknown>, text = "x".repeat(400), isError = false): Item => ({
  id: `t${++n}`,
  kind: "tool",
  toolUseId: `tu${n}`,
  name,
  input,
  result: { text, isError },
})

describe("E-030: duplicate work", () => {
  it("finds a file read again unchanged, the same search again, and the tests run again with nothing changed", () => {
    const d = duplicates([
      tool("Read", { file_path: "C:\\p\\src\\app.ts" }),
      tool("Grep", { pattern: "TODO" }),
      tool("Bash", { command: "npm test" }),
      tool("Read", { file_path: "C:/p/src/app.ts" }),
      tool("Grep", { pattern: "TODO" }),
      tool("Bash", { command: "npm test" }),
    ])
    expect(d.repeats.map((r) => [r.kind, r.what, r.times, r.tokens])).toEqual([
      ["read", "Read app.ts", 1, 100],
      ["search", "Grep TODO", 1, 100],
      ["tests", "npm test", 1, 100],
    ])
    expect(d.tokens).toBe(300)
    expect(d.suggestions).toHaveLength(3)
  })

  it("does not count work done again after a change, a failure, or another command", () => {
    const d = duplicates([
      tool("Read", { file_path: "a.ts" }),
      tool("Edit", { file_path: "a.ts", old_string: "1", new_string: "2" }),
      tool("Read", { file_path: "a.ts" }),
      tool("Bash", { command: "npm test" }),
      tool("Write", { file_path: "b.ts", content: "x" }),
      tool("Bash", { command: "npm test" }),
      tool("Grep", { pattern: "x" }),
      tool("Read", { file_path: "d.ts" }),
      tool("Bash", { command: "git checkout other" }),
      tool("Grep", { pattern: "x" }),
      tool("Read", { file_path: "d.ts" }),
      tool("Read", { file_path: "c.ts", offset: 1 }),
      tool("Read", { file_path: "c.ts", offset: 200 }),
      tool("Bash", { command: "npm test" }, "boom", true),
      tool("Bash", { command: "npm test" }),
    ])
    expect(d.repeats).toEqual([])
  })

  it("shows what was done twice and the lines for CLAUDE.md", () => {
    useStore.setState({ transcripts: { s1: { items: [tool("Read", { file_path: "a.ts" }), tool("Read", { file_path: "a.ts" })], todos: [], seq: 2 } } } as never)
    render(<DuplicatesPanel sessionId="s1" onClose={() => undefined} />)
    const panel = screen.getByRole("region", { name: "Duplicate work" })
    expect(panel.textContent).toContain("Read a.ts: read again unchanged once, about 100 tokens")
    expect(panel.textContent).toContain("- Keep what you have read of a file in mind: read it again only after it has changed.")
  })
})
