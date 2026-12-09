// Owner, 9 Dec: "i can't get to the bottom of the pane." Safari's engine (the Mac window's) scrolls a list only over the
// messages it has drawn, not over the space it keeps for those not drawn yet, so the conversation must draw well past
// what is in view, or its end cannot be reached there. Edge and Chrome count that space, so only this guards it.
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const src = fs.readFileSync(path.resolve(__dirname, "../src/surfaces/Workspace.tsx"), "utf8")

describe("the conversation's end can be reached in Safari's engine", () => {
  it("draws well past what is in view", () => {
    const m = /export const END_REACH = \{ top: (\d+), bottom: (\d+) \}/.exec(src)
    expect(m).not.toBeNull()
    // Measured 9 Dec in WKWebView: the end fell 263 to 527 px short with the default; 1600 reached it every time.
    expect(Number(m![2])).toBeGreaterThanOrEqual(1200)
  })

  it("on the conversation's own list", () => {
    const list = src.slice(src.indexOf('className="transcript-scroller"'), src.indexOf("itemContent={itemAt}"))
    expect(list).toContain("increaseViewportBy={END_REACH}")
  })
})
