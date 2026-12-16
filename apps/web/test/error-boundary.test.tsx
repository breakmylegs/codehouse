// @vitest-environment jsdom
// The crash screen keeps what a bug report needs (owner, 16 Dec: "l is not a function" after Ask, with no way to see
// where): which component and where in the code, to read and copy, with addresses' queries taken out first.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { crashDetails, ErrorBoundary } from "../src/components/ErrorBoundary"

afterEach(cleanup)

function Broken(): never {
  throw new TypeError("l is not a function")
}

describe("the crash screen", () => {
  it("shows the error, which component broke, and copies the details", async () => {
    const writeText = vi.fn(async () => undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    )
    expect(screen.getByRole("heading", { name: "This screen stopped working" })).toBeTruthy()
    const pre = screen.getByText(/Where \(components\):/)
    expect(pre.textContent).toMatch(/Error: l is not a function/)
    expect(pre.textContent).toMatch(/Broken/)
    fireEvent.click(screen.getByRole("button", { name: "Copy details" }))
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("at Broken")))
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy()
  })

  it("takes the query out of every address, where a launch token could be", () => {
    const e = new Error("boom")
    e.stack = "Error: boom\n    at A5 (http://127.0.0.1:4580/assets/index-6A.js?token=secret123:12:34)\n    at http://127.0.0.1:4580/#t=abc"
    const d = crashDetails(e, "\n    at A5\n    at O5 (http://127.0.0.1:4580/?session=s1)")
    expect(d).not.toMatch(/secret123|t=abc|session=s1/)
    expect(d).toMatch(/at A5 \(http:\/\/127\.0\.0\.1:4580\/assets\/index-6A\.js/)
    expect(d).toMatch(/at O5/)
  })
})
