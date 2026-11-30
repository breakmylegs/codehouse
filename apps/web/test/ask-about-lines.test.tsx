// @vitest-environment jsdom
// Ask about these lines: the lines selected in the file view, or the file, as an @ mention in the session's prompt box,
// which writes it out as "(lines 10 to 20)" when you send; nothing is sent by itself.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} }
Range.prototype.getClientRects = () => [] as unknown as DOMRectList
Range.prototype.getBoundingClientRect = () => rect as DOMRect

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string) =>
    url.startsWith("/api/files/read")
      ? { ok: true, status: 200, data: { kind: "text", text: "one\ntwo\nthree\nfour\n", size: 19, truncated: false, hash: "h1" } }
      : { ok: false, status: 404, error: "no route" },
  ),
}))
const { Viewer, askAbout } = await import("../src/components/FilesPanel")
const { EditorView } = await import("@codemirror/view")
const { COMPOSE_EVENT } = await import("../src/lib/compose")

afterEach(cleanup)

describe("asking about lines of a file", () => {
  it("puts the file, then the lines selected, in the session's prompt box", async () => {
    const composed: unknown[] = []
    const on = (e: Event) => composed.push((e as CustomEvent).detail)
    window.addEventListener(COMPOSE_EVENT, on)
    try {
      render(<Viewer sessionId="s1" opened={{ kind: "file", rel: "src/a.ts" }} onClose={() => undefined} onNavigate={() => undefined} />)
      fireEvent.click(await screen.findByRole("button", { name: "Ask about this file" }))
      const view = EditorView.findFromDOM(screen.getByTestId("code-view").querySelector(".cm-content") as HTMLElement)!
      // From the start of line 2 to the start of line 4: lines 2 and 3.
      act(() => view.dispatch({ selection: { anchor: 4, head: 14 } }))
      fireEvent.click(screen.getByRole("button", { name: "Ask about lines 2 to 3" }))
      act(() => view.dispatch({ selection: { anchor: 9 } }))
      expect(screen.getByRole("button", { name: "Ask about this file" })).toBeTruthy()
      expect(composed).toEqual([
        { sessionId: "s1", text: "@src/a.ts " },
        { sessionId: "s1", text: "@src/a.ts:2-3 " },
      ])
    } finally {
      window.removeEventListener(COMPOSE_EVENT, on)
    }
  })

  it("writes one line, and a Windows path, the way the prompt box reads them", () => {
    expect(askAbout("src\\b.ts", { from: 7, to: 7 })).toBe("@src/b.ts:7")
    expect(askAbout("src/b.ts")).toBe("@src/b.ts")
  })
})
