// @vitest-environment jsdom
// UX audit, 18 Dec (personas 19, 11): prompts shared as a file. Only a Codehouse prompts file is read, only titles and
// texts are taken, in the library's limits, and nothing is added before you have seen what is new.
import { describe, expect, it } from "vitest"
import { parsePromptFile } from "../src/surfaces/Prompts"

describe("reading a prompts file", () => {
  it("takes the titles and texts of a Codehouse prompts file", () => {
    const raw = JSON.stringify({
      kind: "codehouse-prompts",
      version: 1,
      prompts: [
        { title: " Review ", text: "Review {{file}} for bugs", id: "ignored", extra: true },
        { title: "", text: "no title" },
        { title: "Empty", text: "   " },
        { title: 3, text: "not text" },
        { title: "x".repeat(200), text: "long title" },
      ],
    })
    const got = parsePromptFile(raw)!
    expect(got[0]).toEqual({ title: "Review", text: "Review {{file}} for bugs" })
    expect(got).toHaveLength(2)
    expect(got[1]!.title).toHaveLength(80)
  })

  it("refuses anything else", () => {
    for (const raw of ["not json", "{}", JSON.stringify({ kind: "other", prompts: [] }), JSON.stringify({ kind: "codehouse-prompts", prompts: "x" })])
      expect(parsePromptFile(raw), raw).toBeUndefined()
  })
})
