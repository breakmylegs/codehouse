/**
 * Owner FI-144, through Everworld R-479 (31 Dec): "I accidentally pressed stop on codehouse. That needs to be a 2 part
 * confirm as it's an issue". A control that stops work takes two deliberate presses: the first arms it for a few
 * seconds, and its label says to press again; the second, within that time, acts. Nothing to type, so it stays fast.
 *
 * REV-046 (QA-006): what a press arms is named (`what`). If it has changed by the second press (the turn ended, say),
 * the press arms the new thing and says so rather than doing something else. A second press sooner than `MIN_GAP_MS`
 * after the first is a bounce or a double tap, not a decision, and is ignored.
 */
import { useCallback, useEffect, useRef, useState } from "react"

/** How long a first press keeps a stop control armed. */
export const ARM_MS = 4000
/** A second press sooner than this after the first does nothing (REV-046 M4). */
export const MIN_GAP_MS = 400

export function useTwoStep(ms = ARM_MS): {
  armed: boolean
  armedFor: string | undefined
  /** REV-047: whether a press now would be a decision rather than a bounce (armed, and MIN_GAP_MS since). */
  settled: () => boolean
  press: (what: string, act: () => void) => void
  disarm: () => void
} {
  const [armed, setArmed] = useState<{ what: string; at: number }>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const disarm = useCallback(() => {
    clearTimeout(timer.current)
    setArmed(undefined)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  const press = useCallback(
    (what: string, act: () => void) => {
      const now = Date.now()
      if (armed && armed.what === what) {
        if (now - armed.at < MIN_GAP_MS) return
        disarm()
        act()
        return
      }
      setArmed({ what, at: now })
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setArmed(undefined), ms)
    },
    [armed, disarm, ms],
  )
  const settled = useCallback(() => armed !== undefined && Date.now() - armed.at >= MIN_GAP_MS, [armed])
  return { armed: armed !== undefined, armedFor: armed?.what, settled, press, disarm }
}
