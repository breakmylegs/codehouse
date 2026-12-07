// Owner, 7 Dec: Claude's last message of each run is highlighted, so you can pick out its answer from the working
// steps. Which message that is, and that every look's text stays readable (4.5:1) on the highlight.
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { finalReplies } from "../src/lib/final-reply"

const read = (f: string) => fs.readFileSync(path.resolve(__dirname, "../src", f), "utf8")

describe("Claude's last message of a run", () => {
  it("is the last thing Claude wrote before the result or your next message", () => {
    const items = [
      { kind: "user" },
      { kind: "text" },
      { kind: "group" },
      { kind: "text" },
      { kind: "text", subagent: "explore" },
      { kind: "result" },
      { kind: "user" },
      { kind: "text" },
      { kind: "user" },
      { kind: "group" },
      { kind: "result" },
      { kind: "user" },
      { kind: "text" },
    ]
    expect([...finalReplies(items)]).toEqual([3, 7])
  })
})

function luminance(hex: string): number {
  const h = /^#([0-9a-f]{6})$/i.exec(hex)?.[1]
  if (!h) throw new Error(`not a hex colour: ${hex}`)
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number]
  return (x + 0.05) / (y + 0.05)
}
function block(css: string, selector: string): Record<string, string> {
  const at = css.indexOf(`${selector} {`)
  if (at < 0) throw new Error(`no ${selector}`)
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at))
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1]!, m[2]!]))
}

describe("the highlight is readable in every look", () => {
  const base = read("styles.css")
  const apple = read("mac-standard.css")
  const soft = read("soft.css")
  const APPLE = `:root:is([data-platform="mac"], [data-look="apple"], [data-look="soft"])`
  const light = block(base, ":root")
  const dark = { ...light, ...block(base, ':root[data-theme="dark"]') }
  const appleLight = { ...light, ...block(apple, APPLE) }
  const appleDark = { ...dark, ...block(apple, `${APPLE}[data-theme="dark"]`) }
  const looks = {
    "Standard light": light,
    "Standard dark": dark,
    "Apple light": appleLight,
    "Apple dark": appleDark,
    "Soft light": { ...appleLight, ...block(soft, ':root[data-look="soft"]') },
    "Soft dark": { ...appleDark, ...block(soft, ':root[data-look="soft"][data-theme="dark"]') },
  }
  it.each(Object.entries(looks))("%s", (_, t) => {
    for (const fg of ["--c-tx", "--c-mut", "--c-acc"]) {
      expect(ratio(t[fg]!, t["--c-final"]!), `${fg} on the highlight`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("is drawn on Claude's message, not on the working steps", () => {
    expect(base).toMatch(/\.final-reply > \.reply \{[^}]*background:\s*var\(--c-final\)/)
    expect(read("surfaces/Workspace.tsx")).toMatch(/finals\.has\(index\) && "final-reply"/)
  })
})
