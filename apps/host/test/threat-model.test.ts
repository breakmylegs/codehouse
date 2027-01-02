import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = path.resolve(import.meta.dirname, "../../..")
const doc = fs.readFileSync(path.join(ROOT, "docs", "threat-model.md"), "utf8")

/** Rows of the threats table: | T1 | threat | what stops it | tests | */
const rows = doc
  .split("\n")
  .filter((l) => /^\| T\d+ \|/.test(l))
  .map((l) => {
    const cells = l.split(/(?<!\\)\|/).map((c) => c.trim())
    return { id: cells[1]!, threat: cells[2]!, stops: cells[3]!, tests: cells[4]! }
  })

/** R-506 (owner, 1 Jan 2027): a threat whose protection was removed is kept, marked, with no test behind it. */
const retired = (r: { stops: string }) => r.stops.includes("Retired by R-506")

const REF = /`([^`]+\.test\.tsx?)`\s*::\s*"([^"]+)"/g
const refs = (cell: string) => [...cell.matchAll(REF)].map((m) => ({ file: m[1]!, title: m[2]! }))

describe("docs/threat-model.md has a real test behind every threat", () => {
  it("lists the threats the spec names, with consecutive ids (so a deleted row is noticed)", () => {
    expect(rows.length).toBeGreaterThanOrEqual(24)
    expect(rows.map((r) => r.id)).toEqual(rows.map((_, i) => `T${i + 1}`))
    const text = rows.map((r) => r.threat.toLowerCase()).join("\n")
    for (const needle of [
      "another web page probes",
      "dns rebinding",
      "evaluator is killed",
      "relay returns modified data",
      "chained commands",
      "secrets reached through any tool",
      "edits before allowing",
    ])
      expect(text, needle).toContain(needle)
  })

  it("gives every threat at least one test reference, unless R-506 retired it", () => {
    for (const r of rows)
      if (retired(r)) expect(refs(r.tests), `${r.id} is retired, so it cites no test`).toEqual([])
      else expect(refs(r.tests).length, `${r.id} ${r.threat}`).toBeGreaterThan(0)
  })

  it("points only at test files that exist and tests that are really in them", () => {
    let checked = 0
    for (const r of rows)
      for (const { file, title } of refs(r.tests)) {
        const p = path.join(ROOT, file)
        expect(fs.existsSync(p), `${r.id}: ${file} does not exist`).toBe(true)
        const text = fs.readFileSync(p, "utf8")
        const inCall = new RegExp(
          // Mac fork: a test that runs on one platform only is it.skipIf(...)("...").
          `(it|test|describe)(\\.(each|skipIf|runIf)\\([^)]*\\))?\\(\\s*["\`']${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["\`']`,
        )
        expect(inCall.test(text), `${r.id}: no test titled "${title}" in ${file}`).toBe(true)
        checked++
      }
    // Floor the corpus: a parser that finds nothing must not pass.
    expect(checked).toBeGreaterThanOrEqual(60)
  })

  it("does not use an em dash or an en dash", () => {
    expect(doc).not.toMatch(new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`))
  })
})
