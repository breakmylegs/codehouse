/**
 * Owner FI-144, through Everworld R-479 (31 Dec): "I accidentally pressed stop on codehouse. That needs to be a 2 part
 * confirm as it's an issue". A control that stops work takes two deliberate presses: the first arms it for a few
 * seconds, and its label says to press again; the second, within that time, acts. Nothing to type, so it stays fast.
 */
import { useCallback, useEffect, useRef, useState } from "react"

/** How long a first press keeps a stop control armed. */
export const ARM_MS = 4000

export function useTwoStep(ms = ARM_MS): { armed: boolean; press: (act: () => void) => void; disarm: () => void } {
  const [armed, setArmed] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const disarm = useCallback(() => {
    clearTimeout(timer.current)
    setArmed(false)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  const press = useCallback(
    (act: () => void) => {
      if (armed) {
        disarm()
        act()
        return
      }
      setArmed(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setArmed(false), ms)
    },
    [armed, disarm, ms],
  )
  return { armed, press, disarm }
}
