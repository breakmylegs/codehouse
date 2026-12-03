// @vitest-environment jsdom
// E-038: a changed image as images: side by side, a swipe and an overlay, with sizes.
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"

const asked = vi.hoisted(() => [] as unknown[])
vi.mock("../src/store", async (orig) => ({
  ...(await orig<typeof import("../src/store")>()),
  send: vi.fn(async (c: unknown) => {
    asked.push(c)
    return { ok: true, data: { path: "logo.png", before: "data:image/png;base64,AAAA", after: "data:image/png;base64,BBBB", beforeBytes: 3, afterBytes: 2048 } }
  }),
}))
const { ImageDiff, isImage } = await import("../src/components/ImageDiff")

afterEach(cleanup)

describe("E-038: the image diff", () => {
  it("shows before and after side by side with sizes, and a swipe and an overlay", async () => {
    render(<ImageDiff sessionId="s1" at="refs/gatehouse/cp/1" path="logo.png" />)
    expect(await screen.findByRole("img", { name: "logo.png, as it was" })).toHaveProperty("src", "data:image/png;base64,AAAA")
    expect(screen.getByRole("img", { name: "logo.png, as it is now" })).toBeTruthy()
    expect(screen.getByText(/Before: 3 bytes/)).toBeTruthy()
    expect(screen.getByText(/After: 2\.0 KB/)).toBeTruthy()
    expect(asked).toEqual([{ type: "change_images", sessionId: "s1", ref: "refs/gatehouse/cp/1", path: "logo.png" }])
    await userEvent.click(screen.getByRole("radio", { name: "Swipe" }))
    const top = screen.getByRole("img", { name: "logo.png, as it is now" })
    expect(top.style.clipPath).toBe("inset(0 0 0 50%)")
    await userEvent.click(screen.getByRole("radio", { name: "Overlay" }))
    expect(screen.getByRole("img", { name: "logo.png, as it is now" }).style.opacity).toBe("0.5")
    expect([isImage("a/b.SVG"), isImage("x.jpg"), isImage("x.txt")]).toEqual([true, true, false])
  })
})
