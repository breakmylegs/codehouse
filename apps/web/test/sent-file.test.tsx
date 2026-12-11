// @vitest-environment jsdom
// Owner, 11 Dec: a large paste is sent as a text file and shown as its tile, "which is great. But I want to be able to
// click it to see the text if I want to then re-read what was sent." The tile opens the file, read only.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { api } from "../src/lib/api"
import { ItemView } from "../src/surfaces/Workspace"

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }), Toaster: () => null }))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string) =>
    url.includes("pasted-text.txt")
      ? { ok: true, status: 200, data: { kind: "text", text: "line one\nline two of what I pasted", size: 34, truncated: false } }
      : url.includes("photo.bin")
        ? { ok: true, status: 200, data: { kind: "binary", size: 9 } }
        : { ok: false, status: 404, error: "That file is no longer there" },
  ),
}))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

afterEach(() => {
  cleanup()
  vi.mocked(api).mockClear()
})

const sent = (text: string) => render(<ItemView sessionId="s1" item={{ id: "u1", kind: "user", text }} />)

describe("a file you sent opens to be read again (owner, 11 Dec)", () => {
  it("shows a paste you sent, read only, from the session's folder, and closes", async () => {
    sent("Have a look\n\n@.codehouse/attachments/ab12-pasted-text.txt")
    fireEvent.click(within(screen.getByRole("group", { name: "Files you sent" })).getByRole("button", { name: /^Show .*pasted-text\.txt$/ }))
    const dialog = await screen.findByRole("dialog", { name: "Pasted text you sent" })
    expect(await within(dialog).findByText(/line two of what I pasted/)).toBeTruthy()
    expect(api).toHaveBeenCalledWith("GET", "/api/files/read?session=s1&path=.codehouse%2Fattachments%2Fab12-pasted-text.txt")
    // Read only: nothing to type in, and nothing saved.
    expect(within(dialog).queryByRole("textbox")).toBeNull()
    expect(within(dialog).queryByRole("button", { name: "Save" })).toBeNull()
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }))
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("says so when the file is gone or is not text", async () => {
    sent("@.codehouse/attachments/zz-notes.txt @.codehouse/attachments/yy-photo.bin")
    const files = within(screen.getByRole("group", { name: "Files you sent" }))
    fireEvent.click(files.getByRole("button", { name: /notes\.txt$/ }))
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "That file is no longer there")
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    fireEvent.click(files.getByRole("button", { name: /photo\.bin$/ }))
    expect(await screen.findByText("This file is not text, so it cannot be shown here.")).toBeTruthy()
  })
})
