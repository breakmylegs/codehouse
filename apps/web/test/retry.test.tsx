// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const reply = vi.hoisted(() => ({ data: { on: false } as Record<string, unknown> }))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async () => ({ ok: true, status: 200, data: reply.data })),
}))

import { RetryBanner, statusWords } from "../src/components/RetryBanner"
import { retryOf, retryWords } from "../src/lib/retry"
import { emptyTranscript, reduce } from "../src/lib/transcript"

afterEach(cleanup)

const retryMsg = (over: Record<string, unknown> = {}) => ({
  type: "system",
  subtype: "api_retry",
  attempt: 2,
  max_retries: 10,
  retry_delay_ms: 12_000,
  error_status: 529,
  error: "overloaded",
  uuid: "u",
  session_id: "s",
  ...over,
})

describe("E-016: a request Claude Code is trying again", () => {
  it("shows from the retry message until the session's next message of another kind", () => {
    let t = reduce(emptyTranscript(), retryMsg())
    expect(t.retry).toMatchObject({ attempt: 2, max: 10, delayMs: 12_000, status: 529, error: "overloaded" })
    t = reduce(t, { type: "system", subtype: "status" })
    expect(t.retry).toBeDefined()
    t = reduce(t, { type: "assistant", message: { content: [{ type: "text", text: "Here it is" }] } })
    expect(t.retry).toBeUndefined()
    expect(reduce(reduce(emptyTranscript(), retryMsg()), { type: "result", subtype: "success", result: "Done" }).retry).toBeUndefined()
  })

  it("says why and when the next try is, counting down", () => {
    const r = retryOf(retryMsg(), 1_000)
    expect(retryWords(r, 1_000)).toBe("Anthropic's service is overloaded. Claude Code is trying again in 12 seconds (retry 2 of 10).")
    expect(retryWords(r, 8_000)).toContain("in 5 seconds")
    expect(retryWords(r, 20_000)).toContain("trying again now")
  })

  it("names a connection with no answer, and an answer that never started, plainly", () => {
    expect(retryWords(retryOf(retryMsg({ error_status: null, error: "unknown" }), 0), 0)).toMatch(/^The connection to Anthropic's service failed\./)
    expect(retryWords(retryOf(retryMsg({ no_response: { waited_ms: 30_000, retry_wait_ms: 60_000 } }), 0), 0)).toMatch(
      /^Anthropic's service did not start answering within 30 seconds\./,
    )
  })

  it("adds what the status page says only when it is switched on", () => {
    expect(statusWords({ on: false })).toBeUndefined()
    expect(statusWords({ on: true, indicator: "major", description: "Elevated errors on Claude" })).toBe(
      "The status page reports a major incident: Elevated errors on Claude.",
    )
    expect(statusWords({ on: true, indicator: "none" })).toMatch(/no incident/)
  })

  it("draws the banner, with the status page's words when it answers", async () => {
    reply.data = { on: true, indicator: "minor", description: "Slow responses" }
    render(<RetryBanner retry={retryOf(retryMsg())} />)
    const banner = screen.getByRole("status")
    expect(banner.textContent).toContain("Anthropic's service is overloaded")
    await waitFor(() => expect(banner.textContent).toContain("The status page reports a minor incident: Slow responses."))
    cleanup()
    render(<RetryBanner retry={undefined} />)
    expect(screen.queryByTestId("retry-banner")).toBeNull()
  })
})
