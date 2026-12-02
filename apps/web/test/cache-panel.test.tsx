// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const report = vi.hoisted(() => ({
  turns: 4,
  share: 0.82,
  readTokens: 120_000,
  writeTokens: 30_000,
  inputTokens: 2_000,
  breaks: [{ at: "2026-12-02T10:15:00.000Z", cause: "idle", tokens: 28_000, usd: 0.1, idleMinutes: 9, words: "Nothing was sent for 9 minutes, longer than the cache keeps a prompt." }],
  breaksUsd: 0.1,
}))
vi.mock("../src/lib/api", () => ({ api: vi.fn(async () => ({ ok: true, status: 200, data: report })) }))

import { CachePanel, shareWords } from "../src/components/CachePanel"

afterEach(cleanup)

describe("E-019: the Prompt cache panel", () => {
  it("says the share, and each turn that broke the cache with its cause and cost", async () => {
    render(<CachePanel sessionId="s1" onClose={() => undefined} />)
    expect(await screen.findByText("82% of this session's input came from the prompt cache, over 4 turns.")).toBeTruthy()
    const panel = screen.getByRole("region", { name: "Prompt cache" })
    expect(panel.textContent).toContain("Turns that broke the cache, about $0.10 extra")
    expect(panel.textContent).toContain("Nothing was sent for 9 minutes")
    expect(panel.textContent).toContain("28,000 tokens written again, about $0.10.")
  })

  it("says nothing about a share before any turn", () => {
    expect(shareWords({ turns: 0, readTokens: 0, writeTokens: 0, inputTokens: 0, breaks: [] })).toMatch(/^No turn has finished yet/)
  })
})
