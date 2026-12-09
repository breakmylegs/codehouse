import { useEffect, useSyncExternalStore } from "react"
import type { RailMode } from "./railMode"

/**
 * O55 (owner, 25 Nov): the phone layout, by the size of the window (and a finger for a pointer), never by where the
 * page came from, so it is the same through Neighbourhood Watch, in a narrow window, on the Mac and on Windows. A phone
 * in portrait, or any window 640 px wide or less; a phone on its side, a coarse pointer in at most 960 by 520.
 * `docs/design/phone-layout.md` has the screens.
 */
export const PHONE_QUERY = "(max-width: 640px), (pointer: coarse) and (max-width: 960px) and (max-height: 520px)"

const query = (): MediaQueryList | undefined =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(PHONE_QUERY) : undefined

const subscribe = (f: () => void) => {
  const q = query()
  q?.addEventListener?.("change", f)
  return () => q?.removeEventListener?.("change", f)
}
const isPhone = () => query()?.matches === true

/** Whether the phone layout is on now; it follows the window as it turns or is resized. */
export const usePhone = (): boolean => useSyncExternalStore(subscribe, isPhone, () => false)

/** Marks the root element, for the phone styles (`phone.css`) to apply only while the phone layout is on. */
export function usePhoneMark(phone: boolean): void {
  useEffect(() => {
    const root = document.documentElement
    if (!phone) {
      delete root.dataset.layout
      return
    }
    root.dataset.layout = "phone"
    return startPhoneFrame()
  }, [phone])
}

/** The frame's measures, as CSS variables on the root element. */
export const FRAME_VARS = ["--frame-h", "--frame-top", "--frame-bottom"] as const
/** Taller than this, the part of the window the visual viewport leaves out is a keyboard, not a toolbar settling. */
const KEYBOARD_PX = 80

/**
 * Owner, 9 Dec (ADR 0087): the phone's app frame. The page is pinned to the screen and only its lists scroll; the frame
 * is sized from the visual viewport, so with the keyboard up the prompt box sits just above it. Safari ignores
 * interactive-widget=resizes-content, so the keyboard shifts the visual viewport instead of shrinking the page: the
 * frame follows its height and offset. With the keyboard gone the frame goes back to the top, whatever offsetTop says:
 * iOS 26 is reported to leave it above 0 after the keyboard closes. Returns the way to stop.
 */
export function startPhoneFrame(win: Window = window): () => void {
  const root = win.document.documentElement
  const vv = win.visualViewport
  let raf = 0
  const apply = () => {
    raf = 0
    const full = win.innerHeight
    const h = vv ? Math.min(vv.height, full) : full
    const keyboard = full - h > KEYBOARD_PX
    const top = keyboard && vv ? Math.max(0, Math.min(vv.offsetTop, full - h)) : 0
    root.style.setProperty("--frame-h", `${Math.round(h)}px`)
    root.style.setProperty("--frame-top", `${Math.round(top)}px`)
    root.style.setProperty("--frame-bottom", `${Math.max(0, Math.round(full - h - top))}px`)
    // Pinned: a page that scrolled when a box took focus goes back once the keyboard is down.
    if (!keyboard && (win.scrollY || win.scrollX)) win.scrollTo(0, 0)
  }
  const soon = () => {
    if (!raf) raf = win.requestAnimationFrame(apply)
  }
  // The keyboard animates away after a box loses focus: measured again once it has.
  let settle: ReturnType<typeof setTimeout> | undefined
  const afterBlur = () => {
    clearTimeout(settle)
    settle = setTimeout(apply, 350)
  }
  apply()
  vv?.addEventListener("resize", soon)
  vv?.addEventListener("scroll", soon)
  win.addEventListener("resize", soon)
  win.addEventListener("orientationchange", soon)
  win.document.addEventListener("focusout", afterBlur)
  return () => {
    vv?.removeEventListener("resize", soon)
    vv?.removeEventListener("scroll", soon)
    win.removeEventListener("resize", soon)
    win.removeEventListener("orientationchange", soon)
    win.document.removeEventListener("focusout", afterBlur)
    if (raf) win.cancelAnimationFrame(raf)
    clearTimeout(settle)
    for (const v of FRAME_VARS) root.style.removeProperty(v)
  }
}

/** The list the Sessions screen shows on a phone: coding sessions, or your Ask about code questions. */
let list: RailMode = "code"
const LIST_EVENT = "codeh:phone-list"
export function setPhoneList(side: RailMode): void {
  if (list === side) return
  list = side
  window.dispatchEvent(new Event(LIST_EVENT))
}
const subscribeList = (f: () => void) => {
  window.addEventListener(LIST_EVENT, f)
  return () => window.removeEventListener(LIST_EVENT, f)
}
export const usePhoneList = (): RailMode => useSyncExternalStore(subscribeList, () => list, () => "code")
