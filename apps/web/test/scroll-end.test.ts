// Owner, 9 Dec: "i can't get to the bottom of the pane." Safari's engine (the Mac window's) scrolls a react-virtuoso list
// only over the rows it has drawn, not over the space it keeps for those not drawn yet, so each list must draw well past
// what is in view, or its end cannot be reached there. Edge and Chrome count that space, so only this guards it.
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { END_REACH } from "../src/lib/scroll-end"

const src = path.resolve(__dirname, "../src")
const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx$/.test(e.name) ? [path.join(dir, e.name)] : []))

describe("a long list's end can be reached in Safari's engine", () => {
  it("draws well past what is in view", () => {
    // Measured 9 Dec in WKWebView: the end fell 263 to 527 px short with the default; 1600 reached it every time.
    expect(END_REACH.bottom).toBeGreaterThanOrEqual(1200)
  })

  // Each list's settings, up to the line that closes its tag (a setting's own => would end it early).
  const lists = files(src).flatMap((f) => {
    const text = fs.readFileSync(f, "utf8")
    return [...text.matchAll(/<Virtuoso\b([\s\S]*?)\n\s*\/?>\n/g)].map((m, i) => [`${path.relative(src, f)} #${i + 1}`, m[1]!] as const)
  })
  it("finds the lists", () => {
    expect(lists.length).toBeGreaterThanOrEqual(3)
  })
  it.each(lists)("%s takes it", (_, props) => {
    expect(props).toContain("increaseViewportBy={END_REACH}")
  })
})
