// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const reply = vi.hoisted(() => ({ findings: [] as unknown[], calls: 0 }))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async () => {
    reply.calls++
    return { ok: true, status: 200, data: { findings: reply.findings } }
  }),
}))

import { PolicyLint } from "../src/components/PolicyLint"

afterEach(cleanup)

describe("E-021: the rule check on the Policy page", () => {
  it("lists what does nothing by kind, with the fix, and checks again when the rules change", async () => {
    reply.findings = [
      { kind: "never-decides", ruleId: "push-ok", section: "allow", by: "no-push", message: "allow rule push-ok never decides anything: the deny rule no-push matches every call it does, and deny comes first.", fix: "Remove push-ok, or narrow no-push if it should not cover these calls." },
      { kind: "unused", ruleId: "idle", section: "allow", message: "allow rule idle matched nothing in the last 90 days.", fix: "Remove idle if you no longer need it: that only makes Codehouse ask more." },
    ]
    const { rerender } = render(<PolicyLint hash="h1" />)
    const box = await screen.findByRole("region", { name: "Rule check" })
    expect(box.textContent).toContain("Rule check: 2 rules do nothing as written")
    expect(box.textContent).toContain("Never decides anything")
    expect(box.textContent).toContain("Unused for 90 days")
    expect(box.textContent).toContain("Remove push-ok")
    const before = reply.calls
    reply.findings = []
    rerender(<PolicyLint hash="h2" />)
    expect(await screen.findByText("Rule check: every rule can decide something.")).toBeTruthy()
    expect(reply.calls).toBe(before + 1)
  })
})
