import { useEffect, useRef, useState } from "react"
import { APPEARANCE_EVENT, readAppearance } from "../lib/appearance"
import { PAGES } from "../lib/commands"
import { titleStatus } from "../lib/titleStatus"
import { useStore } from "../store"

/**
 * One place that tells a screen reader what arrived (W1-12): a new request waiting on you, and what happened lately
 * (a turn that finished or failed, Claude telling you something). Each is said once, politely, so it never
 * interrupts what you are reading or typing. Settings, Appearance chooses how much is said (T-057), and can put
 * "Needs you" or "Working" at the start of the window title, never naming a command, a file or a project.
 */
export function Announcer() {
  const pending = useStore((s) => s.pending)
  const notices = useStore((s) => s.notices)
  const sessions = useStore((s) => s.sessions)
  const route = useStore((s) => s.route)
  const [said, setSaid] = useState("")
  const [changed, setChanged] = useState(0)
  useEffect(() => {
    const on = () => setChanged((n) => n + 1)
    window.addEventListener(APPEARANCE_EVENT, on)
    return () => window.removeEventListener(APPEARANCE_EVENT, on)
  }, [])
  const seenRequests = useRef<Set<string> | undefined>(undefined)
  const lastNotice = useRef<string | undefined>(undefined)
  useEffect(() => {
    const ids = Object.keys(pending)
    // What was already there when the window opened is not news.
    if (!seenRequests.current) {
      seenRequests.current = new Set(ids)
      return
    }
    const fresh = ids.filter((id) => !seenRequests.current!.has(id))
    for (const id of ids) seenRequests.current.add(id)
    const v = fresh.map((id) => pending[id]).at(-1)
    if (!v || readAppearance().announce === "off") return
    const what =
      v.request.toolName === "Bash" || v.request.toolName === "PowerShell"
        ? "Run shell command"
        : v.request.toolName
    setSaid(
      fresh.length > 1
        ? `${fresh.length} new requests are waiting on you.`
        : `New request waiting on you: ${what}, in ${v.request.project}.`,
    )
  }, [pending])
  useEffect(() => {
    const top = notices[0]
    if (lastNotice.current === undefined) {
      lastNotice.current = top?.id ?? ""
      return
    }
    if (!top || top.id === lastNotice.current) return
    lastNotice.current = top.id
    if (readAppearance().announce === "all") setSaid(top.text)
  }, [notices])
  useEffect(() => {
    const status = readAppearance().titleStatus
      ? titleStatus(Object.values(sessions), Object.keys(pending).length)
      : undefined
    // UX audit, 18 Dec: the page's name first, so the taskbar, Alt+Tab and a screen reader can tell pages apart. Never a
    // session, project or file name (anyone looking at the screen sees the title).
    // Persona round, 20 Dec: New session and All sessions open one page, headed Sessions; the title said "New session".
    const page =
      (route === "sessions" ? "Sessions" : undefined) ??
      PAGES.find((p) => p.route === route)?.label ??
      (route === "first-run" || route === "setup" ? "Set up" : undefined)
    // Built here rather than by withStatus, which would take a page called "Needs you" for an earlier status.
    const base = page ? `${page} · Codehouse` : "Codehouse"
    const next = status && status !== page ? `${status} · ${base}` : base
    if (next !== document.title) document.title = next
  }, [sessions, pending, changed, route])
  return (
    <div role="status" aria-live="polite" className="sr-only" data-announcer>
      {said}
    </div>
  )
}
