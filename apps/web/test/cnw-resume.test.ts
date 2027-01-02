// @vitest-environment jsdom
// Owner, 2 Jan 2027: back on the phone after a while, CNW's Codehouse page said "Reconnecting" and never did, with no
// sessions shown. Coming back now replaces a dead or quiet socket at once, and the last sessions seen show meanwhile.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CnwConnection, STALE_MS } from "../src/lib/cnwConnection"

class FakeSocket {
  static made: FakeSocket[] = []
  static OPEN = 1
  readyState = 0
  onmessage: ((m: { data: string }) => void) | null = null
  onclose: ((e: { code: number }) => void) | null = null
  closed = false
  constructor(readonly url: string) {
    FakeSocket.made.push(this)
  }
  close() {
    this.closed = true
  }
  send() {}
}

beforeEach(() => {
  FakeSocket.made = []
  vi.stubGlobal("WebSocket", FakeSocket)
})
afterEach(() => vi.unstubAllGlobals())

describe("coming back to CNW's Codehouse page", () => {
  it("replaces a socket that is not open at once, and leaves an open one that has been heard lately", () => {
    const c = new CnwConnection("pc1", () => undefined, () => undefined, "ws://x/ws/pc1")
    c.start()
    expect(FakeSocket.made).toHaveLength(1)
    // Killed in the background, with no close heard.
    FakeSocket.made[0]!.readyState = 3
    expect(c.resume()).toBe(true)
    expect(FakeSocket.made).toHaveLength(2)
    expect(FakeSocket.made[0]!.closed).toBe(true)
    // Open and just heard: left alone.
    FakeSocket.made[1]!.readyState = FakeSocket.OPEN
    expect(c.resume()).toBe(false)
    expect(FakeSocket.made).toHaveLength(2)
    // Open but quiet past STALE_MS (half-open after the phone slept): replaced.
    expect(c.resume(Date.now() + STALE_MS + 1)).toBe(true)
    expect(FakeSocket.made).toHaveLength(3)
    c.stop()
    expect(c.resume()).toBe(false)
  })

  // FI-174: a message sent again after a failure keeps its id, so the Host takes it once; a new message gets a new one.
  it("sends a message again with the id it first went with, and a different message with a new one", async () => {
    const { promptId } = await import("../src/surfaces/Workspace")
    const first = promptId(undefined, "fix the login")
    expect(promptId({ text: "fix the login", id: first }, "fix the login")).toBe(first)
    expect(promptId({ text: "fix the login", id: first }, "fix the logout")).not.toBe(first)
  })

  it("shows the last sessions seen of that computer for an hour, and nothing after, or from another computer", async () => {
    const { lastSessions, LAST_SESSIONS_MS } = await import("../src/store")
    const now = Date.now()
    localStorage.setItem("cnw.sessions.pc1", JSON.stringify({ at: now, sessions: [{ id: "s1", title: "One" }] }))
    expect(Object.keys(lastSessions("pc1", now))).toEqual(["s1"])
    expect(lastSessions("pc2", now)).toEqual({})
    expect(lastSessions("pc1", now + LAST_SESSIONS_MS + 1)).toEqual({})
    localStorage.setItem("cnw.sessions.pc1", "{ not json")
    expect(lastSessions("pc1", now)).toEqual({})
  })
})
