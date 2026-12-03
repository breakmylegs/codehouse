import { describe, expect, it } from "vitest"
import { CompanionHandlers, SCRATCHPAD_TOOLS } from "../src/handlers.js"

const base = { sessionId: "s", cwd: "/p", host: { notify: async () => true }, policy: () => undefined }

describe("E-034: the project note tools", () => {
  it("read the notes, and add one redacted", async () => {
    const added: string[] = []
    const h = new CompanionHandlers({
      ...base,
      redact: <T,>(v: T) => (typeof v === "string" ? (v.replace("sk-ant-x", "[redacted]") as T) : v),
      scratchpad: { read: async () => ({ text: "- a note" }), note: async (t) => (added.push(t), { text: "Added to the project's notes." }) },
    })
    expect(await h.readProjectNotes()).toEqual({ text: "- a note" })
    expect(await h.addProjectNote({ text: "  key sk-ant-x  " })).toEqual({ text: "Added to the project's notes." })
    expect(added).toEqual(["key [redacted]"])
    expect(SCRATCHPAD_TOOLS.find((t) => t.name === "add_project_note")?.description).toMatch(/Never a secret/)
  })

  it("refuse an empty note, and say so where there are no notes", async () => {
    const none = new CompanionHandlers({ ...base, redact: (v) => v })
    expect(await none.readProjectNotes()).toMatchObject({ isError: true })
    const h = new CompanionHandlers({ ...base, redact: (v) => v, scratchpad: { read: async () => ({ text: "" }), note: async () => ({ text: "x" }) } })
    expect(await h.addProjectNote({ text: "  " })).toMatchObject({ isError: true })
  })
})
