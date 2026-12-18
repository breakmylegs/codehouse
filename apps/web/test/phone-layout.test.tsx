// @vitest-environment jsdom
// O55 (owner, 25 Nov): the phone layout, switched on by the window's size (PHONE_QUERY), never by where the page came
// from. At phone width the desktop's sidebar, its resizer, the section pills and the help column are not drawn, the tab
// bar is; a session opens alone, full-screen, with a back button; a request opens as a screen of its own with the same
// card, every check included. At a computer's width nothing of the phone's is drawn. The real browser's half (nothing
// sideways, 44 px targets, the sheets) is phone-browser.test.ts.
import type { PendingView } from "@gatehouse/shared/ws-protocol"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { PHONE_QUERY } from "../src/lib/phone"

vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, send: vi.fn(async () => ({ ok: true })) }
})
// jsdom has no layout, so the virtual list would draw no rows: every row, plainly, here.
vi.mock("react-virtuoso", () => ({
  Virtuoso: ({ data = [], itemContent, computeItemKey }: { data?: unknown[]; itemContent: (i: number, d: unknown) => unknown; computeItemKey?: (i: number, d: unknown) => string }) =>
    data.map((d, i) => <div key={computeItemKey ? computeItemKey(i, d) : i}>{itemContent(i, d) as never}</div>),
}))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

const { App } = await import("../src/App")
// The workspace loads when first shown: loaded here, so a test does not wait for it.
await import("../src/surfaces/Workspace")
const { useStore } = await import("../src/store")

let phone = false
function media(on: boolean) {
  phone = on
  window.matchMedia = ((q: string) => ({
    matches: q === PHONE_QUERY ? phone : false,
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

const health = {
  approver: { state: "up" as const, errors: [] },
  relay: { state: "not-configured" as const, devices: 0 },
  signin: { signedIn: true, email: "a@b.c", organization: "Org", managedPolicy: "detected" as const, orgOk: true },
  killSwitch: { engaged: false, approverConfirmed: true },
  pwsh: { running: true },
}
const base = { mode: "default" as const, pendingApprovals: 0, createdAt: "2026-11-01T09:00:00Z" }
const sessions = [
  { ...base, id: "s1", cwd: "C:/dev/shop", project: "shop", state: "running" as const },
  { ...base, id: "s2", cwd: "C:/dev/docs", project: "docs", state: "idle" as const },
]
const severe: PendingView = {
  request: {
    id: "r1",
    nonce: "n",
    kind: "permission",
    sessionId: "s1",
    toolUseId: "tu1",
    toolName: "Bash",
    input: { command: "git push --force origin main" },
    cwd: "C:/dev/shop",
    project: "shop",
    verdict: { outcome: "escalate", ruleId: "force-push", reason: "A force push can overwrite shared history.", risk: 90, decidedBy: "rules", policyHash: "h" },
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    payloadHash: "p",
  },
  rawInput: { command: "git push --force origin main" },
  defaultToNo: true,
  phone: "delivered",
  hardDeadline: new Date(Date.now() + 1_800_000).toISOString(),
} as PendingView

function start(route: string, extra: Record<string, unknown> = {}) {
  useStore.getState().handleEvent({ type: "hello", sessions, pending: [severe], health, usage: {} } as never)
  useStore.setState({ route: route as never, setupDone: true, ...extra })
  return render(<App />)
}
const names = (el: HTMLElement) => within(el).queryAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim())

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  delete document.documentElement.dataset.layout
})

describe("at phone width (O55)", () => {
  beforeEach(() => media(true))

  it("keeps Needs you on a phone before setup is done, rather than the setup wizard (UX audit, 18 Dec)", () => {
    start("approvals", { setupDone: false })
    expect(useStore.getState().route).toBe("approvals")
  })

  it("draws the tab bar and none of the desktop's sidebar, resizer, pills or help column", () => {
    const { container } = start("approvals")
    expect(document.documentElement.dataset.layout).toBe("phone")
    const tabs = screen.getByRole("navigation", { name: "Sections" })
    expect(within(tabs).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Needs you, 1", "Sessions, 1", "Ask", "More"])
    // Owner, 13 Dec: no deck on a phone either; More and a session's Panels have the kill switch.
    for (const sel of [".rail", ".rail-resizer", ".show-rail", ".section-pills", ".deck"]) expect(container.querySelector(sel), sel).toBeNull()
    expect(screen.queryByRole("complementary", { name: /help/i })).toBeNull()
  })

  it("opens a request as a screen of its own, with the same card and every button it has on a computer", async () => {
    start("approvals")
    const page = document.querySelector<HTMLElement>(".approvals-page")!
    expect(page.dataset.phoneScreen).toBe("queue")
    fireEvent.click(document.querySelector(".board-row")!)
    expect(page.dataset.phoneScreen).toBe("card")
    const onPhone = names(await screen.findByRole("region", { name: "Selected request" }))
    fireEvent.click(screen.getByRole("button", { name: "Back to Needs you" }))
    expect(page.dataset.phoneScreen).toBe("queue")
    cleanup()
    media(false)
    start("approvals")
    const onComputer = names(await screen.findByRole("region", { name: "Selected request" }))
    // The phone adds only its back button: Severe still asks for what it asks for on a computer.
    expect(onPhone.filter((n) => n !== "Back to Needs you")).toEqual(onComputer)
  })

  it("opens a session alone and full-screen, with a back button to the list and no tab bar", async () => {
    const { container } = start("workspace", { selectedSession: "s2", panes: ["s1", "s2"], focusPane: 1 })
    await screen.findByRole("button", { name: "Back to Sessions" }, { timeout: 15_000 })
    expect(container.querySelectorAll(".pane-slot")).toHaveLength(1)
    expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull()
    // The panes you set on a computer are kept for when you are back there.
    expect(useStore.getState().panes).toEqual(["s1", "s2"])
    fireEvent.click(screen.getByRole("button", { name: "Back to Sessions" }))
    expect(useStore.getState().route).toBe("sessions")
    const list = screen.getByRole("list", { name: "Sessions" })
    expect(within(list).getAllByRole("button").map((b) => b.textContent)).toEqual([expect.stringMatching(/^shop.*Working$/), expect.stringMatching(/^docs.*Ready$/)])
  })

  // Owner, 12 Dec: the canvas and the prompt box come first; the controls under the prompt took a quarter of the screen.
  it("folds the session's controls into one row under the prompt box, opening them in a sheet", async () => {
    start("workspace", { selectedSession: "s1", panes: [] })
    const row = await screen.findByRole("group", { name: "Session controls" }, { timeout: 15_000 })
    expect(screen.queryByRole("group", { name: "Model, effort and mode" })).toBeNull()
    expect(screen.queryByRole("group", { name: "Session bar, folded" })).toBeNull()
    expect(screen.queryByLabelText("Status line")).toBeNull()
    // Stop stays in reach while Claude works.
    expect(within(row).getByRole("button", { name: /Stop/ })).toBeTruthy()
    fireEvent.click(within(row).getByRole("button", { name: /Manual|Plan|Accept|Auto/ }))
    const sheet = await screen.findByRole("dialog", { name: "Session controls" })
    expect(within(sheet).getByRole("group", { name: "Model, effort and mode" })).toBeTruthy()
    expect(within(sheet).getByRole("combobox", { name: "Model" })).toBeTruthy()
  })

  // Owner, 12 Dec: the bar along the top "could be shrunk down a whole lot more".
  it("keeps a session's top bar to one slim line: no deck above it, Panels as a symbol, the state still said", async () => {
    const { container } = start("workspace", { selectedSession: "s1", panes: [] })
    const panels = await screen.findByRole("button", { name: "Panels" }, { timeout: 15_000 })
    expect(panels.textContent?.trim()).toBe("")
    expect(container.querySelector(".deck")).toBeNull()
    const state = container.querySelector(".pane-head .pane-state")!
    expect(state.getAttribute("data-state")).toBe("running")
    expect(state.textContent).toMatch(/Working/)
    // The folder line is tagged, for the phone to hide it (phone-browser.test.ts checks it is not shown).
    expect(container.querySelector(".pane-head .pane-sub")?.textContent).toBe("C:/dev/shop")
    // The kill switch is still within reach of a session (invariant 11): in Panels, asking first as everywhere.
    fireEvent.click(panels)
    fireEvent.click(await screen.findByRole("button", { name: "Kill switch" }))
    expect(await screen.findByRole("group", { name: "Confirm the kill switch" })).toBeTruthy()
  })

  it("says a page made for a big screen is best opened on a computer", () => {
    start("policy")
    expect(screen.getByRole("heading", { name: "Open this on a computer" })).toBeTruthy()
    expect(document.querySelector("main h1")?.textContent).toBe("Open this on a computer")
  })

  // Owner, 9 Dec (ADR 0087): on a phone, nothing that opens changes the layout underneath. Each sheet is a <dialog>
  // opened with showModal(), so it is in the top layer, against the screen; the pane never gains a column.
  it("opens Panels, a side panel and a menu as sheets in the top layer, and never splits the pane", async () => {
    const opened: HTMLDialogElement[] = []
    const showModal = vi.fn(function (this: HTMLDialogElement) {
      opened.push(this)
      this.setAttribute("open", "")
    })
    const real = HTMLDialogElement.prototype.showModal
    HTMLDialogElement.prototype.showModal = showModal
    try {
      start("workspace", { selectedSession: "s1", panes: ["s1"] })
      fireEvent.click(await screen.findByRole("button", { name: "Panels" }, { timeout: 15_000 }))
      expect(opened.at(-1)?.getAttribute("aria-label")).toBe("Panels")
      fireEvent.click(within(opened.at(-1)!).getByRole("button", { name: /Details/ }))
      await vi.waitFor(() => expect(opened.at(-1)?.getAttribute("aria-label")).toBe("Details"))
      // The side panel is in its sheet, and the pane is still one column with no side open.
      expect(opened.at(-1)!.querySelector(".pane-rail")).not.toBeNull()
      const pane = document.querySelector<HTMLElement>(".pane")!
      expect(pane.dataset.rail).toBeUndefined()
      expect(pane.dataset.viewer).toBeUndefined()
      // A menu is an action sheet too.
      fireEvent.click(document.querySelector(".pane-title")!)
      await vi.waitFor(() => expect(opened.at(-1)?.classList.contains("phone-sheet-action")).toBe(true))
      expect(showModal).toHaveBeenCalledTimes(3)
    } finally {
      HTMLDialogElement.prototype.showModal = real
    }
  })

  // Owner, 9 Dec (ADR 0087): a file opens in a sheet that fills the screen, never as a second column in the session.
  it("opens a file in a full-screen sheet in the top layer, and leaves the session one column", async () => {
    const opened: HTMLDialogElement[] = []
    const real = HTMLDialogElement.prototype.showModal
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      opened.push(this)
      this.setAttribute("open", "")
    }
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("/api/files/list")
          ? json({ entries: [{ name: "README.md", rel: "README.md", kind: "file", size: 10, mtime: "2026-11-01T09:00:00Z" }], more: 0 })
          : json({}),
      ),
    )
    try {
      start("workspace", { selectedSession: "s1", panes: ["s1"] })
      fireEvent.click(await screen.findByRole("button", { name: "Panels" }, { timeout: 15_000 }))
      fireEvent.click(within(opened.at(-1)!).getByRole("button", { name: /Files/ }))
      await vi.waitFor(() => expect(opened.at(-1)?.getAttribute("aria-label")).toBe("Files"))
      fireEvent.click(await within(opened.at(-1)!).findByRole("button", { name: /README\.md/ }))
      await vi.waitFor(() => expect(opened.at(-1)?.classList.contains("phone-sheet-full")).toBe(true))
      expect(opened.at(-1)?.getAttribute("aria-label")).toBe("File README.md")
      const pane = document.querySelector<HTMLElement>(".pane")!
      expect(pane.dataset.viewer).toBeUndefined()
      // The viewer is in its sheet, not in the pane's grid beside the transcript.
      expect(pane.querySelector(".pane-body > .viewer, .pane-body > [data-viewer-pane]")).toBeNull()
    } finally {
      HTMLDialogElement.prototype.showModal = real
      vi.unstubAllGlobals()
    }
  })

  it("follows the window: narrowed to a phone, then widened again", () => {
    media(false)
    const { container, rerender } = start("approvals")
    expect(container.querySelector(".rail")).not.toBeNull()
    act(() => media(true))
    rerender(<App />)
    expect(container.querySelector(".rail")).toBeNull()
    expect(screen.getByRole("navigation", { name: "Sections" })).toBeTruthy()
  })
})

describe("at a computer's width", () => {
  beforeEach(() => media(false))

  it("is drawn as before: the sidebar, both panes, no tab bar, no back button", async () => {
    const { container } = start("workspace", { selectedSession: "s2", panes: ["s1", "s2"] })
    expect(container.querySelector(".rail")).not.toBeNull()
    await vi.waitFor(() => expect(container.querySelectorAll(".pane-slot")).toHaveLength(2), { timeout: 15_000 })
    expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull()
    expect(screen.queryByRole("button", { name: /^Back to/ })).toBeNull()
    expect(document.documentElement.dataset.layout).toBeUndefined()
    // The controls under the prompt box are as before: no folded phone row.
    expect(screen.queryAllByRole("group", { name: "Session controls" })).toHaveLength(0)
  })

  it("opens a menu as a floating list and a side panel as a column, as before: no sheet, no dialog", async () => {
    const showModal = vi.fn()
    const real = HTMLDialogElement.prototype.showModal
    HTMLDialogElement.prototype.showModal = showModal
    try {
      const { container } = start("workspace", { selectedSession: "s1", panes: ["s1"] })
      await vi.waitFor(() => expect(container.querySelector(".pane-title")).not.toBeNull(), { timeout: 15_000 })
      fireEvent.click(container.querySelector(".pane-title")!)
      expect(document.querySelector(".menu[role=menu]")).not.toBeNull()
      expect(document.querySelector("dialog")).toBeNull()
      expect(container.querySelector(".pane-body > .pane-rail")).not.toBeNull()
      expect(showModal).not.toHaveBeenCalled()
    } finally {
      HTMLDialogElement.prototype.showModal = real
    }
  })
})
