// @vitest-environment jsdom
// Owner, 30 Nov (ADR 0047): a notification channel may approve any risk, Severe included, when its own limit says so.
// A new set-up starts at "Any risk, including Severe"; a limit saved before stays as it was, with the new choice there.
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PushPanel } from "../src/components/PushPanel"
import { SlackPanel } from "../src/components/SlackPanel"

let saved: number | undefined
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string) =>
    url === "/api/push"
      ? {
          ok: true,
          status: 200,
          data: {
            ntfy: { enabled: false, listening: false, sent: 0, ...(saved !== undefined ? { maxRisk: saved } : {}) },
            slack: { enabled: false, connected: false, hasTokens: false, sent: 0, ...(saved !== undefined ? { maxRisk: saved } : {}) },
          },
        }
      : { ok: true, status: 200, data: {} },
  ),
}))
afterEach(cleanup)

// ntfy calls it "Approve from a notification", Slack "Approve from Slack".
const limit = async () => (await screen.findByLabelText(/^Approve from (a notification|Slack)/)) as HTMLSelectElement

describe("approving from a notification (ADR 0047)", () => {
  for (const [name, Panel] of [
    ["ntfy", PushPanel],
    ["Slack", SlackPanel],
  ] as const) {
    it(`starts a new ${name} set-up at any risk, Severe included, and keeps a saved limit`, async () => {
      saved = undefined
      const { unmount } = render(<Panel />)
      const fresh = await limit()
      expect(fresh.value).toBe("100")
      expect([...fresh.options].map((o) => o.text)).toContain("Any risk, including Severe")
      unmount()
      saved = 69
      render(<Panel />)
      const kept = await limit()
      await vi.waitFor(() => expect(kept.value).toBe("69"))
      expect([...kept.options].map((o) => o.text)).toContain("Any risk, including Severe")
    })
  }
})
