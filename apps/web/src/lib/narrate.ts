/**
 * D-091, narrated diffs: what a screen reader says for each changed file, in a fixed order (its place among the
 * changes, the file, the kind of change, the lines, then the risk), so a person who listens rather than looks hears the
 * same structure every time. Alt+Down and Alt+Up move between the changes.
 */
export interface NarratedFile {
  path: string
  change: "added" | "modified" | "deleted"
  added: number
  removed: number
  binary?: boolean
}

const KIND = { added: "added", modified: "changed", deleted: "deleted" } as const
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

export function narrate(f: NarratedFile, index: number, total: number, findings: Array<{ severity: string }>): string {
  const lines = f.binary ? "a binary file" : `${plural(f.added, "line")} added, ${f.removed} removed`
  const severe = findings.filter((x) => x.severity === "Severe").length
  const risk = severe ? `risk Severe, ${plural(severe, "finding")}` : findings.length ? `risk High, ${plural(findings.length, "finding")}` : "no findings"
  return `Change ${index + 1} of ${total}: ${f.path}, ${KIND[f.change]}, ${lines}, ${risk}`
}

/** Moves focus to the next or previous change in a list, by Alt+Down and Alt+Up. */
export function moveBetween(e: { altKey: boolean; key: string; currentTarget: HTMLElement; preventDefault(): void }): void {
  if (!e.altKey || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-narrated]")]
  if (!items.length) return
  const at = items.findIndex((x) => x === document.activeElement)
  const next = items[Math.min(items.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))] ?? items[0]!
  e.preventDefault()
  next.focus()
}
