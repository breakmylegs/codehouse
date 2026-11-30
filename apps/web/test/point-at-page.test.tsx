// @vitest-environment jsdom
// Point at the page: a picture of the local page; drag a box over a part; it goes into the session's prompt box as a
// picture with where it is. Nothing is done in the page itself.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { boxOf, PointAtPage, pointText } from "../src/components/PointAtPage"
import { COMPOSE_EVENT, composeIn } from "../src/lib/compose"
import { api } from "../src/lib/api"
import { useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }), Toaster: () => null }))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string) =>
    url.startsWith("/api/session/page-shot")
      ? { ok: true, status: 200, data: { image: "iVBORw0KGgo=" } }
      : url === "/api/files/attach-data"
        ? { ok: true, status: 200, data: { rel: ".codehouse/attachments/part.png" } }
        : { ok: false, status: 404, error: "no route" },
  ),
}))
vi.mock("react-virtuoso", () => ({ Virtuoso: () => null }))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never
globalThis.URL.createObjectURL ??= () => "blob:x"
afterEach(cleanup)

describe("pointing at part of a page", () => {
  it("turns a box dragged on screen into the picture's own pixels, in order and inside it", () => {
    const real = { w: 1280, h: 800 }
    expect(boxOf({ x: 100, y: 50 }, { x: 20, y: 10 }, { w: 640, h: 400 }, real)).toEqual({ x: 40, y: 20, w: 160, h: 80 })
    expect(boxOf({ x: -5, y: 390 }, { x: 700, y: 500 }, { w: 640, h: 400 }, real)).toEqual({ x: 0, y: 780, w: 1280, h: 20 })
    expect(pointText("http://localhost:5173/", { x: 40, y: 20, w: 160, h: 80 }, real)).toBe(
      "On http://localhost:5173/, this part of the page (the picture attached: 160 by 80 pixels, 40 from the left and 20 from the top of the page at 1280 by 800):",
    )
  })

  it("asks for the page's picture, and puts the part you marked in the session's prompt box", async () => {
    const composed: Array<{ sessionId: string; text: string; pictures?: File[] }> = []
    const on = (e: Event) => composed.push((e as CustomEvent).detail)
    window.addEventListener(COMPOSE_EVENT, on)
    const part = new File(["png"], "Part of the page.png", { type: "image/png" })
    const crop = vi.fn(async () => part)
    const onClose = vi.fn()
    try {
      render(<PointAtPage sessionId="s1" url="http://localhost:5173/" onClose={onClose} crop={crop} />)
      const picture = await screen.findByRole("img", { name: "A picture of http://localhost:5173/" })
      expect(vi.mocked(api)).toHaveBeenCalledWith("GET", "/api/session/page-shot?session=s1&url=http%3A%2F%2Flocalhost%3A5173%2F")
      const put = screen.getByRole("button", { name: "Put it in the prompt" })
      expect(put).toHaveProperty("disabled", true)
      const area = picture.parentElement!
      fireEvent.pointerDown(area, { clientX: 10, clientY: 20, pointerId: 1 })
      fireEvent.pointerMove(area, { clientX: 60, clientY: 40, pointerId: 1 })
      fireEvent.pointerUp(area, { clientX: 110, clientY: 70, pointerId: 1 })
      fireEvent.click(put)
      await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
      expect(crop).toHaveBeenCalledWith(picture, { x: 10, y: 20, w: 100, h: 50 })
      expect(composed).toEqual([{ sessionId: "s1", text: expect.stringMatching(/^On http:\/\/localhost:5173\/, this part of the page \(the picture attached: 100 by 50/), pictures: [part] }])
    } finally {
      window.removeEventListener(COMPOSE_EVENT, on)
    }
  })
})

describe("a picture given to the prompt box", () => {
  beforeEach(() => {
    localStorage.clear()
    useStore.setState({
      conn: "open",
      sessions: { s1: { id: "s1", cwd: "/dev/Test", project: "Test", mode: "default", state: "idle", pendingApprovals: 0, createdAt: "2026-11-30T09:00:00Z" } },
      transcripts: {},
      activity: {},
      pending: {},
      resolved: {},
      decisions: {},
      panes: [],
      selectedSession: "s1",
      route: "workspace",
    })
  })

  it("is attached as a pasted one is, beside the words", async () => {
    render(<Workspace />)
    composeIn("s1", "Make this blue", undefined, [new File(["png"], "Part of the page.png", { type: "image/png" })])
    await vi.waitFor(() => expect(vi.mocked(api)).toHaveBeenCalledWith("POST", "/api/files/attach-data", expect.objectContaining({ session: "s1", name: "Part of the page.png" })))
    expect((screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement).value).toBe("Make this blue")
  })
})
