// @vitest-environment jsdom
// E-025: the window's taskbar button: how many decisions wait (a number only), and a bar while Max approval works.
import { describe, expect, it, vi } from "vitest"

const posted = vi.hoisted(() => [] as string[])
;(globalThis as { chrome?: unknown }).chrome = {
  webview: { postMessage: (m: string) => posted.push(m), addEventListener: () => undefined, removeEventListener: () => undefined },
}

const { taskbarMessages, taskbarOf } = await import("../src/lib/taskbar")
const { useStore } = await import("../src/store")

describe("E-025: the taskbar button", () => {
  it("counts the requests waiting, and is busy only while a Max approval session works", () => {
    expect(taskbarOf({ pending: { a: {}, b: {} }, sessions: { s: { extreme: false, state: "running" } } })).toEqual({ count: 2, busy: false })
    expect(taskbarOf({ pending: {}, sessions: { s: { extreme: true, state: "waiting" } } })).toEqual({ count: 0, busy: true })
    expect(taskbarOf({ pending: {}, sessions: { s: { extreme: true, state: "idle" } } }).busy).toBe(false)
  })

  it("says only what changed", () => {
    // Nothing shown at start, so a page with nothing waiting says nothing.
    expect(taskbarMessages({ count: 0, busy: false }, undefined)).toEqual([])
    expect(taskbarMessages({ count: 2, busy: false }, undefined)).toEqual(["badge:2"])
    expect(taskbarMessages({ count: 2, busy: true }, { count: 0, busy: false })).toEqual(["badge:2", "progress:on"])
    expect(taskbarMessages({ count: 2, busy: true }, { count: 2, busy: true })).toEqual([])
    expect(taskbarMessages({ count: 2, busy: false }, { count: 2, busy: true })).toEqual(["progress:off"])
  })

  it("is told by the store as requests come and go, never twice for the same", () => {
    posted.length = 0
    useStore.setState({ pending: { r1: {} } } as never)
    useStore.setState({ pending: { r1: {} } } as never)
    useStore.setState({ pending: {} } as never)
    expect(posted.filter((m) => m.startsWith("badge:"))).toEqual(["badge:1", "badge:0"])
  })

  it("says nothing on the Mac, whose Dock keeps its own badge", () => {
    const ua = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent")
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)", configurable: true })
    try {
      posted.length = 0
      useStore.setState({ pending: { r9: {} } } as never)
      useStore.setState({ pending: {} } as never)
      expect(posted.filter((m) => m.startsWith("badge:"))).toEqual([])
    } finally {
      delete (navigator as { userAgent?: string }).userAgent
      if (ua) Object.defineProperty(Navigator.prototype, "userAgent", ua)
    }
  })
})
