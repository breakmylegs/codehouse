/**
 * D-088, adaptive explanation depth: how much of a decision's explanation (D-020) each area shows (short: what would
 * change it; normal: the stages that decided it; full: every stage), kept in the window's storage per area. A floor
 * decision is always shown in full, whatever the choice.
 */
export type Depth = "short" | "normal" | "full"
export type DepthArea = "approvals" | "timeline"

const KEY = "gatehouse.explainDepth"

export function readDepth(area: DepthArea): Depth {
  try {
    const v = (JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>)[area]
    return v === "short" || v === "full" ? v : "normal"
  } catch {
    return "normal"
  }
}

export function saveDepth(area: DepthArea, depth: Depth): void {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>
    localStorage.setItem(KEY, JSON.stringify({ ...all, [area]: depth }))
  } catch {
    // storage blocked: the choice lasts until the window closes
  }
}

/** The stages to show at a depth: short none, normal the ones that found something, full all. The floor: all. */
export function stagesAt<T extends { found: string }>(trace: T[], depth: Depth, changeable: boolean): T[] {
  if (!changeable || depth === "full") return trace
  if (depth === "short") return []
  return trace.filter((s) => s.found !== "nothing matched")
}
