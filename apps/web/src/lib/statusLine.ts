/**
 * The status line: a line of small text under the session bar with what you chose to see (/statusline). Only what
 * Codehouse already knows of the session; nothing of yours runs to make it. Kept in this window's storage, read
 * tolerantly: a field an older or newer version does not know is left out.
 */
export const STATUS_FIELDS = [
  { id: "folder", label: "Folder" },
  { id: "branch", label: "Git branch" },
  { id: "context", label: "Context used" },
  { id: "cost", label: "Spent in this session" },
  { id: "turns", label: "Turns" },
  { id: "age", label: "Time since it started" },
] as const

export type StatusField = (typeof STATUS_FIELDS)[number]["id"]

const KEY = "gatehouse.statusline"
const known = new Set<string>(STATUS_FIELDS.map((f) => f.id))

export function readStatusFields(): StatusField[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    return Array.isArray(v) ? (v.filter((x) => typeof x === "string" && known.has(x)) as StatusField[]) : []
  } catch {
    return []
  }
}

export function saveStatusFields(fields: readonly StatusField[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(fields))
  } catch {
    // storage blocked: the choice lasts until the window closes
  }
}

export interface StatusData {
  cwd: string
  branch?: string
  contextPct?: number
  costUsd?: number
  turns?: number
  createdAt: string
}

/** The parts to show, in the order of STATUS_FIELDS; a field with nothing to say yet is left out. */
export function statusParts(fields: readonly StatusField[], d: StatusData, now = Date.now()): string[] {
  const on = new Set(fields)
  const out: string[] = []
  if (on.has("folder")) out.push(d.cwd.split(/[\\/]/).filter(Boolean).slice(-2).join("/") || d.cwd)
  if (on.has("branch") && d.branch) out.push(`branch ${d.branch}`)
  if (on.has("context") && d.contextPct !== undefined) out.push(`context ${Math.round(d.contextPct)}%`)
  if (on.has("cost") && d.costUsd !== undefined) out.push(`$${d.costUsd.toFixed(2)}`)
  if (on.has("turns") && d.turns !== undefined) out.push(`${d.turns} ${d.turns === 1 ? "turn" : "turns"}`)
  const age = on.has("age") ? since(Date.parse(d.createdAt), now) : ""
  if (age) out.push(age)
  return out
}

function since(from: number, now: number): string {
  if (!Number.isFinite(from)) return ""
  const min = Math.max(0, Math.floor((now - from) / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return h < 48 ? `${h} h ${min % 60} min` : `${Math.floor(h / 24)} days`
}
