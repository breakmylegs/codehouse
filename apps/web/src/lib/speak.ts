/**
 * E-040: reading aloud through the system voice (the browser's speech synthesis, which uses the voices the system
 * has). Only on request: nothing is ever read by itself. One thing at a time: starting another stops the last.
 */

/** Whether this window can speak. */
export const canSpeak = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined"

/** The longest text read at once; a longer one is cut, and says so. */
export const MAX_SPOKEN = 6000

/**
 * Text as it is better heard: a code block is named rather than spelled out, an address is "a link", and Markdown's
 * marks are taken out.
 */
export function forSpeech(text: string): string {
  let t = text
    .replace(/```[\s\S]*?(```|$)/g, " (a code block) ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "a link")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
    .replace(/(^|\W)[*_](\S.*?)[*_](?=\W|$)/g, "$1$2")
    .replace(/\|/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim()
  if (t.length > MAX_SPOKEN) t = `${t.slice(0, MAX_SPOKEN)}. The rest is not read aloud.`
  return t
}

let current: SpeechSynthesisUtterance | undefined

/** Reads `text` aloud, stopping anything already being read; `onEnd` runs when it ends or is stopped. */
export function speak(text: string, onEnd?: () => void): boolean {
  if (!canSpeak()) return false
  stopSpeaking()
  const u = new SpeechSynthesisUtterance(forSpeech(text))
  u.lang = document.documentElement.lang || navigator.language || "en-GB"
  const done = () => {
    if (current === u) current = undefined
    onEnd?.()
  }
  u.onend = done
  u.onerror = done
  current = u
  window.speechSynthesis.speak(u)
  return true
}

/** Stops whatever is being read. */
export function stopSpeaking(): void {
  if (!canSpeak()) return
  const was = current
  current = undefined
  window.speechSynthesis.cancel()
  was?.onend?.(new Event("end") as SpeechSynthesisEvent)
}
