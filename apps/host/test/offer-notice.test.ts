// O34: a chat's offer to its code session, summed up for notifications (the tray, the Mac, push channels): who offers
// it, to whom, its first line and why, each kept short; any other request gets nothing new.
import { describe, expect, it } from "vitest"
import { HANDOFF_TOOL, offerNotice } from "../src/about-session.js"
import { summarise } from "../src/push/codes.js"

const offer = { prompt: "\n  Add an index on users.email\nThen rerun the login tests.", why: "Login   scans every user." }

describe("O34: the notice of a chat's offer", () => {
  it("names the chat, the code session, the first line and why", () => {
    expect(offerNotice(HANDOFF_TOOL, offer, { title: "Why is login slow", about: { title: "shop" } })).toBe(
      'The chat "Why is login slow" offers a prompt to the code session "shop": "Add an index on users.email". Why: Login scans every user.',
    )
    expect(offerNotice(HANDOFF_TOOL, { prompt: "x".repeat(200) })).toBe(`An Ask about code chat offers a prompt to its code session: "${"x".repeat(87)}..."`)
    expect(offerNotice("Bash", { command: "ls" })).toBeUndefined()
  })

  it("is the push summary for one, redacted", () => {
    const view = { request: { kind: "permission", toolName: HANDOFF_TOOL, input: { prompt: "Use key sk-live-1", why: "test" } } } as never
    expect(summarise(view, (t) => t.replace("sk-live-1", "[REDACTED:secret-key]"))).toBe(
      'An Ask about code chat offers a prompt to its code session: "Use key [REDACTED:secret-key]". Why: test',
    )
  })
})
