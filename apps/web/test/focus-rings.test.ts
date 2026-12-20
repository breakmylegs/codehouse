// Persona round, 20 Dec (keyboard only): two Tab stops on the Audit log showed no focus. A date box matches only
// :focus-within (focus is on its day, month or year part), and react-virtuoso sets outline: none on a long list's
// scroll area as an inline style, which only !important overrides. Checked in the stylesheets, both looks.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const here = path.dirname(fileURLToPath(import.meta.url))
const css = (f: string) => fs.readFileSync(path.join(here, "../src", f), "utf8")

describe("focus you can see on every Tab stop", () => {
  it("rings a date box while its parts have focus, in the plain look and the Mac look", () => {
    expect(css("styles.css")).toMatch(/input\[type="date"\][^{]*\):focus-within\s*\{[^}]*outline: 2px solid/)
    expect(css("mac-standard.css")).toMatch(/input\[type="date"\][^{]*\)\.field:focus-within\s*\{[^}]*box-shadow/)
  })

  it("rings a long list's scroll area over react-virtuoso's own inline outline: none", () => {
    expect(css("styles.css")).toMatch(/\[data-virtuoso-scroller\]:focus-visible\s*\{\s*outline: 2px solid var\(--c-acc\) !important/)
  })
})
