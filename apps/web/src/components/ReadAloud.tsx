import clsx from "clsx"
import { useEffect, useRef, useState } from "react"
import { canSpeak, speak, stopSpeaking } from "../lib/speak"

/**
 * E-040: Read aloud, and Stop reading while it reads. Only on request; not shown where the system cannot speak. The
 * text can be worked out when it is pressed.
 */
export function ReadAloud({ text, what, className }: { text: string | (() => string); what: string; className?: string }) {
  const [reading, setReading] = useState(false)
  const mine = useRef(false)
  // Leaving the page stops what this button started.
  useEffect(
    () => () => {
      if (mine.current) stopSpeaking()
    },
    [],
  )
  if (!canSpeak()) return null
  return (
    <button
      type="button"
      className={clsx("copy-btn", className)}
      aria-pressed={reading}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (reading) return stopSpeaking()
        mine.current = true
        if (
          speak(typeof text === "function" ? text() : text, () => {
            mine.current = false
            setReading(false)
          })
        )
          setReading(true)
      }}
    >
      {/* UX audit, 19 Dec: named by what it shows, then what it reads, for a screen reader. */}
      {reading ? "Stop reading" : "Read aloud"}
      <span className="sr-only">: {what}</span>
    </button>
  )
}
