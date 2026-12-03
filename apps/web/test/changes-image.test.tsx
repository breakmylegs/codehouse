// @vitest-environment jsdom
// E-038: a changed image in the Changes pane opens as images, not as a line that says "binary".
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return {
    ...actual,
    send: vi.fn(async (cmd: Record<string, unknown>) =>
      cmd.type === "changes"
        ? {
            ok: true,
            data: {
              checkpoints: [{ ref: "refs/x", createdAt: "2026-12-03T01:00:00Z", label: "start" }],
              since: { ref: "refs/x", createdAt: "2026-12-03T01:00:00Z", label: "start" },
              files: [{ path: "logo.png", change: "modified", added: 0, removed: 0, binary: true, diff: "Binary files differ" }],
            },
          }
        : cmd.type === "change_images"
          ? { ok: true, data: { path: "logo.png", before: "data:image/png;base64,AAAA", after: "data:image/png;base64,BBBB", beforeBytes: 3, afterBytes: 4 } }
          : { ok: true },
    ),
  }
})
const { ChangesPane } = await import("../src/components/ChangesPane")

afterEach(cleanup)

describe("E-038: an image in the Changes pane", () => {
  it("opens as the two images", async () => {
    render(<ChangesPane sessionId="s1" cwd="C:\\dev\\shop" />)
    const row = (await screen.findAllByRole("button", { expanded: false })).find((b) => b.textContent?.includes("logo.png"))!
    fireEvent.click(row)
    expect(await screen.findByRole("img", { name: "logo.png, as it was" })).toBeTruthy()
    expect(screen.queryByText("Binary files differ")).toBeNull()
  })
})
