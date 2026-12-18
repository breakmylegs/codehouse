import { useSyncExternalStore } from "react"

/**
 * Owner, 18 Dec: "I cant expand the pane to give me more room to see the content". The side panel of a session (Ask,
 * Details, Changes and the rest) was a fixed 290 px. Its left edge can now be dragged, or moved with the arrow keys
 * when it has focus; Home puts it back. One width for every session's panel, kept for next time.
 */
export const SIDE_DEFAULT = 290
export const SIDE_MIN = 240
export const SIDE_MAX = 960
const KEY = "gatehouse.sidePanelWidth"
const STEP = 24

const clamp = (w: number, room = Infinity) =>
  Math.round(Math.max(SIDE_MIN, Math.min(w, SIDE_MAX, Math.max(SIDE_MIN, room * 0.7))))

function read(): number {
  try {
    const n = Number(localStorage.getItem(KEY))
    return Number.isFinite(n) && n > 0 ? clamp(n) : SIDE_DEFAULT
  } catch {
    return SIDE_DEFAULT
  }
}

let width = read()
const listeners = new Set<() => void>()

export function setSideWidth(w: number, room?: number): void {
  width = clamp(w, room)
  try {
    if (width === SIDE_DEFAULT) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, String(width))
  } catch {
    // storage blocked: it holds until the window reloads
  }
  for (const l of listeners) l()
}

export function useSideWidth(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => width,
  )
}

/** The panel's left edge, to drag or move with the keyboard. */
export function SideResizer({ label }: { label: string }) {
  const w = useSideWidth()
  // A pane not laid out (hidden, or measured as 0) sets no limit of its own.
  const room = (el: Element) => el.closest(".pane-body")?.getBoundingClientRect().width || Infinity
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Width of ${label}`}
      aria-valuemin={SIDE_MIN}
      aria-valuemax={SIDE_MAX}
      aria-valuenow={w}
      tabIndex={0}
      title="Drag to make this panel wider or narrower (arrow keys too; Home puts it back)"
      className="side-resizer"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        const el = e.currentTarget
        el.setPointerCapture(e.pointerId)
        const x0 = e.clientX
        const w0 = w
        const space = room(el)
        const move = (m: PointerEvent) => setSideWidth(w0 - (m.clientX - x0), space)
        const up = () => {
          el.removeEventListener("pointermove", move)
          el.removeEventListener("pointerup", up)
          el.removeEventListener("pointercancel", up)
        }
        el.addEventListener("pointermove", move)
        el.addEventListener("pointerup", up)
        el.addEventListener("pointercancel", up)
      }}
      onDoubleClick={() => setSideWidth(SIDE_DEFAULT)}
      onKeyDown={(e) => {
        const space = room(e.currentTarget)
        // The panel is on the right: Left makes it wider, Right narrower.
        if (e.key === "ArrowLeft") setSideWidth(w + STEP, space)
        else if (e.key === "ArrowRight") setSideWidth(w - STEP, space)
        else if (e.key === "Home") setSideWidth(SIDE_DEFAULT)
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
    />
  )
}
