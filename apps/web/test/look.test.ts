// @vitest-environment jsdom
// Owner, 25 Nov: the Apple style look (mac-standard.css) on Windows as on the Mac. Owner, 1 Dec: Soft (soft.css), built
// on it, is the usual look on both, and Apple style a choice; high contrast takes over from either. What needs the Mac's
// own approval card or Codehouse.app's window stays Mac only.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { applyLook, DEFAULT_LOOK, readLook, saveLook, watchLook } from "../src/lib/look"

const root = () => document.documentElement
beforeEach(() => {
  localStorage.clear()
  delete root().dataset.look
})
afterEach(() => vi.unstubAllGlobals())

describe("the look (owner, 1 Dec: Soft, with Apple style a choice)", () => {
  it("is Soft unless you chose Apple style, and a Codehouse look an earlier version kept is Soft now", () => {
    expect(DEFAULT_LOOK).toBe("soft")
    expect(readLook()).toBe("soft")
    localStorage.setItem("codeh:look", "apple")
    expect(readLook()).toBe("apple")
    localStorage.setItem("codeh:look", "codehouse")
    expect(readLook()).toBe("soft")
    localStorage.setItem("codeh:look", "something newer")
    expect(readLook()).toBe("soft")
  })

  it("marks the page for the look on the Mac and Windows alike, and not under high contrast", () => {
    applyLook(root(), "soft", false)
    expect(root().dataset.look).toBe("soft")
    applyLook(root(), "apple", false)
    expect(root().dataset.look).toBe("apple")
    applyLook(root(), "soft", true)
    expect(root().dataset.look).toBeUndefined()
  })

  it("follows high contrast, and a new choice, while the window is open", () => {
    let forced = false
    const listeners: Array<() => void> = []
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("forced-colors") ? forced : false,
      addEventListener: (_: string, f: () => void) => listeners.push(f),
      removeEventListener: () => undefined,
    }))
    const stop = watchLook(root())
    expect(root().dataset.look).toBe("soft")
    saveLook("apple")
    expect(root().dataset.look).toBe("apple")
    forced = true
    for (const f of listeners) f()
    expect(root().dataset.look).toBeUndefined()
    stop()
  })
})

describe("the Apple look's stylesheet (mac-standard.css)", () => {
  const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/mac-standard.css"), "utf8")
  const MAC = `:root[data-platform="mac"]`

  it("applies its look on Windows too, under either look's mark, since Soft builds on it", () => {
    const at = `:root:is([data-platform="mac"], [data-look="apple"], [data-look="soft"])`
    expect(css).toContain(`${at} {`)
    expect(css).toContain(`${at}[data-theme="dark"] {`)
    expect(css).toContain(`${at} .rail.shell {`)
    expect(css).not.toContain(`:root:is([data-platform="mac"], [data-look="apple"]) `)
  })

  it("keeps Mac only just Codehouse.app's window, and hides the card's header copies on every platform", () => {
    const macOnly = css
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith(MAC))
    expect(macOnly.filter((l) => !l.includes("data-mac-"))).toEqual([])
    expect(macOnly.length).toBeGreaterThan(0)
    // The card's grouped rows are drawn on every platform, so their header copies are hidden whatever the look.
    for (const rule of [`:root .pass-head > span:not(.ml-auto) {`, `:root .pass-head > .ml-auto {`, `:root .pass-alert-icon {`]) expect(css).toContain(rule)
  })
})
