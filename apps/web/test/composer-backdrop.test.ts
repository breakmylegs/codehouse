// Owner, 11 Dec: "When typing into the prompt field ... the cursor ends up very far away from the location that the
// typing is actually happening." The prompt box's own text is see-through over a coloured copy (T-037), so the two
// must be the same size: a rule that changes the box's font size (the phone's 16 px, ADR 0087) changes the copy's too.
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const src = path.resolve(import.meta.dirname, "../src")
const sheets = fs.readdirSync(src).filter((f) => f.endsWith(".css"))

/** Each rule as its selector and its font-size, comments taken out; nested blocks (@layer, @media) flattened. */
function fontSizes(css: string): Array<{ selector: string; size: string }> {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "")
  const out: Array<{ selector: string; size: string }> = []
  for (const m of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const size = /(?:^|;)\s*font-size:\s*([^;]+)/.exec(m[2]!)?.[1]?.trim()
    if (size) out.push({ selector: m[1]!.trim(), size })
  }
  return out
}

/** The layout or look a selector is scoped to (the part before the element), so a phone rule is matched with a phone rule. */
const scope = (selector: string) => /^(:root\[[^\]]+\]|\.[\w-]+(?=\s))/.exec(selector)?.[1] ?? ""

describe("the prompt box and its coloured copy (owner, 11 Dec)", () => {
  it("are given the same font size by every rule that sizes the box, in every style sheet", () => {
    let checked = 0
    for (const f of sheets) {
      const rules = fontSizes(fs.readFileSync(path.join(src, f), "utf8"))
      for (const r of rules) {
        if (!/(^|[\s,(])(textarea|\.composer-input|\.composer-md)\b/.test(r.selector)) continue
        checked++
        const copy = rules.find((c) => c.selector.includes(".composer-backdrop") && scope(c.selector) === scope(r.selector) && c.size === r.size)
        expect(copy, `${f}: "${r.selector}" sets ${r.size} on the box but not on .composer-backdrop`).toBeDefined()
      }
    }
    // The phone's 16 px rule is among them.
    expect(checked).toBeGreaterThan(0)
  })
})
