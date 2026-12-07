import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { forEachLine, forEachLineBackward } from "../src/audit/lines.js"

// Owner, 7 Dec: the audit log is read a piece at a time, so a month of it never sits in memory whole.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-lines-"))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const write = (name: string, text: string) => {
  const f = path.join(dir, name)
  fs.writeFileSync(f, text)
  return f
}
const all = (file: string, back: boolean, chunk: number) => {
  const out: string[] = []
  ;(back ? forEachLineBackward : forEachLine)(file, (l) => void out.push(l), chunk)
  return out
}

describe("reading the audit log a piece at a time", () => {
  // Lines longer than the piece, a character of several bytes across a piece's edge, Windows line endings, an empty
  // line and no final newline.
  const lines = ['{"a":"été ✓ \u{1F600}"}', "x".repeat(25), "", "short", '{"b":"ü"}']
  const file = write("log.jsonl", lines.join("\r\n"))
  const want = lines.filter(Boolean)

  it("gives every line, first to last or last to first, at any piece size", () => {
    for (const chunk of [1, 2, 3, 5, 7, 16, 1 << 20]) {
      expect(all(file, false, chunk)).toEqual(want)
      expect(all(file, true, chunk)).toEqual([...want].reverse())
    }
  })

  it("stops when asked, reading no further", () => {
    const seen: string[] = []
    forEachLine(file, (l) => (seen.push(l), seen.length < 2), 4)
    expect(seen).toEqual(want.slice(0, 2))
    const back: string[] = []
    forEachLineBackward(file, (l) => (back.push(l), false), 4)
    expect(back).toEqual([want.at(-1)])
  })

  it("carries on from where it stopped, and leaves a line still being written for next time", () => {
    const log = write("growing.jsonl", "one\ntwo\nthr")
    const first: string[] = []
    const at = forEachLine(log, (l) => void first.push(l), { chunk: 3, partial: false })
    expect(first).toEqual(["one", "two"])
    expect(at).toBe(8)
    fs.appendFileSync(log, "ee\nfour\n")
    const next: string[] = []
    expect(
      forEachLine(log, (l) => void next.push(l), { chunk: 2, start: at, partial: false }),
    ).toBe(19)
    expect(next).toEqual(["three", "four"])
  })

  it("gives nothing for a missing or empty file", () => {
    expect(all(path.join(dir, "none.jsonl"), false, 8)).toEqual([])
    expect(all(write("empty.jsonl", ""), true, 8)).toEqual([])
  })
})
