// Review, 19 Dec: /agent is open to the internet, and a connection that never signed its challenge stayed open for good.
import { afterEach, describe, expect, it, vi } from "vitest"
import { AGENT_HELLO_MS, Hub } from "../src/hub.js"

afterEach(() => {
  vi.useRealTimers()
})

describe("a computer's connection that never proves itself", () => {
  it("is closed when its time to sign the challenge runs out", () => {
    vi.useFakeTimers()
    const hub = new Hub(() => [])
    const closed: Array<number | undefined> = []
    hub.agentOpened({ send: () => undefined, close: (code) => void closed.push(code) })
    vi.advanceTimersByTime(AGENT_HELLO_MS - 1)
    expect(closed).toEqual([])
    vi.advanceTimersByTime(2)
    expect(closed).toEqual([4408])
  })
})
