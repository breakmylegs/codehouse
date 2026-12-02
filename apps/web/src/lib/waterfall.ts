import type { Decision } from "./decision"
import type { Item } from "./transcript"

/**
 * E-028 (enhancements rank 28, 2 Dec; ADR 0064): where a turn's time went, so a slow session is told apart: the model,
 * each tool, or waiting for you. From the times the window already keeps: when each item arrived, when each tool's
 * result came back, and when a person decided a call. Nothing new is recorded or sent. History read back carries no
 * times, so only turns seen live are shown.
 */
export type PartKind = "model" | "tool" | "you"

export interface Part {
  kind: PartKind
  /** "Bash npm test", "Claude", "your decision on Bash". */
  label: string
  ms: number
}

export interface Turn {
  start: number
  end: number
  ms: number
  /** In time order, with what is left over as the model's own time. */
  parts: Part[]
  /** The three longest steps, longest first. */
  slowest: Part[]
}

const HUMAN = /^human/

const what = (t: Extract<Item, { kind: "tool" }>) => {
  const i = t.input
  const s = typeof i.command === "string" ? i.command : typeof i.file_path === "string" ? i.file_path.split(/[\\/]/).pop() : typeof i.url === "string" ? i.url : typeof i.pattern === "string" ? i.pattern : ""
  return s ? `${t.name} ${s.slice(0, 60)}` : t.name
}

/** The turns seen live, each from your message (or the last result) to its result, newest last. */
export function waterfall(items: readonly Item[], decisions: Readonly<Record<string, Decision>> = {}): Turn[] {
  const turns: Turn[] = []
  let start: number | undefined
  let tools: Array<Extract<Item, { kind: "tool" }>> = []
  for (const it of items) {
    if (it.kind === "user" && it.at !== undefined && start === undefined) {
      start = it.at
      tools = []
    } else if (it.kind === "tool" && start !== undefined && !it.subagent) tools.push(it)
    else if (it.kind === "result" && start !== undefined && it.at !== undefined) {
      const end = it.at
      const parts: Part[] = []
      let busy = 0
      for (const t of tools) {
        const from = t.at
        const to = t.result?.doneAt
        if (from === undefined || to === undefined || to < from) continue
        const d = decisions[t.toolUseId]
        // The time until a person decided is yours; the rest, the tool's own.
        const waited = d && HUMAN.test(String(d.decidedBy)) && d.at > from && d.at <= to ? d.at - from : 0
        if (waited) parts.push({ kind: "you", label: `your decision on ${t.name}`, ms: waited })
        parts.push({ kind: "tool", label: what(t), ms: to - from - waited })
        busy += to - from
      }
      const ms = Math.max(0, end - start)
      const model = Math.max(0, ms - busy)
      const all = [{ kind: "model" as const, label: "Claude", ms: model }, ...parts]
      turns.push({ start, end, ms, parts: all, slowest: [...all].sort((a, b) => b.ms - a.ms).slice(0, 3) })
      start = undefined
    }
  }
  return turns
}

/** A duration as words a person reads at a glance: "850 ms", "12 s", "3 min 5 s". */
export function took(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  return s % 60 ? `${m} min ${s % 60} s` : `${m} min`
}
