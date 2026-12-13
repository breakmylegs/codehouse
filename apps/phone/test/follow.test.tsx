// @vitest-environment jsdom
// Owner, 13 Dec: "I've lost the ability to scroll back to previous messages." The conversation is fetched every few
// seconds; new steps follow the end only while you are at it, so scrolled up you stay where you are.
import { act, cleanup, render, screen } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, describe, expect, it } from "vitest"
import { AT_END_PX, useFollowEnd } from "../src/follow"

afterEach(cleanup)

function Conversation({ session, steps }: { session: string; steps: string[] }) {
  const end = useRef<HTMLDivElement>(null)
  const { behind, toEnd } = useFollowEnd(end, session, [steps.length, steps.at(-1)])
  return (
    <main className="frame-main" data-testid="scroller">
      {steps.map((t, i) => (
        <p key={i}>{t}</p>
      ))}
      <div ref={end} />
      {behind ? <button onClick={toEnd}>Newest</button> : null}
    </main>
  )
}

/**
 * A 5000 px screen with a 600 px view. `at(px)` puts it that far above its end, as a scroll by hand would; `jumps`
 * counts the times Codehouse moved it to the end.
 */
function screenOf(el: HTMLElement) {
  let top = 4400
  const s = { jumps: 0 }
  Object.defineProperty(el, "scrollHeight", { value: 5000, configurable: true })
  Object.defineProperty(el, "clientHeight", { value: 600, configurable: true })
  Object.defineProperty(el, "scrollTop", {
    configurable: true,
    get: () => top,
    set: (v: number) => {
      top = Math.min(v, 4400)
      if (top === 4400) s.jumps++
    },
  })
  return Object.assign(s, {
    at(fromEnd: number) {
      top = 4400 - fromEnd
      el.dispatchEvent(new Event("scroll"))
    },
  })
}

describe("the phone's conversation while a session works", () => {
  it("follows new steps while you are at the end, the message box included", () => {
    const { rerender } = render(<Conversation session="s1" steps={["a"]} />)
    const s = screenOf(screen.getByTestId("scroller"))
    act(() => s.at(AT_END_PX - 10))
    rerender(<Conversation session="s1" steps={["a", "b"]} />)
    expect(s.jumps).toBe(1)
    expect(screen.queryByText("Newest")).toBeNull()
  })

  it("stays where you are when you have scrolled back, and offers the way down", () => {
    const { rerender } = render(<Conversation session="s1" steps={["a"]} />)
    const s = screenOf(screen.getByTestId("scroller"))
    act(() => s.at(2000))
    rerender(<Conversation session="s1" steps={["a", "b"]} />)
    rerender(<Conversation session="s1" steps={["a", "b", "c"]} />)
    expect(s.jumps).toBe(0)
    act(() => screen.getByText("Newest").click())
    expect(s.jumps).toBe(1)
    expect(screen.queryByText("Newest")).toBeNull()
  })

  it("opens another session at its end", () => {
    const { rerender } = render(<Conversation session="s1" steps={["a"]} />)
    const s = screenOf(screen.getByTestId("scroller"))
    act(() => s.at(2000))
    rerender(<Conversation session="s2" steps={["x"]} />)
    expect(s.jumps).toBeGreaterThanOrEqual(1)
  })
})
