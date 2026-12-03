import type { SessionInfo } from "@gatehouse/shared/ws-protocol"

/**
 * O34: a chat in Ask about code offering a prompt to its code session (the Companion's offer_to_session, held by the
 * rule session-handoff; only you, on the desktop, approve it). What every surface needs to show it: the offer itself,
 * who offers it to whom, and a one-line summary for notifications.
 */
export const OFFER_TOOL = "mcp__companion__offer_to_session"

export interface Offer {
  prompt: string
  why: string
}

/** The offer in a request's input, or undefined when the request is not one. */
export function readOffer(toolName: string, input: unknown): Offer | undefined {
  if (toolName !== OFFER_TOOL || !input || typeof input !== "object") return undefined
  const i = input as Record<string, unknown>
  if (typeof i.prompt !== "string") return undefined
  return { prompt: i.prompt, why: typeof i.why === "string" ? i.why.trim() : "" }
}

type Named = Pick<SessionInfo, "title" | "project" | "about">

/** Which chat offers it, and which code session it goes to, by their titles. */
export function offerNames(chatId: string, sessions: Record<string, Named | undefined>): { from: string; to: string } {
  const chat = sessions[chatId]
  const target = chat?.about ? (sessions[chat.about.id]?.title ?? chat.about.title) : undefined
  return {
    from: chat ? `the chat "${chat.title ?? chat.project}"` : "an Ask about code chat",
    to: target ? `the code session "${target}"` : "its code session",
  }
}

/** Whether redaction took something out (the redactor marks each place [REDACTED:kind]). */
export const isRedacted = (text: string) => /\[REDACTED:[\w-]+\]/.test(text)

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** One line for a notification: who offers it to whom, the prompt's first line and the why, each kept short. */
export function offerSummary(offer: Offer, names: { from: string; to: string }): string {
  const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 3)}...` : s)
  const first = offer.prompt.split(/\r?\n/).find((l) => l.trim())?.trim() ?? ""
  return `${cap(names.from)} offers a prompt to ${names.to}: "${short(first, 90)}"${offer.why ? `. Why: ${short(offer.why, 120)}` : ""}`
}
