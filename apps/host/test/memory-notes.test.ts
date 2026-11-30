// # and /memory: a note into CLAUDE.md through D-059 (refused over an unreviewed change, recorded first, pinned again),
// never a secret; and what Claude Code remembers for the project and account, read only and redacted.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it, vi } from "vitest"
import { addNote, noteProblem, projectSlug, readMemory, withNote } from "../src/memory-notes.js"

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p))

describe("a note for CLAUDE.md", () => {
  it("goes under Notes from you, made when there is none, before the next heading", () => {
    expect(withNote("", "Use pnpm")).toBe("## Notes from you\n\n- Use pnpm\n")
    expect(withNote("# Shop\n\n## Notes from you\n\n- Use pnpm\n\n## Build\n\nnpm run build\n", "Tests first")).toBe(
      "# Shop\n\n## Notes from you\n\n- Use pnpm\n- Tests first\n\n## Build\n\nnpm run build\n",
    )
  })

  it("is one line, and never something that looks like a secret or a term you redact", () => {
    expect(noteProblem("a\nb")).toMatch(/one line/)
    expect(noteProblem("the key is AKIA" + "ABCDEFGHIJKLMNOP")).toMatch(/secret/)
    expect(noteProblem("we work for AcmeCorp", ["AcmeCorp"])).toMatch(/secret or a term/)
    expect(noteProblem("Use pnpm")).toBeUndefined()
  })

  it("is recorded first, written, and CLAUDE.md pinned again; refused over a change made outside Codehouse", async () => {
    const root = tmp("codehouse-note-")
    fs.mkdirSync(path.join(root, ".git"))
    try {
      const repin = vi.fn(async () => undefined)
      const records: unknown[] = []
      const pins = { changedOutside: async () => [] as string[], repin } as never
      const audit = { record: async (r: unknown) => (records.push(r), true) }
      expect(await addNote({ pins, audit, cwd: root, session: "s1", note: "# Always run the tests" })).toEqual({ file: "CLAUDE.md" })
      expect(fs.readFileSync(path.join(root, "CLAUDE.md"), "utf8")).toBe("## Notes from you\n\n- Always run the tests\n")
      expect(repin).toHaveBeenCalledWith(root, ["CLAUDE.md"])
      expect(records).toMatchObject([{ event: "instruction_noted", input: { note: "Always run the tests" } }])
      const held = { changedOutside: async () => ["AGENTS.md"], repin } as never
      expect(await addNote({ pins: held, audit, cwd: root, session: "s1", note: "# More" })).toMatch(/changed outside Codehouse \(AGENTS\.md\)/)
      const unrecorded = { record: async () => false }
      expect(await addNote({ pins, audit: unrecorded, cwd: root, session: "s1", note: "# More" })).toMatch(/could not be recorded/)
      expect(fs.readFileSync(path.join(root, "CLAUDE.md"), "utf8")).not.toContain("More")
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})

describe("what Claude remembers", () => {
  it("is read from the account's Claude Code folder for this project, redacted, without following links", () => {
    const root = tmp("codehouse-mem-")
    const config = tmp("codehouse-config-")
    try {
      fs.writeFileSync(path.join(root, "CLAUDE.md"), "Use pnpm")
      const dir = path.join(config, "projects", projectSlug(root), "memory")
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, "MEMORY.md"), "- the token is AKIA" + "ABCDEFGHIJKLMNOP")
      fs.writeFileSync(path.join(root, "outside.md"), "not memory")
      fs.symlinkSync(path.join(root, "outside.md"), path.join(dir, "link.md"))
      const view = readMemory(root, config, (t) => t.replace(/AKIA\w+/g, "[REDACTED]"))
      expect(view).toEqual({ claudeMd: "Use pnpm", auto: [{ name: "MEMORY.md", text: "- the token is [REDACTED]" }] })
      expect(projectSlug("/Users/a.b/dev/shop")).toBe("-Users-a-b-dev-shop")
      expect(readMemory(path.join(root, "nowhere"), config, (t) => t)).toEqual({ auto: [] })
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
      fs.rmSync(config, { recursive: true, force: true })
    }
  })
})
