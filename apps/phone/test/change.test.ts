import { describe, expect, it } from "vitest"
import { changesOf } from "../src/Change"

describe("E-015: which requests the phone draws as a change", () => {
  it("draws an Edit, a MultiEdit and a Write, and leaves everything else as its input", () => {
    expect(changesOf("Edit", { old_string: "a", new_string: "b" })).toEqual([{ oldText: "a", newText: "b" }])
    expect(changesOf("MultiEdit", { edits: [{ old_string: "a", new_string: "b" }, { old_string: "c", new_string: "d" }] })).toHaveLength(2)
    expect(changesOf("Write", { file_path: "x", content: "new file\n" })).toEqual([{ oldText: "", newText: "new file\n" }])
    expect(changesOf("Write", { file_path: "x" })).toBeUndefined()
    expect(changesOf("Bash", { command: "ls" })).toBeUndefined()
    expect(changesOf("Edit", { old_string: 1 })).toBeUndefined()
  })
})
