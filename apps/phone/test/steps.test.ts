// Owner, 8 Dec: on the phone, as on the desktop, Claude's last message of each run stands out, and your messages are
// blue with white text that stays readable (4.5:1).
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { finalSteps } from "../src/steps"

describe("Claude's last message of a run on the phone", () => {
  const steps = [
    { who: "you" },
    { who: "claude" },
    { who: "tool" },
    { who: "claude" },
    { who: "you" },
    { who: "tool" },
    { who: "you" },
    { who: "claude" },
  ]
  it("is the last thing Claude said before your next message", () => {
    expect([...finalSteps(steps, false)]).toEqual([3, 7])
  })
  it("waits for the latest run to end", () => {
    expect([...finalSteps(steps, true)]).toEqual([3])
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

describe("the phone's blues are readable", () => {
  const read = (f: string) => fs.readFileSync(path.resolve(__dirname, "../src", f), "utf8")
  const tokens = (css: string, dark: boolean) => {
    const at = css.indexOf("@media (prefers-color-scheme: dark)")
    const part = dark ? css.slice(at, css.indexOf("\n}\n", at)) : css.slice(0, at)
    return Object.fromEntries([...part.matchAll(/(--c-[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1]!, m[2]!]))
  }
  const base = read("styles.css")
  const glass = read("glass.css")
  const light = { ...tokens(base, false) }
  const dark = { ...light, ...tokens(base, true) }
  const looks = {
    "plain light": light,
    "plain dark": dark,
    "glass light": { ...light, ...tokens(glass, false) },
    "glass dark": { ...dark, ...tokens(glass, true) },
  }
  it.each(Object.entries(looks))("%s", (_, t) => {
    expect(ratio(t["--c-you-tx"]!, t["--c-you"]!)).toBeGreaterThanOrEqual(4.5)
    for (const fg of ["--c-tx", "--c-mut", "--c-acc"]) {
      expect(ratio(t[fg]!, t["--c-final"]!), `${fg} on the highlight`).toBeGreaterThanOrEqual(4.5)
    }
  })
  it("draws your messages and the run's last in them", () => {
    const app = read("App.tsx")
    expect(app).toMatch(/e\.who === "you" && "step-you/)
    expect(app).toMatch(/finals\.has\(i\) && "step-final"/)
  })

  // Owner, 13 Dec: a long code line or table widened the whole page, the message box and its buttons with it.
  it("keeps the conversation no wider than the screen", () => {
    const app = read("App.tsx")
    const view = app.slice(app.indexOf("function SessionView"))
    expect(view).toMatch(/<div className="grid min-h-full grid-cols-\[minmax\(0,1fr\)\]/)
    expect(view).toMatch(/<ol className="[^"]*grid-cols-\[minmax\(0,1fr\)\]/)
  })
})
