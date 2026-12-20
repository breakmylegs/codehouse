// @vitest-environment jsdom
// W1-12: one polite announcer for a new request and what happened lately, each said once.
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { Announcer } from "../src/components/Announcer"
import { saveAppearance, DEFAULT_APPEARANCE } from "../src/lib/appearance"
import { titleStatus, withStatus } from "../src/lib/titleStatus"
import { useStore } from "../src/store"

const view = (id: string, project: string) =>
  ({
    request: {
      id,
      nonce: "n",
      kind: "permission",
      sessionId: "s1",
      toolUseId: `t-${id}`,
      toolName: "Bash",
      input: { command: "git push" },
      cwd: "C:/dev/x",
      project,
      verdict: {
        outcome: "escalate",
        ruleId: "git-push",
        reason: "x",
        risk: 60,
        decidedBy: "rules",
        policyHash: "h",
      },
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      payloadHash: "p",
    },
    rawInput: { command: "git push" },
    defaultToNo: false,
    phone: "none",
    hardDeadline: new Date(Date.now() + 1_800_000).toISOString(),
  }) as never

beforeEach(() => {
  localStorage.clear()
  document.title = "Codehouse"
  useStore.setState({ pending: { old: view("old", "atlas") }, notices: [], sessions: {} })
})
afterEach(cleanup)

const said = (c: HTMLElement) => c.querySelector("[data-announcer]")?.textContent ?? ""

describe("the announcer", () => {
  it("says nothing about what was there when the window opened", () => {
    const { container } = render(<Announcer />)
    expect(said(container)).toBe("")
    expect(container.querySelector("[data-announcer]")?.getAttribute("aria-live")).toBe("polite")
  })

  it("announces a new request once, and a finished turn once", () => {
    const { container } = render(<Announcer />)
    act(() => useStore.setState((s) => ({ pending: { ...s.pending, r1: view("r1", "shop") } })))
    expect(said(container)).toBe("New request waiting on you: Run shell command, in shop.")
    // The same request again is not news: the words stay as they were.
    act(() => useStore.setState((s) => ({ pending: { ...s.pending } })))
    expect(said(container)).toBe("New request waiting on you: Run shell command, in shop.")
    act(() =>
      useStore.setState({
        notices: [{ id: "n1", at: Date.now(), sessionId: "s1", text: "shop: A turn finished." }],
      }),
    )
    expect(said(container)).toBe("shop: A turn finished.")
  })
})

const notice = (id: string) => ({ notices: [{ id, at: Date.now(), sessionId: "s1", text: `shop: ${id}` }] })

describe("how much is said, and the title (T-057)", () => {
  it("says only new requests, or nothing, as Settings chooses", () => {
    saveAppearance({ ...DEFAULT_APPEARANCE, announce: "requests" })
    const { container } = render(<Announcer />)
    act(() => useStore.setState(notice("n1")))
    act(() => useStore.setState(notice("n2")))
    expect(said(container)).toBe("")
    act(() => useStore.setState((s) => ({ pending: { ...s.pending, r1: view("r1", "shop") } })))
    expect(said(container)).toBe("New request waiting on you: Run shell command, in shop.")
    act(() => saveAppearance({ ...DEFAULT_APPEARANCE, announce: "off" }))
    act(() => useStore.setState((s) => ({ pending: { ...s.pending, r2: view("r2", "atlas") } })))
    expect(said(container)).toBe("New request waiting on you: Run shell command, in shop.")
  })

  it("leaves the status out until it is turned on, and never names what is waiting", () => {
    useStore.setState({ route: "workspace" })
    render(<Announcer />)
    expect(document.title).toBe("Workspace · Codehouse")
    act(() => saveAppearance({ ...DEFAULT_APPEARANCE, titleStatus: true }))
    expect(document.title).toBe("Needs you · Workspace · Codehouse")
    expect(document.title).not.toMatch(/git|atlas|Bash/)
    act(() => useStore.setState({ pending: {}, sessions: { s1: { state: "running" } } } as never))
    expect(document.title).toBe("Working · Workspace · Codehouse")
    act(() => saveAppearance(DEFAULT_APPEARANCE))
    expect(document.title).toBe("Workspace · Codehouse")
  })

  it("names the page, so the taskbar and a screen reader can tell pages apart (UX audit, 18 Dec)", () => {
    useStore.setState({ route: "settings" })
    render(<Announcer />)
    expect(document.title).toBe("Settings · Codehouse")
    act(() => useStore.setState({ route: "audit" }))
    expect(document.title).toBe("Audit log · Codehouse")
    act(() => useStore.setState({ route: "first-run" }))
    expect(document.title).toBe("Set up · Codehouse")
    // Persona round, 20 Dec: the page New session and All sessions both open is headed Sessions.
    act(() => useStore.setState({ route: "sessions" }))
    expect(document.title).toBe("Sessions · Codehouse")
    // The page called Needs you, with the status on and a request waiting, says it once.
    act(() => saveAppearance({ ...DEFAULT_APPEARANCE, titleStatus: true }))
    act(() => useStore.setState({ route: "approvals" }))
    expect(document.title).toBe("Needs you · Codehouse")
  })

  it("puts a waiting session before a working one, and never stacks the word", () => {
    expect(titleStatus([{ state: "running" }, { state: "waiting" }], 0)).toBe("Needs you")
    expect(titleStatus([{ state: "idle" }], 0)).toBeUndefined()
    expect(withStatus(withStatus("Codehouse", "Working"), "Needs you")).toBe("Needs you · Codehouse")
  })
})
