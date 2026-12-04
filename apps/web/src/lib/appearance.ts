import { useSyncExternalStore } from "react"
import type { Detail } from "./paneView"
import type { Announce } from "./titleStatus"

/**
 * How the window looks, from Settings, General, Appearance (owner, 4 Nov: Claude's desktop app has these). Kept in the
 * window's storage like the theme, applied as CSS variables on the page, and never sent to the Host.
 */
export interface Appearance {
  /** How wide a conversation runs. */
  width: "narrow" | "wide"
  /** "reduced" turns movement off whatever Windows says; "system" follows Windows. */
  motion: "system" | "reduced"
  /** A monospace font for code, files, diffs and the terminal; empty for the usual Cascadia Mono. */
  codeFont: string
  /** The code text size in pixels; 0 for each place's usual size. */
  codeSize: number
  /** The text size a pane opens at, as a percentage, until you change that pane. */
  textSize: 90 | 100 | 115 | 130
  /** How much of the work a pane shows when it opens, until you change that pane. */
  detail: Detail
  /** T-057: what a screen reader is told: new requests and what happened, only new requests, or nothing. */
  announce: Announce
  /** T-057: "Needs you" or "Working" at the start of the window title. Off until you turn it on. */
  titleStatus: boolean
  /** D-093: presets that lighten the load: plans a step at a time, no movement, fewer panels, one task at a time. */
  load: LoadPreset[]
  /**
   * E-050: letter, word and line spacing for conversations and diffs: the usual, a little more, or the text spacing
   * WCAG 2.2 asks a page to allow (1.4.12: line height 1.5, letters 0.12 em, words 0.16 em, paragraphs 2 em).
   */
  spacing: Spacing
  /** E-050: a reading font for conversations, from the system's own fonts; "" for the usual one. */
  readingFont: ReadingFont
}

export type Spacing = "usual" | "relaxed" | "wcag"
export type ReadingFont = "" | "verdana" | "georgia" | "comic"
/** The system fonts a reading font names, each with fallbacks the Mac and Windows both have. */
export const READING_FONTS: Record<Exclude<ReadingFont, "">, string> = {
  verdana: 'Verdana, Tahoma, "Segoe UI", sans-serif',
  georgia: 'Georgia, "Times New Roman", serif',
  comic: '"Comic Sans MS", "Comic Neue", "Chalkboard SE", sans-serif',
}

export type LoadPreset = "chunked" | "calm" | "fewer" | "focus"
export const LOAD_PRESETS: LoadPreset[] = ["chunked", "calm", "fewer", "focus"]

export const DEFAULT_APPEARANCE: Appearance = {
  width: "narrow",
  motion: "system",
  codeFont: "",
  codeSize: 0,
  textSize: 100,
  detail: "normal",
  announce: "all",
  titleStatus: false,
  load: [],
  spacing: "usual",
  readingFont: "",
}

export const CODE_SIZES = [0, 11, 12, 13, 14, 15, 16] as const
const KEY = "gatehouse.appearance"
export const APPEARANCE_EVENT = "gatehouse-appearance"
const WIDTH = { narrow: "860px", wide: "1200px" } as const

/** A font name with nothing that could break out of the CSS value: letters, digits, spaces and hyphens. */
export const cleanFont = (name: string): string =>
  name
    .replace(/[^\p{L}\p{N} -]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)

/** What was kept, read tolerantly: anything unknown or unreadable is the usual look. */
export function readAppearance(): Appearance {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Appearance> | null
    const d = DEFAULT_APPEARANCE
    return {
      width: v?.width === "wide" ? "wide" : d.width,
      motion: v?.motion === "reduced" ? "reduced" : d.motion,
      codeFont: typeof v?.codeFont === "string" ? cleanFont(v.codeFont) : d.codeFont,
      codeSize: CODE_SIZES.includes(v?.codeSize as (typeof CODE_SIZES)[number])
        ? (v!.codeSize as number)
        : d.codeSize,
      textSize: [90, 100, 115, 130].includes(v?.textSize as number)
        ? (v!.textSize as Appearance["textSize"])
        : d.textSize,
      detail: v?.detail === "summary" || v?.detail === "verbose" ? v.detail : d.detail,
      announce: v?.announce === "requests" || v?.announce === "off" ? v.announce : d.announce,
      titleStatus: v?.titleStatus === true,
      load: Array.isArray(v?.load) ? LOAD_PRESETS.filter((p) => (v.load as unknown[]).includes(p)) : [],
      spacing: v?.spacing === "relaxed" || v?.spacing === "wcag" ? v.spacing : d.spacing,
      readingFont: v?.readingFont === "verdana" || v?.readingFont === "georgia" || v?.readingFont === "comic" ? v.readingFont : d.readingFont,
    }
  } catch {
    return DEFAULT_APPEARANCE
  }
}

/** Puts it on the page: the transcript width, the code font and size, and whether movement is off. */
export function applyAppearance(a: Appearance, root: HTMLElement = document.documentElement): void {
  root.style.setProperty("--transcript-width", WIDTH[a.width])
  const font = cleanFont(a.codeFont)
  if (font)
    root.style.setProperty(
      "--font-code",
      `"${font}", "Cascadia Mono", Consolas, ui-monospace, "SF Mono", Menlo, monospace`, // Mac fork: SF Mono, Menlo
    )
  else root.style.removeProperty("--font-code")
  if (a.codeSize) root.style.setProperty("--code-size", `${a.codeSize}px`)
  else root.style.removeProperty("--code-size")
  if (a.codeSize) root.dataset.codeSize = ""
  else delete root.dataset.codeSize
  // D-093: Calm turns movement off as Reduce does; the rest are read from data-load by the stylesheet and the page.
  if (a.motion === "reduced" || a.load.includes("calm")) root.dataset.motion = "reduced"
  else delete root.dataset.motion
  if (a.load.length) root.dataset.load = a.load.join(" ")
  else delete root.dataset.load
  // E-050: reading comfort, read by the stylesheet from data-spacing and --font-reading.
  if (a.spacing !== "usual") root.dataset.spacing = a.spacing
  else delete root.dataset.spacing
  if (a.readingFont) root.style.setProperty("--font-reading", READING_FONTS[a.readingFont])
  else root.style.removeProperty("--font-reading")
}

const subscribeAppearance = (f: () => void) => {
  window.addEventListener(APPEARANCE_EVENT, f)
  return () => window.removeEventListener(APPEARANCE_EVENT, f)
}
const loadKey = () => readAppearance().load.join(" ")
/** D-093: whether a load preset is on, kept up to date as Settings change it. */
export function useLoadPreset(p: LoadPreset): boolean {
  return useSyncExternalStore(subscribeAppearance, loadKey).split(" ").includes(p)
}

export function saveAppearance(a: Appearance): void {
  try {
    const same = (Object.keys(DEFAULT_APPEARANCE) as Array<keyof Appearance>).every(
      (k) => JSON.stringify(a[k]) === JSON.stringify(DEFAULT_APPEARANCE[k]),
    )
    if (same) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(a))
  } catch {
    // storage blocked: the choice lasts until the window closes
  }
  applyAppearance(a)
  // What reads it as it goes (the announcer and the title) picks the change up at once.
  if (typeof window !== "undefined") window.dispatchEvent(new Event(APPEARANCE_EVENT))
}
