// Owner, 1 Dec: the Soft look (soft.css), after Chunk's sidebar, top bar, navigation and softer palette. Its text stays
// readable (4.5:1) in light and dark over the Apple layer it builds on; it takes no glass or gradient, and its accent is periwinkle (the
// owner's choices); and each session's own colour is a bar down the left of its row, fading once the session has ended.
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const read = (f: string) => fs.readFileSync(path.resolve(__dirname, "../src", f), "utf8")
const soft = read("soft.css")
const apple = read("mac-standard.css")

function block(css: string, selector: string): Record<string, string> {
  const at = css.indexOf(`${selector} {`)
  if (at < 0) throw new Error(`no ${selector}`)
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at))
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
}
const APPLE = `:root:is([data-platform="mac"], [data-look="apple"], [data-look="soft"])`
const light = { ...block(apple, APPLE), ...block(soft, ':root[data-look="soft"]') }
const dark = { ...light, ...block(apple, `${APPLE}[data-theme="dark"]`), ...block(soft, ':root[data-look="soft"][data-theme="dark"]') }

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

const PAIRS: Array<[string, string]> = [
  ["--c-tx", "--c-bg"],
  ["--c-tx", "--c-s2"],
  ["--c-mut", "--c-bg"],
  ["--c-mut", "--c-s2"],
  ["--c-acc", "--c-bg"],
  ["--c-sev", "--c-bg"],
  ["--c-ok", "--c-bg"],
  ["--c-warn", "--c-bg"],
  ["--c-acc-tx", "--c-acc"],
  ["--c-shell-tx", "--c-shell"],
  ["--c-shell-tx", "--c-shell-2"],
  ["--c-shell-mut", "--c-shell"],
  ["--c-shell-mut", "--c-shell-2"],
  ["--c-sign-tx", "--c-sign"],
]

describe("the Soft look", () => {
  for (const [name, t] of [["light", light], ["dark", dark]] as const)
    it(`keeps every text pair at 4.5:1 or better in ${name}`, () => {
      const low = PAIRS.map(([fg, bg]) => [fg, bg, ratio(t[fg]!, t[bg]!)] as const).filter(([, , r]) => r < 4.5)
      expect(low).toEqual([])
    })

  it("takes no glass, gradient or glow; its accent is periwinkle, and amber stays only for what needs you", () => {
    expect(soft).not.toMatch(/linear-gradient|radial-gradient|blur\(/)
    expect([...soft.matchAll(/backdrop-filter:\s*([^;]+);/g)].map((m) => m[1])).toEqual(["none", "none"])
    expect([light["--c-acc"], dark["--c-acc"]]).toEqual(["#5856d6", "#a5a8ff"])
    expect(soft).not.toMatch(/--c-sign:/)
  })

  it("draws each session's colour down the left of its row, fading once it has ended", () => {
    expect(soft).toContain(`:root[data-look="soft"] .rail-session > .rail-item {\n  box-shadow: inset 3px 0 0 var(--ribbon, transparent);`)
    expect(soft).toContain(`:root[data-look="soft"] .rail-session[data-state="ended"] > .rail-item {`)
  })

  it("paints over Codehouse.app's glass, which the Apple layer leaves the page clear for (found 1 Dec)", () => {
    const rule = (sel: string) => {
      const at = soft.indexOf(`${sel} {`)
      return at < 0 ? "" : soft.slice(at, soft.indexOf("}", at))
    }
    const win = ':root[data-look="soft"][data-platform="mac"][data-mac-vibrancy]'
    expect(soft).toContain(`${win} body,`)
    expect(rule(`${win} .app-shell`)).toContain("background: var(--c-bg)")
    expect(rule(`${win} .rail.shell`)).toContain("background: var(--c-shell)")
    // The Apple layer's own rules for the window are less specific than these, so Soft's win.
    expect(apple).toContain(':root[data-platform="mac"][data-mac-vibrancy] .rail.shell {')
  })
})

// Owner, 16 Dec: "can the icon not change position between opening and closing, keep it where it is when sidebar is
// open". The sidebar's button is the first in the sidebar's top row when it shows and the first in the full-width top
// bar when it is folded; one rule places both, in a browser and under Codehouse.app's title bar, measured from the top
// so a taller bar cannot move it. Measured 16 Dec in headless Edge: the same place open and folded at title bars of
// 28 to 52 px and without one.
describe("the sidebar's button stays put as the sidebar opens and folds", () => {
  const BOTH = ":is(.rail-top > .rail-icon:first-child, .deck-wide > .deck-sidebar)"
  const rule = (prefix: string) => {
    const at = soft.indexOf(`${prefix} ${BOTH} {`)
    expect(at, prefix).toBeGreaterThanOrEqual(0)
    return soft.slice(at, soft.indexOf("}", at))
  }
  it.each([
    [':root[data-look="soft"]', "margin-top: 5px"],
    [':root[data-look="soft"][data-platform="mac"][data-mac-titlebar]', "margin-top: max(0px, calc((var(--mac-titlebar, 40px) - 30px) / 2))"],
  ])("%s", (prefix, top) => {
    const body = rule(prefix)
    expect(body).toContain("align-self: flex-start")
    expect(body).toContain(top)
  })
  it("the folded bar starts where the sidebar's top row does", () => {
    expect(soft).toMatch(/:root\[data-look="soft"\] \.deck\.deck-soft\.deck-wide \{\s*padding: 6px 12px 2px 14px;/)
    expect(soft).toMatch(/:root\[data-look="soft"\] \.rail-top \{[^}]*padding: 6px 8px 2px 14px;/)
  })
})
