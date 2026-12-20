// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { App } from "../src/App"
import { groupByFolder, groupChats, notifyLine } from "../src/lib/rail"
import { api } from "../src/lib/api"
import { useStore } from "../src/store"

const sent: unknown[] = []
vi.mock("../src/store", async (orig) => {
  const actual = await orig<typeof import("../src/store")>()
  return { ...actual, send: vi.fn(async (c: unknown) => (sent.push(c), { ok: true })) }
})
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })),
}))
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never

const health = {
  approver: { state: "up" as const, errors: [] },
  relay: { state: "not-configured" as const, devices: 0 },
  signin: {
    signedIn: true,
    email: "alex@example.com",
    organization: "Example Ltd",
    managedPolicy: "detected" as const,
    orgOk: true,
  },
  killSwitch: { engaged: false, approverConfirmed: true },
  pwsh: { running: true },
}
const session = (id: string, cwd: string, state: "idle" | "waiting" | "running" = "idle") => ({
  id,
  cwd,
  project: cwd.split(/[\\/]/).at(-1) as string,
  mode: "default" as const,
  state,
  pendingApprovals: 0,
  createdAt: `2026-10-30T10:0${id.slice(1)}:00Z`,
})

beforeEach(() => {
  sent.length = 0
  localStorage.clear()
  useStore.setState({ route: "approvals", setupDone: true, panes: [], selectedSession: undefined })
  useStore.getState().handleEvent({
    type: "hello",
    sessions: [
      session("s1", "C:\\dev\\shop", "running"),
      session("s2", "C:\\dev\\blog", "waiting"),
      session("s3", "D:\\work\\api"),
    ],
    pending: [],
    health,
    usage: {},
  })
})
afterEach(() => {
  cleanup()
  vi.mocked(api).mockImplementation(async () => ({ ok: false, status: 404, error: "no route" }))
})

describe("the sidebar", () => {
  it("groups sessions by the folder they sit in, those needing you first", () => {
    const groups = groupByFolder(Object.values(useStore.getState().sessions))
    expect(groups.map((g) => [g.label, g.sessions.map((s) => s.project)])).toEqual([
      ["dev", ["blog", "shop"]],
      ["work", ["api"]],
    ])
  })

  it("lists a session you moved to a project under the project, after pinned and before the folders", () => {
    const moved = { ...session("s1", "C:\\dev\\shop", "running"), group: "Redesign" }
    const chat = { ...session("s4", "C:\\chats\\a"), kind: "chat" as const, group: "Redesign" }
    const pinned = { ...session("s2", "C:\\dev\\blog"), pinned: true }
    const groups = groupByFolder([moved, chat, pinned, session("s3", "D:\\work\\api")])
    expect(groups.map((g) => [g.label, g.sessions.map((s) => s.id)])).toEqual([
      ["Pinned", ["s2"]],
      ["Redesign", ["s1", "s4"]],
      ["work", ["s3"]],
    ])
    // On the Chat side a chat goes under the project you moved it to, not the one it started in.
    const started = { ...chat, chatProject: "Old" }
    expect(groupChats([started]).map((g) => g.label)).toEqual(["Redesign"])
  })

  it("moves a session to a project from its menu, kept by its Claude Code id", async () => {
    useStore.getState().handleEvent({
      type: "session",
      info: { ...session("s1", "C:\\dev\\shop", "running"), sdkSessionId: "sdk-1" },
    })
    vi.mocked(api).mockResolvedValue({
      ok: true,
      status: 200,
      data: { projects: [{ name: "Blog" }, { name: "Redesign" }] },
    })
    render(<App />)
    const rail = screen.getByRole("navigation", { name: "Sidebar" })
    await userEvent.click(within(rail).getByRole("button", { name: /Actions for shop/ }))
    await userEvent.click(await screen.findByRole("menuitem", { name: "Move to a project..." }))
    const dialog = await screen.findByRole("dialog", { name: "Move to a project" })
    await userEvent.click(await within(dialog).findByRole("radio", { name: "Redesign" }))
    await userEvent.click(within(dialog).getByRole("button", { name: "Move" }))
    await vi.waitFor(() =>
      expect(sent).toContainEqual({
        type: "session_meta",
        sdkSessionId: "sdk-1",
        group: "Redesign",
        cwd: "C:\\dev\\shop",
      }),
    )
  })

  it("reopens a closed session from its menu, where an open one offers Close session (owner, 17 Dec)", async () => {
    useStore.getState().handleEvent({ type: "session", info: { ...session("s3", "D:\\work\\api"), state: "ended" } })
    render(<App />)
    const rail = screen.getByRole("navigation", { name: "Sidebar" })
    const ended = within(rail).queryByRole("button", { name: /Actions for api/ })
    // Ended sessions may be hidden by default; show them so the row is there.
    if (!ended) await userEvent.click(within(rail).getByRole("button", { name: /^Show/ }))
    await userEvent.click(within(rail).getByRole("button", { name: /Actions for api/ }))
    expect(screen.queryByRole("menuitem", { name: "Close session" })).toBeNull()
    await userEvent.click(await screen.findByRole("menuitem", { name: "Reopen" }))
    await vi.waitFor(() => expect(sent).toContainEqual({ type: "reopen_session", sessionId: "s3" }))
  })

  it("marks a session that replied since you last looked, until you open it (review, 19 Dec)", async () => {
    useStore.getState().handleEvent({ type: "session", info: { ...session("s3", "D:\\work\\api"), activeAt: "2026-10-30T11:00:00Z" } })
    render(<App />)
    const rail = screen.getByRole("navigation", { name: "Sidebar" })
    expect(within(rail).getAllByText("New reply since you last looked")).toHaveLength(1)
    act(() => {
      useStore.getState().selectSession("s3")
      useStore.getState().setRoute("workspace")
    })
    await vi.waitFor(() => expect(within(rail).queryByText("New reply since you last looked")).toBeNull())
  })

  it("puts a session that needs you above newer ones", () => {
    const older = { ...session("s1", "C:/dev/old", "waiting"), createdAt: "2026-10-30T09:00:00Z" }
    const newer = { ...session("s2", "C:/dev/new", "running"), createdAt: "2026-10-30T11:00:00Z" }
    const newest = { ...session("s3", "C:/dev/idle"), createdAt: "2026-10-30T12:00:00Z" }
    expect(groupByFolder([newest, newer, older])[0]?.sessions.map((x) => x.project)).toEqual([
      "old",
      "new",
      "idle",
    ])
  })

  it("counts what each section holds (Apple style's list), and gives each session row its own colour for the Soft look's bar (owner, 1 Dec)", () => {
    localStorage.setItem("codeh:look", "apple")
    render(<App />)
    const sections = within(screen.getByRole("navigation", { name: "Sidebar" })).getByRole("list", { name: "Sections" })
    expect(within(sections).getByRole("button", { name: "Work" }).querySelector(".rail-count")?.textContent).toBe("3")
    expect(within(sections).getByRole("button", { name: "Safety" }).querySelector(".rail-count")).toBeNull()
    const row = document.querySelector<HTMLElement>(".rail-session")!
    expect(row.style.getPropertyValue("--ribbon")).toMatch(/\S/)
  })

  it("opens a session in the workspace from its row", async () => {
    render(<App />)
    const rail = screen.getByRole("navigation", { name: "Sidebar" })
    // The row itself, not its actions menu.
    await userEvent.click(within(rail).getAllByRole("button", { name: /shop/ })[0]!)
    expect(useStore.getState().route).toBe("workspace")
    expect(useStore.getState().selectedSession).toBe("s1")
  })

  it("shows each session's state as a small icon, the working one turning, its word said only to a screen reader", () => {
    // In the sidebar and in Apple style's strip across the top (Soft shows what is live in one pill instead).
    localStorage.setItem("codeh:look", "apple")
    render(<App />)
    for (const area of [
      screen.getByRole("navigation", { name: "Sidebar" }),
      screen.getByRole("group", { name: "Live sessions" }),
    ]) {
      const row = within(area).getAllByRole("button", { name: /shop/ })[0]!
      expect(row.querySelector("svg.state-spin[data-icon='working']")).not.toBeNull()
      const seen = row.cloneNode(true) as HTMLElement
      seen.querySelectorAll(".sr-only").forEach((e) => e.remove())
      expect(seen.textContent).not.toMatch(/Working/)
      // A session that needs you has its own icon, and does not turn.
      const blog = within(area).getAllByRole("button", { name: /blog/ })[0]!
      expect(blog.querySelector("svg[data-icon='needs-you']:not(.state-spin)")).not.toBeNull()
    }
  })

  it("keeps the account, the theme and help in the profile menu, and no pages (O48)", async () => {
    render(<App />)
    await userEvent.click(screen.getByRole("button", { name: /^alex.*: your profile and settings/ }))
    const menu = screen.getByRole("menu")
    expect(within(menu).getByText("alex@example.com")).toBeTruthy()
    // Focus starts on the first action, your accounts, and the arrow keys move.
    expect(within(menu).getByRole("menuitem", { name: "Accounts..." })).toHaveFocus()
    fireEvent.keyDown(menu, { key: "ArrowDown" })
    expect(within(menu).getByRole("menuitem", { name: "Codehouse dark" })).toHaveFocus()
    // Each page has one home now, in its section.
    for (const page of ["Settings", "What Claude may do", "Approver", "Audit log", "Phone and notifications"])
      expect(within(menu).queryByRole("menuitem", { name: page }), page).toBeNull()
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Codehouse dark" }))
    expect(useStore.getState().theme).toBe("dark")
    expect(screen.queryByRole("menu")).toBeNull()
  })

  it("closes a menu with Esc and gives focus back to its button", async () => {
    render(<App />)
    const profile = screen.getByRole("button", { name: /your profile and settings/ })
    await userEvent.click(profile)
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" })
    expect(screen.queryByRole("menu")).toBeNull()
    expect(profile).toHaveFocus()
  })

  it("names each way requests reach your phone, green while one of them works", () => {
    const off = { state: "not-configured" as const, devices: 0 }
    expect(notifyLine({ relay: off })).toEqual({ ok: false, neutral: true, label: "No phone" })
    expect(notifyLine({ relay: off, push: [] }).label).toBe("No phone")
    expect(notifyLine({ relay: off, push: [{ channel: "ntfy", ok: true }] })).toEqual({
      ok: true,
      neutral: false,
      label: "Notifying on ntfy",
    })
    expect(
      notifyLine({
        relay: { state: "unreachable", devices: 1 },
        push: [
          { channel: "ntfy", ok: true },
          { channel: "slack", ok: false },
        ],
      }),
    ).toEqual({
      ok: true,
      neutral: false,
      label: "Notifying on the phone app (not connected), ntfy, Slack (not connected)",
    })
    expect(notifyLine({ relay: { state: "unreachable", devices: 1 } }).ok).toBe(false)
  })

  it("shows ntfy at the foot of the sidebar when it is on", () => {
    useStore.setState({ health: { ...health, push: [{ channel: "ntfy", ok: true }] } })
    render(<App />)
    // The sidebar's own status line (the window also has a status region for announcements, W1-12).
    const foot = within(screen.getByRole("navigation", { name: "Sidebar" })).getByRole("status")
    expect(foot.textContent).toContain("Notifying on ntfy")
    expect(foot.textContent).not.toContain("No phone")
  })

  it("hides with Ctrl+B and comes back from its button, still saying what needs you", async () => {
    render(<App />)
    fireEvent.keyDown(window, { key: "b", ctrlKey: true })
    expect(screen.queryByRole("navigation", { name: "Sidebar" })).toBeNull()
    expect(screen.getByRole("navigation", { name: "Folded sidebar" })).toBeTruthy()
    // Owner, 16 Dec: in Soft the top bar then runs the window's width and starts with the sidebar's button.
    const deck = screen.getByRole("banner", { name: "Command deck" })
    expect(deck.className).toContain("deck-wide")
    await userEvent.click(within(deck).getByRole("button", { name: /Show the sidebar/ }))
    expect(screen.getByRole("navigation", { name: "Sidebar" })).toBeTruthy()
    expect(screen.queryByRole("navigation", { name: "Folded sidebar" })).toBeNull()
    expect(screen.getByRole("banner", { name: "Command deck" }).className).not.toContain("deck-wide")
  })

  // Owner, 16 Dec: "Notifying on ..." was said twice, at the sidebar's foot and in the top bar.
  it("says how the phone is notified once: at the sidebar's foot, or in the top bar while it is folded", () => {
    useStore.setState({ health: { ...health, push: [{ channel: "ntfy", ok: true }] } })
    render(<App />)
    const deck = () => screen.getByRole("banner", { name: "Command deck" })
    expect(deck().textContent).not.toContain("Notifying on ntfy")
    fireEvent.keyDown(window, { key: "b", ctrlKey: true })
    expect(deck().textContent).toContain("Notifying on ntfy")
  })

  // Owner, 16 Dec: the Mac has no session tabs in the top bar (the sidebar lists the sessions); Windows keeps them.
  it.each([
    ["Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 1],
    ["the Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0],
  ])("session tabs in the top bar on %s (Windows keeps them, the Mac has none)", (_, ua, count) => {
    const was = navigator.userAgent
    Object.defineProperty(navigator, "userAgent", { value: ua, configurable: true })
    try {
      render(<App />)
      expect(within(screen.getByRole("banner", { name: "Command deck" })).queryAllByRole("group", { name: "Live sessions" })).toHaveLength(count)
    } finally {
      Object.defineProperty(navigator, "userAgent", { value: was, configurable: true })
    }
  })

  // Owner, 16 Dec: closed, the sidebar leaves the sessions' icons and Settings, each of which opens.
  it("folds to its sessions and Settings, each opening from the strip", async () => {
    render(<App />)
    fireEvent.keyDown(window, { key: "b", ctrlKey: true })
    const strip = screen.getByRole("navigation", { name: "Folded sidebar" })
    const list = within(strip).getByRole("list", { name: "Sessions" })
    // The sidebar's own order (Working first, then by folder, needing you first), each named, its state said.
    expect(within(list).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "shop, working",
      "blog, needs you",
      "api",
    ])
    await userEvent.click(within(list).getByRole("button", { name: "shop, working" }))
    expect(useStore.getState().route).toBe("workspace")
    expect(useStore.getState().selectedSession).toBe("s1")
    expect(within(list).getByRole("button", { name: "shop, working" }).getAttribute("aria-current")).toBe("page")
    await userEvent.click(within(strip).getByRole("button", { name: "Settings" }))
    expect(useStore.getState().route).toBe("settings")
    // Owner, 16 Dec: the pages the folded sidebar hides, such as MCP servers, are reached through their section.
    const sections = within(strip).getByRole("list", { name: "Sections" })
    expect(within(sections).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Work", "Build", "Safety", "Settings"])
    await userEvent.click(within(sections).getByRole("button", { name: "Build" }))
    expect(useStore.getState().route).toBe("mcp")
    expect(within(strip).getByRole("button", { name: /^Needs you, \d+ waiting$/ })).toBeTruthy()
    // Still folded: opening a session or Settings from the strip does not bring the whole sidebar back.
    expect(screen.queryByRole("navigation", { name: "Sidebar" })).toBeNull()
  })
})

describe("the folders you fold in the sidebar", () => {
  it("stay folded after a restart (owner, 31 Oct, U8)", async () => {
    const { unmount } = render(<App />)
    const rail = () => screen.getByRole("navigation", { name: "Sidebar" })
    const dev = () => within(rail()).getByRole("button", { name: /^dev/ })
    expect(dev().getAttribute("aria-expanded")).toBe("true")
    await userEvent.click(dev())
    expect(dev().getAttribute("aria-expanded")).toBe("false")
    unmount()
    render(<App />)
    expect(dev().getAttribute("aria-expanded")).toBe("false")
    expect(
      within(rail()).getByRole("button", { name: /^work/ }).getAttribute("aria-expanded"),
    ).toBe("true")
  })
})

describe("the sections in the sidebar (O48, owner 25 Nov)", () => {
  it("lists the four sections, each opening its section, the current one marked (Apple style)", async () => {
    localStorage.setItem("codeh:look", "apple")
    render(<App />)
    const sections = () => within(screen.getByRole("list", { name: "Sections" }))
    // Owner, 11 Dec: Ask about code is a button on each code session, so it is no longer a section or a switch.
    for (const n of ["Work", "Build", "Safety", "Settings"]) expect(sections().getByRole("button", { name: n })).toBeTruthy()
    expect(sections().queryByRole("button", { name: "Ask about code" })).toBeNull()
    expect(screen.queryByRole("radio", { name: /Ask about code/ })).toBeNull()
    await userEvent.click(sections().getByRole("button", { name: "Build" }))
    expect(useStore.getState().route).toBe("mcp")
    expect(sections().getByRole("button", { name: "Build" }).getAttribute("aria-current")).toBe("page")
    expect(screen.queryByRole("button", { name: "More pages" })).toBeNull()
  })

  it("in the Soft look, shows the four sections as symbols beside the window's buttons (owner, 1 Dec; Ask gone 11 Dec)", async () => {
    render(<App />)
    const sections = () => within(screen.getByRole("list", { name: "Sections" }))
    for (const n of ["Work", "Build", "Safety", "Settings"]) expect(sections().getByRole("button", { name: n })).toBeTruthy()
    expect(sections().queryByRole("button", { name: "Ask about code" })).toBeNull()
    // The name sits under the buttons, small.
    expect(screen.getByRole("button", { name: /^Codehouse Powered by Claude/ })).toBeTruthy()
    // Projects, Memory and Prompts, the old section's other pages, are Work's now.
    await userEvent.click(sections().getByRole("button", { name: "Build" }))
    expect(useStore.getState().route).toBe("mcp")
    expect(sections().getByRole("button", { name: "Build" }).getAttribute("aria-current")).toBe("page")
    act(() => useStore.getState().setRoute("projects"))
    expect(sections().getByRole("button", { name: "Work" }).getAttribute("aria-current")).toBe("page")
  })

  it("reads a sidebar choice an older version saved without error, and ignores it", async () => {
    localStorage.setItem("gatehouse.rail.pages", JSON.stringify(["audit", "nonsense", "policy", "audit"]))
    render(<App />)
    expect(within(screen.getByRole("list", { name: "Sections" })).getByRole("button", { name: "Safety" })).toBeTruthy()
  })
})
