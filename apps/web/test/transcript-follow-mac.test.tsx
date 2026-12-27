// @vitest-environment jsdom
// Mac fork: a trackpad scrolls a few pixels at a time. Within the 80 px the conversation counts as "at the end", output
// arriving pulled you back down as you started to scroll up to read; now scrolling up stops following at once.
import { act, cleanup, render } from "@testing-library/react"
import { forwardRef, useImperativeHandle } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useStore } from "../src/store"
import { Workspace } from "../src/surfaces/Workspace"

type ListProps = {
  onWheel: (e: { deltaY: number }) => void
  onTouchStart: (e: { touches: Array<{ clientY: number }> }) => void
  onTouchMove: (e: { touches: Array<{ clientY: number }> }) => void
  atBottomStateChange: (atBottom: boolean) => void
  totalListHeightChanged: () => void
  followOutput: (atBottom: boolean) => unknown
}
let list: ListProps
const scrollToIndex = vi.fn()

vi.mock("../src/lib/api", () => ({
  api: vi.fn(async () => ({ ok: false, status: 404, error: "no route" })),
}))
// The list as Workspace drives it: the props it is given, and the scroll it asks for.
vi.mock("react-virtuoso", () => ({
  Virtuoso: forwardRef((props: ListProps, ref) => {
    list = props
    useImperativeHandle(ref, () => ({ scrollToIndex }))
    return <div />
  }),
}))

beforeEach(() => {
  scrollToIndex.mockClear()
  useStore.setState({
    conn: "open",
    sessions: {
      s1: {
        id: "s1",
        cwd: "/Users/you/dev/test",
        project: "Test",
        mode: "default" as const,
        state: "running" as const,
        pendingApprovals: 0,
        createdAt: "2026-11-12T09:00:00Z",
      },
    },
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
afterEach(cleanup)

describe("the conversation following its latest output", () => {
  it("stops following as soon as you scroll up, and follows again when you scroll down at the end", () => {
    render(<Workspace />)
    act(() => list.totalListHeightChanged())
    expect(scrollToIndex).toHaveBeenCalledTimes(1)

    act(() => list.onWheel({ deltaY: -4 }))
    act(() => list.totalListHeightChanged())
    expect(scrollToIndex).toHaveBeenCalledTimes(1)
    expect(list.followOutput(true)).toBe(false)

    act(() => list.onWheel({ deltaY: 4 }))
    act(() => list.totalListHeightChanged())
    expect(scrollToIndex).toHaveBeenCalledTimes(2)
    // At once, never a smooth scroll that could still be heading for an earlier end (owner, 4 Dec).
    expect(list.followOutput(true)).toBe("auto")
  })

  // Owner, 27 Dec: "The CNW iOS screen jumps around when I am scrolling back up through a running session."
  it("stops following as soon as a finger drags back up through it, and follows again at the end", () => {
    render(<Workspace />)
    act(() => list.totalListHeightChanged())
    expect(scrollToIndex).toHaveBeenCalledTimes(1)
    // A drag down the screen scrolls the conversation back up: following stops before the 80 px "at the end" is left.
    act(() => list.onTouchStart({ touches: [{ clientY: 400 }] }))
    act(() => list.onTouchMove({ touches: [{ clientY: 420 }] }))
    act(() => list.totalListHeightChanged())
    expect(scrollToIndex).toHaveBeenCalledTimes(1)
    expect(list.followOutput(true)).toBe(false)
    // A drag the other way (on towards the latest) does not stop it; reaching the end follows again.
    act(() => list.atBottomStateChange(true))
    act(() => list.onTouchStart({ touches: [{ clientY: 400 }] }))
    act(() => list.onTouchMove({ touches: [{ clientY: 380 }] }))
    expect(list.followOutput(true)).toBe("auto")
  })

  it("stops at its ends, so a trackpad bounce past the bottom is not read as a scroll (owner, 4 Dec)", async () => {
    const fs = await import("node:fs")
    const path = await import("node:path")
    const css = fs.readFileSync(path.resolve(__dirname, "../src/styles.css"), "utf8")
    expect(css).toMatch(/\.transcript-scroller,\s*\.pane-linear\s*\{\s*overscroll-behavior-y: none;/)
    render(<Workspace />)
    expect((list as unknown as { className?: string }).className).toBe("transcript-scroller")
  })
})
