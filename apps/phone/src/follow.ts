import { useCallback, useEffect, useRef, useState, type RefObject } from "react"

/** How near the end counts as at the end, in pixels: a step's last line hidden under the bar still counts. */
export const AT_END_PX = 80

/**
 * Owner, 13 Dec: "I've lost the ability to scroll back to previous messages." A session's conversation is fetched every
 * few seconds, and each new step used to take the screen to its end wherever you were, so on a busy session you could
 * not stay scrolled up. As on the desktop, it follows the end only while you are at it. Scrolled up, it stays where you
 * are, and `behind` says new steps came in below, for a way back down.
 *
 * `end` marks the end of the conversation, inside the screen that scrolls. `session` starts it again at the end when
 * another session opens; `changed` is what new steps change (their number, the last one's text).
 */
export function useFollowEnd(end: RefObject<HTMLElement | null>, session: string, changed: readonly unknown[]) {
  const following = useRef(true)
  const [behind, setBehind] = useState(false)

  // To the very end of the screen: the message box sits below the conversation, so the end marker alone would leave
  // the last steps under it.
  const scrollToEnd = useCallback(() => {
    const scroller = end.current?.closest<HTMLElement>(".frame-main")
    if (scroller) scroller.scrollTop = scroller.scrollHeight
    else end.current?.scrollIntoView?.({ block: "end" })
  }, [end])

  const toEnd = useCallback(() => {
    following.current = true
    setBehind(false)
    scrollToEnd()
  }, [scrollToEnd])

  // Where you are, as you scroll: at the end, or reading further up.
  useEffect(() => {
    const scroller = end.current?.closest<HTMLElement>(".frame-main")
    if (!scroller) return
    const onScroll = () => {
      const atEnd = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= AT_END_PX
      following.current = atEnd
      if (atEnd) setBehind(false)
    }
    scroller.addEventListener("scroll", onScroll, { passive: true })
    return () => scroller.removeEventListener("scroll", onScroll)
  }, [end, session])

  // Another session opens at its end.
  useEffect(() => {
    toEnd()
  }, [session, toEnd])

  // New steps: followed when you are at the end, otherwise noted.
  useEffect(() => {
    if (following.current) scrollToEnd()
    else setBehind(true)
  }, [...changed])

  return { behind, toEnd }
}
