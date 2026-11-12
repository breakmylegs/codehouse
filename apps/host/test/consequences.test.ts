// D-014, the consequence preview (safe variant): the paths a command is likely to touch are listed for moves, renames,
// copies, writes and redirects, worked out from its words; nothing runs to find them.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { touchesOf } from "../src/consequences.js"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-touch-"))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
fs.writeFileSync(path.join(root, "notes.txt"), "kept")

describe("the consequence preview (D-014)", () => {
  it("lists what a command would move, rename, copy over and write", () => {
    expect(touchesOf("Bash", { command: "mv src/old.ts src/new.ts && cp config.example.json notes.txt" }, root)).toEqual([
      { path: "src/old.ts", how: "moved" },
      { path: "src/new.ts", how: "moved to", exists: false },
      { path: "notes.txt", how: "copied over", exists: true },
    ])
    expect(touchesOf("PowerShell", { command: "Move-Item -Path build -Destination C:/out; Rename-Item a.txt b.txt; Set-Content -Path notes.txt -Value x" }, root)).toEqual([
      { path: "build", how: "moved" },
      { path: "C:/out", how: "moved to", exists: false },
      { path: "a.txt", how: "renamed" },
      { path: "b.txt", how: "moved to", exists: false },
      { path: "notes.txt", how: "written", exists: true },
    ])
    expect(touchesOf("Bash", { command: "npm test > report.txt 2>&1; echo done >> log.txt; echo x > $OUT" }, root)).toEqual([
      { path: "report.txt", how: "written", exists: false },
      { path: "log.txt", how: "appended to" },
      { path: "$OUT (a pattern or variable, not expanded)", how: "written" },
    ])
    expect(touchesOf("Bash", { command: "git status" }, root)).toEqual([])
    expect(touchesOf("Write", { file_path: "x", content: "y" }, root)).toEqual([])
  })

  it("runs nothing to find them", () => {
    const marker = path.join(root, "ran.txt")
    touchesOf("Bash", { command: `node -e "require('fs').writeFileSync('${marker.replace(/\\/g, "/")}','x')" > out.txt; touch ${marker.replace(/\\/g, "/")}` }, root)
    expect(fs.existsSync(marker)).toBe(false)
    expect(fs.existsSync(path.join(root, "out.txt"))).toBe(false)
  })
})
