// @vitest-environment jsdom
// E-009 (30 Nov; ADR 0043): a secret in what you were sending holds it, says what kind, and lets you take it out, send
// it as it is, or keep editing. A Host that cannot check never blocks sending.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { SecretPasteGuard } from "../src/components/SecretPasteGuard"
import { checkSecrets, kindsText } from "../src/lib/promptSecrets"

let reply: { ok: boolean; status: number; data?: unknown } = { ok: false, status: 404 }
const asked: unknown[] = []
vi.mock("../src/lib/api", () => ({ api: vi.fn(async (_m: string, _u: string, body: unknown) => (asked.push(body), reply)) }))
afterEach(cleanup)

describe("the secret paste guard (E-009)", () => {
  it("holds only what the Host finds a secret in, and never blocks when it cannot check", async () => {
    expect(await checkSecrets(["", " "])).toBeUndefined()
    expect(asked).toEqual([])
    reply = { ok: false, status: 404 }
    expect(await checkSecrets(["key AKIA..."])).toBeUndefined()
    reply = { ok: true, status: 200, data: { results: [{ kinds: [], cleaned: "hi", cleanedHolds: false }] } }
    expect(await checkSecrets(["hi"])).toBeUndefined()
    reply = {
      ok: true,
      status: 200,
      data: {
        results: [
          { kinds: ["an AWS access key"], cleaned: "key [REDACTED]", cleanedHolds: false },
          { kinds: ["a GitHub token", "an AWS access key"], cleaned: "t [REDACTED]", cleanedHolds: true },
        ],
      },
    }
    expect(await checkSecrets(["key A", "t g"])).toEqual({ kinds: ["an AWS access key", "a GitHub token"], cleaned: ["key [REDACTED]", "t [REDACTED]"], canClean: false })
    expect(kindsText(["a", "b", "c"])).toBe("a, b and c")
  })

  it("says what it found and offers the three choices", () => {
    const onClean = vi.fn()
    const onSendAnyway = vi.fn()
    const onEdit = vi.fn()
    const { rerender } = render(<SecretPasteGuard hold={{ kinds: ["an AWS access key"], cleaned: ["x"], canClean: true }} onClean={onClean} onSendAnyway={onSendAnyway} onEdit={onEdit} />)
    expect(screen.getByRole("alert").textContent).toContain("This looks like it holds an AWS access key. Nothing was sent.")
    fireEvent.click(screen.getByRole("button", { name: "Take them out" }))
    fireEvent.click(screen.getByRole("button", { name: "Send as it is" }))
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }))
    expect([onClean, onSendAnyway, onEdit].map((f) => f.mock.calls.length)).toEqual([1, 1, 1])
    rerender(<SecretPasteGuard hold={{ kinds: ["a private key"], cleaned: ["x"], canClean: false }} onClean={onClean} onSendAnyway={onSendAnyway} onEdit={onEdit} />)
    expect(screen.queryByRole("button", { name: "Take them out" })).toBeNull()
  })
})
