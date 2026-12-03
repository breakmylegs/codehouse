import { describe, expect, it } from "vitest"
import { CompanionHandlers, SUGGEST_TOOLS } from "../src/handlers.js"

const base = { sessionId: "s", cwd: "/p", host: { notify: async () => true }, policy: () => undefined }

describe("E-031: suggest_task", () => {
  it("passes a side task to the Host, redacted, and says it starts nothing", async () => {
    const got: unknown[] = []
    const h = new CompanionHandlers({
      ...base,
      redact: <T,>(v: T) => (typeof v === "string" ? (v.replace("sk-ant-secret", "[redacted]") as T) : v),
      suggestions: { suggest: async (s) => (got.push(s), { text: "Suggested." }) },
    })
    expect(await h.suggestTask({ title: "Add a test\nfor empty carts", prompt: "Write a test, key sk-ant-secret", why: "it is missing" })).toEqual({ text: "Suggested." })
    expect(got).toEqual([{ title: "Add a test for empty carts", prompt: "Write a test, key [redacted]", why: "it is missing" }])
    expect(SUGGEST_TOOLS[0]?.description).toMatch(/does not start anything/)
  })

  it("refuses a task with no title or prompt, and says so where suggestions are not kept", async () => {
    const h = new CompanionHandlers({ ...base, redact: (v) => v, suggestions: { suggest: async () => ({ text: "Suggested." }) } })
    expect(await h.suggestTask({ title: " ", prompt: "x" })).toMatchObject({ isError: true })
    expect(await h.suggestTask({ title: "x" })).toMatchObject({ isError: true })
    const none = new CompanionHandlers({ ...base, redact: (v) => v })
    expect(await none.suggestTask({ title: "x", prompt: "y" })).toMatchObject({ isError: true, text: expect.stringContaining("not kept") })
  })
})
