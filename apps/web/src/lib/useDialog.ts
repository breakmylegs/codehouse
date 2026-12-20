import { useEffect, useRef, type KeyboardEvent, type RefObject } from "react"

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Review, 19 Dec (Windows 4, 5 and 8): what every dialog does with the keyboard. Focus moves into it when it opens
 * (to the element marked data-autofocus, else the first control), Tab stays inside it, Esc closes it, and focus goes
 * back to where it was when it closes. Spread the returned onKeyDown on the dialog element.
 */
export function useDialog(box: RefObject<HTMLElement | null>, onClose: () => void): { onKeyDown: (e: KeyboardEvent) => void } {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    const el = box.current
    const first = el?.querySelector<HTMLElement>("[data-autofocus]") ?? el?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? el)?.focus?.()
    return () => {
      if (back?.isConnected) back.focus?.()
    }
  }, [box])
  return {
    onKeyDown: (e) => {
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        close.current()
        return
      }
      if (e.key !== "Tab") return
      const all = [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
      if (!all.length) return
      const first = all[0]!
      const last = all.at(-1)!
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    },
  }
}
