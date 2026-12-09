import clsx from "clsx"
import { type ReactNode, useLayoutEffect, useRef, useState } from "react"

/**
 * Owner, 9 Dec (ADR 0087): on a phone, everything that opens sits on top of the page, never in it. One sheet for all
 * of them: a <dialog> opened with showModal(), so it is in the browser's top layer, placed against the screen whatever
 * its ancestors are (a pane's container query, a blurred bar, a transform). The browser draws the backdrop and makes
 * the rest of the page inert, which is the focus trap. It closes with Esc, a tap on the backdrop, or a swipe down on
 * its handle, and keeps clear of the safe areas and the keyboard.
 *
 *   sheet   up from the foot, as tall as it needs, at most most of the screen (Panels, a side panel, a search)
 *   full    the whole screen (a file you opened)
 *   action  a short list of choices up from the foot, with Cancel (a menu)
 */
export function PhoneSheet({
  label,
  title,
  onClose,
  kind = "sheet",
  closeLabel,
  className,
  children,
}: {
  /** What a screen reader calls it. */
  label: string
  /** A heading drawn at its top, with a Close button beside it. None: the handle only. */
  title?: ReactNode
  onClose: () => void
  kind?: "sheet" | "full" | "action"
  /** The close button's words: Close, or Cancel under a list of choices. */
  closeLabel?: string
  className?: string
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [drag, setDrag] = useState(0)
  const start = useRef<{ y: number; at: number } | undefined>(undefined)

  useLayoutEffect(() => {
    const d = dialog.current
    if (!d) return
    // The top layer where the browser has it; an older one (and jsdom) gets an open dialog in place.
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal()
    } else d.setAttribute("open", "")
    return () => {
      if (typeof d.close === "function" && d.open) d.close()
    }
  }, [])

  const down = (e: React.PointerEvent) => {
    start.current = { y: e.clientY, at: performance.now() }
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    if (start.current) setDrag(Math.max(0, e.clientY - start.current.y))
  }
  const up = (e: React.PointerEvent) => {
    const s = start.current
    start.current = undefined
    if (!s) return
    const dy = e.clientY - s.y
    const fast = dy / Math.max(1, performance.now() - s.at) > 0.6
    setDrag(0)
    // Far enough, or a quick flick: away. Otherwise it springs back.
    if (dy > 90 || (dy > 24 && fast)) onClose()
  }

  return (
    <dialog
      ref={dialog}
      aria-label={label}
      className={clsx("phone-sheet-dialog", `phone-sheet-${kind}`, className)}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      // A tap on the backdrop lands on the dialog itself; one on what it holds lands on that.
      onClick={(e) => {
        if (e.target === dialog.current) onClose()
      }}
    >
      <div
        className="phone-sheet-box"
        style={drag ? { transform: `translateY(${drag}px)`, transition: "none" } : undefined}
      >
        {kind === "full" ? null : (
          <div
            className="phone-sheet-grab"
            aria-hidden="true"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          />
        )}
        {/* A full sheet holds something with its own Close (the viewer): its top bar only when it is given a title. */}
        {title !== undefined ? (
          <div
            className="phone-sheet-top"
            onPointerDown={kind === "full" ? undefined : down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          >
            <h2 className="phone-sheet-title">{title}</h2>
            <button type="button" className="btn" onClick={onClose}>
              {closeLabel ?? "Close"}
            </button>
          </div>
        ) : null}
        <div className="phone-sheet-body">{children}</div>
        {kind === "action" && title === undefined ? (
          <button type="button" className="btn phone-sheet-cancel" onClick={onClose}>
            {closeLabel ?? "Cancel"}
          </button>
        ) : null}
      </div>
    </dialog>
  )
}
