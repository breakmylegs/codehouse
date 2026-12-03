import { create } from "zustand"

/**
 * E-031 (enhancements rank 31, 3 Dec; ADR 0067): side tasks a session suggested (the Companion's suggest_task), as
 * cards above its prompt box: Start makes a new session in the same folder that begins with the suggested prompt, Drop
 * forgets it. Nothing starts by itself. Kept for as long as the window is open.
 */
export interface Suggestion {
  id: string
  title: string
  prompt: string
  why?: string
}

interface SuggestionsState {
  bySession: Record<string, Suggestion[]>
  add: (sessionId: string, s: Suggestion) => void
  drop: (sessionId: string, id: string) => void
}

/** One suggestion from a session event, or nothing when it is not one. */
export function suggestionOf(data: Record<string, unknown>): Suggestion | undefined {
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "")
  const id = str(data.id, 80)
  const title = str(data.title, 120)
  const prompt = str(data.prompt, 4000)
  if (!id || !title || !prompt) return undefined
  const why = str(data.why, 300)
  return { id, title, prompt, ...(why ? { why } : {}) }
}

export const useSuggestions = create<SuggestionsState>((set, get) => ({
  bySession: {},
  add: (sessionId, s) => {
    const list = get().bySession[sessionId] ?? []
    if (list.some((x) => x.id === s.id)) return
    set({ bySession: { ...get().bySession, [sessionId]: [...list, s].slice(-10) } })
  },
  drop: (sessionId, id) => set({ bySession: { ...get().bySession, [sessionId]: (get().bySession[sessionId] ?? []).filter((x) => x.id !== id) } }),
}))
