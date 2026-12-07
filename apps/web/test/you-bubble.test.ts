// Owner, 7 Dec: your own messages are blue bubbles with white text, so they stand out when you scroll back. The white
// text stays readable on the blue (4.5:1), and the bubble is what your message is drawn in.
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const read = (f: string) => fs.readFileSync(path.resolve(__dirname, "../src", f), "utf8")
const styles = read("styles.css")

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
const value = (name: string) => {
  const m = new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, "i").exec(styles)
  if (!m) throw new Error(`no ${name}`)
  return m[1]!
}

describe("your messages as blue bubbles", () => {
  it("keeps white text readable on the blue", () => {
    expect(ratio(value("--c-you-tx"), value("--c-you"))).toBeGreaterThanOrEqual(4.5)
  })

  it("draws the bubble in the blue, with its own text colour", () => {
    const body = [...styles.matchAll(/(?:^|\n)\.msg-you \{([^}]*)\}/g)].map((m) => m[1]).join("\n")
    expect(body).toMatch(/background:\s*var\(--c-you\)/)
    expect(body).toMatch(/color:\s*var\(--c-you-tx\)/)
  })

  it("puts your message in the bubble", () => {
    expect(read("surfaces/Workspace.tsx")).toMatch(/className="msg-you[ "]/)
  })
})
