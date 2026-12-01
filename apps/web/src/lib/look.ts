import { useEffect, useState } from "react"
/**
 * The owner, 25 Nov: "I like the apple style interface that David's commits have done. I want the apple style
 * interface on the windows version." The Mac's look (mac-standard.css: the palette, type, controls, the glass sidebar,
 * menus and notices, the grouped rows) on Windows too. Later the same day: "I want as little drift between the mac and
 * windows version as possible. Mac features will always take the priority when it comes to menu layout, themes and
 * style." So Windows always has it, and the Codehouse look is no longer offered (a kept "codehouse" is read and set
 * aside). Windows high contrast still takes over: while it is on, the page shows the colours you set in Windows.
 */
export type Look = "soft" | "apple"
/**
 * Owner, 1 Dec: "I love the look and feel of this app [Chunk] ... the softer colour palette." Soft is the new usual look
 * on the Mac and Windows alike (soft.css, over the Apple layer it builds on); Apple style stays in Settings, Appearance.
 */
export const DEFAULT_LOOK: Look = "soft"
const KEY = "codeh:look"
export const LOOK_EVENT = "codeh-look"

/** The look you chose: Apple style if you chose it, otherwise Soft. A "codehouse" an earlier version kept is Soft now. */
export function readLook(): Look {
  try {
    return localStorage.getItem(KEY) === "apple" ? "apple" : DEFAULT_LOOK
  } catch {
    return DEFAULT_LOOK
  }
}

export function saveLook(look: Look): void {
  try {
    localStorage.setItem(KEY, look)
  } catch {
    // private mode: the look lasts until the window closes
  }
  window.dispatchEvent(new Event(LOOK_EVENT))
}

const forcedColours = (): boolean => globalThis.matchMedia?.("(forced-colors: active)").matches === true

/**
 * Marks the page for the look, on the Mac and Windows alike (owner, 25 Nov: as little drift as possible). High contrast
 * takes over from either: while it is on, the page shows the colours you set in the system.
 */
export function applyLook(
  root: HTMLElement = document.documentElement,
  look: Look = readLook(),
  forced: boolean = forcedColours(),
): void {
  if (forced) delete root.dataset.look
  else root.dataset.look = look
}

/** Applies the look now, and again when you choose another or turn high contrast on or off. */
export function watchLook(root: HTMLElement = document.documentElement): () => void {
  const again = () => applyLook(root)
  again()
  const q = globalThis.matchMedia?.("(forced-colors: active)")
  q?.addEventListener?.("change", again)
  window.addEventListener(LOOK_EVENT, again)
  return () => {
    q?.removeEventListener?.("change", again)
    window.removeEventListener(LOOK_EVENT, again)
  }
}

/** The look as React state, following a new choice at once: the Soft look also lays the window out as Chunk does. */
export function useLook(): Look {
  const [look, setLook] = useState<Look>(readLook)
  useEffect(() => {
    const again = () => setLook(readLook())
    window.addEventListener(LOOK_EVENT, again)
    return () => window.removeEventListener(LOOK_EVENT, again)
  }, [])
  return look
}
