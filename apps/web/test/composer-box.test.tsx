// @vitest-environment jsdom
// The prompt box as one box, after Claude Code's (owner, 3 Nov): + at the left, Send at the right, one line high.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { forwardRef } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { send, useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

vi.mock("sonner", () => ({
  toast: Object.assign(() => undefined, { error: () => undefined }),
  Toaster: () => null,
}))
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, send: vi.fn(async () => ({ ok: true })) }
})
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })),
}))
vi.mock("react-virtuoso", () => ({
  Virtuoso: forwardRef(function V() {
    return <div />
  }),
}))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

beforeEach(() => {
  localStorage.clear()
  vi.mocked(send).mockClear()
  useStore.setState({
    sessions: {
      s1: {
        id: "s1",
        cwd: "C:/dev/shop",
        project: "shop",
        mode: "default",
        state: "idle",
        pendingApprovals: 0,
        createdAt: "2026-11-03T09:00:00Z",
        resources: "medium",
      },
    },
    transcripts: {},
    pending: {},
    panes: [],
    selectedSession: "s1",
    route: "workspace",
    barFolded: false,
  })
})
afterEach(cleanup)

describe("@ for files in the prompt box (backlog F15)", () => {
  it("lists the session's files that match, puts the chosen one in, and writes a range out when sent", async () => {
    const { api } = await import("../src/lib/api")
    vi.mocked(api).mockImplementation((async (_m: string, url: string) =>
      url.startsWith("/api/files/find")
        ? { ok: true, status: 200, data: { files: ["src/parser.ts", "test/parser.test.ts"] } }
        : { ok: false, status: 404, error: "no route" }) as never)
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: "Fix @pars", selectionStart: 9 } })
    const list = await screen.findByRole("listbox", { name: "Files" })
    expect(list.textContent).toContain("src/parser.ts")
    expect(vi.mocked(api).mock.calls.at(-1)?.[1]).toContain("q=pars")
    fireEvent.keyDown(box, { key: "ArrowDown" })
    fireEvent.keyDown(box, { key: "Enter" })
    expect(box.value).toBe("Fix @test/parser.test.ts ")
    // Enter chose the file; it sent nothing.
    expect(
      vi.mocked(send).mock.calls.some(([c]) => (c as { type?: string }).type === "prompt"),
    ).toBe(false)
    fireEvent.change(box, {
      target: { value: "Fix @src/parser.ts:10-20 please", selectionStart: 31 },
    })
    fireEvent.keyDown(box, { key: "Enter" })
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        type: "prompt",
        sessionId: "s1",
        text: "Fix @src/parser.ts (lines 10 to 20) please",
      }),
    )
    vi.mocked(api).mockReset()
    vi.mocked(api).mockImplementation((async () => ({
      ok: false,
      status: 404,
      error: "no route",
    })) as never)
  })
})

describe("context chips in the prompt box (T-048)", () => {
  it("shows terminal output as a chip, sends what it stands for, and sends nothing of a chip you deleted", async () => {
    const { act } = await import("@testing-library/react")
    const { composeIn, quoteOutput } = await import("../src/lib/compose")
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement
    act(() => composeIn("s1", quoteOutput("npm test\n1 failed: parser"), { kind: "terminal", label: "npm test" }))
    await waitFor(() => expect(box.value).toBe("⟦terminal 1: npm test⟧ "))
    fireEvent.change(box, { target: { value: `Why? ${box.value}`, selectionStart: 30 } })
    fireEvent.keyDown(box, { key: "Enter" })
    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: "prompt", sessionId: "s1", text: "Why?\n\nAbout this from my terminal:\n\n```text\nnpm test\n1 failed: parser\n```" }))
    // A chip whose token you took out sends nothing of it.
    act(() => composeIn("s1", quoteOutput("secret output"), { kind: "terminal", label: "ls" }))
    await waitFor(() => expect(box.value).toBe("⟦terminal 2: ls⟧ "))
    fireEvent.change(box, { target: { value: "Never mind", selectionStart: 10 } })
    fireEvent.keyDown(box, { key: "Enter" })
    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: "prompt", sessionId: "s1", text: "Never mind" }))
  })
})

describe("/tell another session (backlog G18)", () => {
  it("sends your message to the open session with that code, and refuses one that is not open", async () => {
    const { sessionCode } = await import("../src/lib/codes")
    const other = {
      id: "s2",
      cwd: "C:/dev/api",
      project: "api",
      mode: "default" as const,
      state: "idle" as const,
      pendingApprovals: 0,
      createdAt: "2026-11-03T09:00:00Z",
    }
    useStore.setState({ sessions: { ...useStore.getState().sessions, s2: other as never } })
    const code = sessionCode(other)
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement
    fireEvent.change(box, {
      target: { value: `/tell ${code.toLowerCase()} run the tests\nand report` },
    })
    fireEvent.keyDown(box, { key: "Enter" })
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        type: "tell",
        from: "s1",
        to: "s2",
        text: "run the tests\nand report",
      }),
    )
    vi.mocked(send).mockClear()
    fireEvent.change(box, { target: { value: "/tell ZZ 999 hello" } })
    fireEvent.keyDown(box, { key: "Enter" })
    await new Promise((r) => setTimeout(r, 50))
    expect(vi.mocked(send).mock.calls.some(([c]) => (c as { type?: string }).type === "tell")).toBe(
      false,
    )
  })
})

describe("the prompt box", () => {
  it("starts one line high, with the add and send buttons inside the same box", () => {
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement
    expect(box.rows).toBe(1)
    const frame = box.closest(".composer-box")!
    expect(frame.contains(screen.getByRole("button", { name: /^Add files/ }))).toBe(true)
    expect(frame.contains(screen.getByRole("button", { name: "Send" }))).toBe(true)
  })

  it("sends what you wrote with Send, which is off while there is nothing to send", async () => {
    render(<Workspace />)
    const sendButton = screen.getByRole("button", { name: "Send" })
    expect(sendButton).toBeDisabled()
    const box = screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: "Fix the login bug" } })
    expect(sendButton).toBeEnabled()
    fireEvent.click(sendButton)
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        type: "prompt",
        sessionId: "s1",
        text: "Fix the login bug",
      }),
    )
    expect(box.value).toBe("")
  })

  it("greys out efforts above the limit in Settings, and offers no effort for a model on this computer", () => {
    useStore.setState({
      sessions: { s1: { ...useStore.getState().sessions.s1!, effort: "high", effortCap: "high" } },
    })
    const { unmount } = render(<Workspace />)
    const options = [
      ...(screen.getByRole("combobox", { name: "Effort" }) as HTMLSelectElement).options,
    ]
    const off = options.filter((o) => o.disabled && o.value).map((o) => o.value)
    expect(off).toEqual(["xhigh", "max"])
    unmount()
    useStore.setState({
      sessions: { s1: { ...useStore.getState().sessions.s1!, local: true, model: "tiny" } },
    })
    render(<Workspace />)
    expect(screen.queryByRole("combobox", { name: "Effort" })).toBeNull()
  })

  it("keeps the settings under it short: each picker named for a screen reader, not in words on the line", () => {
    render(<Workspace />)
    const bar = screen.getByRole("group", { name: "Model, effort and mode" })
    for (const name of ["Model", "Effort", "Mode"])
      expect(screen.getByRole("combobox", { name })).toBeTruthy()
    // What is on the line: the bar without what only a screen reader hears and the closed lists' other choices.
    const seen = bar.cloneNode(true) as HTMLElement
    seen.querySelectorAll(".sr-only, option:not(:checked)").forEach((e) => e.remove())
    expect(seen.textContent).not.toMatch(/Model|Effort|Mode|This PC|shared by everything/)
    expect(bar.querySelector("#lvl-s1")?.textContent).toMatch(/Half the processor/)
  })
})

describe("holding a message until the turn ends (T-039)", () => {
  it("Alt+Enter while Claude works holds it, and plain Enter still sends it to Claude's next step", async () => {
    const { useHeld } = await import("../src/lib/held")
    useHeld.setState({ held: {}, paused: {} })
    useStore.setState((s) => ({ sessions: { s1: { ...s.sessions.s1!, state: "running" } } }))
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: "then run the tests" } })
    fireEvent.keyDown(box, { key: "Enter", altKey: true })
    await waitFor(() => expect(useHeld.getState().held.s1?.map((h) => h.text)).toEqual(["then run the tests"]))
    expect(vi.mocked(send).mock.calls.some(([c]) => (c as { type: string }).type === "prompt")).toBe(false)
    expect(await screen.findByRole("region", { name: "Held until this turn ends" })).toBeTruthy()
    fireEvent.change(box, { target: { value: "and this now" } })
    fireEvent.keyDown(box, { key: "Enter" })
    await waitFor(() =>
      expect(vi.mocked(send).mock.calls.map(([c]) => c)).toContainEqual({ type: "prompt", sessionId: "s1", text: "and this now" }),
    )
  })
})

describe("/clone and /publish (T-073)", () => {
  it("put a request in the prompt box for you to send, and send nothing", async () => {
    const { PUBLISH_REQUEST } = await import("../src/lib/repoRequests")
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: "/publish" } })
    fireEvent.keyDown(box, { key: "Enter" })
    await waitFor(() => expect(box.value).toBe(PUBLISH_REQUEST))
    expect(vi.mocked(send).mock.calls.some(([c]) => (c as { type: string }).type === "prompt")).toBe(false)
  })
})

describe("a message the Host refuses (audit, 18 Dec)", () => {
  it("leaves the transcript and goes back in the prompt box, so nothing you wrote is lost", async () => {
    // A session paused at a limit refuses a message; it used to be cleared from the box and shown as sent.
    vi.mocked(send).mockImplementation((async (c: { type: string }) =>
      c.type === "prompt"
        ? { ok: false, error: { code: "paused", message: "This session is paused at the plan limit set in Settings." } }
        : { ok: true }) as never)
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: "Carry on with the migration", selectionStart: 27 } })
    fireEvent.keyDown(box, { key: "Enter" })
    await waitFor(() => expect(vi.mocked(send).mock.calls.some(([c]) => (c as { type: string }).type === "prompt")).toBe(true))
    await waitFor(() => expect(box.value).toBe("Carry on with the migration"))
    expect(useStore.getState().transcripts.s1?.items.filter((i) => i.kind === "user") ?? []).toEqual([])
    expect(useStore.getState().activity.s1).toBeUndefined()
  })

  it("keeps a message the Host took", async () => {
    vi.mocked(send).mockImplementation((async () => ({ ok: true })) as never)
    render(<Workspace />)
    const box = screen.getByRole("textbox", { name: "Prompt" }) as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: "Carry on", selectionStart: 8 } })
    fireEvent.keyDown(box, { key: "Enter" })
    await waitFor(() => expect(useStore.getState().transcripts.s1?.items.some((i) => i.kind === "user")).toBe(true))
    expect(box.value).toBe("")
  })
})
