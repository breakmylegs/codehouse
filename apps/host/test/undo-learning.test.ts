// D-073: three similar undos produce a proposed instruction edit with its evidence, two do not; refusals by the same
// rule do too; applying one writes the line only, and D-059 then holds the change until it is approved.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import type { AuditRecord } from "@gatehouse/shared/audit"
import { InstructionPins } from "../src/instruction-pins.js"
import { applyLesson, lessons, LESSONS_HEADING, patternOf } from "../src/undo-learning.js"

const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-lesson-")))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
const root = path.join(dir, "shop")
fs.mkdirSync(path.join(root, ".git"), { recursive: true })
fs.writeFileSync(path.join(root, "CLAUDE.md"), "# Rules\n\nRun the tests.\n")

let seq = 0
const rec = (o: { event: string; tool?: string; input?: Record<string, unknown>; outcome?: string; ruleId?: string; reason?: string; toolUseId?: string; project?: string }): AuditRecord =>
  ({
    seq: ++seq,
    ts: "2026-11-12T10:00:00.000Z",
    session: "s1",
    ...(o.project ? { project: o.project } : { cwd: root }),
    event: o.event,
    tool: o.tool ?? "checkpoint",
    ...(o.toolUseId ? { toolUseId: o.toolUseId } : {}),
    inputJson: JSON.stringify(o.input ?? {}),
    verdict: { outcome: o.outcome ?? "allow", ruleId: o.ruleId ?? "r", reason: o.reason ?? "x", risk: 10, decidedBy: "rules", policyHash: "h" },
  }) as unknown as AuditRecord
const undo = (p: string) => rec({ event: "change_undone", input: { path: p, hunk: 0 } })

describe("the undo-learning loop (D-073)", () => {
  it("names the folder and kind of file", () => {
    expect(patternOf(root, "src/db/migrations/001.sql")).toBe("src/db/migrations/*.sql")
    expect(patternOf(root, path.join(root, "README.md"))).toBe("*.md")
    expect(patternOf(root, "../elsewhere.ts")).toBeUndefined()
  })

  it("proposes a line after three similar undos, with the evidence, and not after two", () => {
    const two = [undo("src/db/migrations/001.sql"), undo("src/db/migrations/002.sql"), undo("src/app.ts")]
    expect(lessons(root, "shop", two)).toEqual([])
    const three = [...two, rec({ event: "files_undone", input: { paths: ["src/db/migrations/003.sql"], ref: "x" } })]
    const l = lessons(root, "shop", three)
    expect(l).toHaveLength(1)
    expect(l[0]).toMatchObject({ key: "undo:src/db/migrations/*.sql", kind: "undo", count: 3 })
    expect(l[0]!.line).toContain("`src/db/migrations/*.sql`")
    expect(l[0]!.evidence.map((e) => e.detail)).toEqual(["src/db/migrations/001.sql", "src/db/migrations/002.sql", "src/db/migrations/003.sql"])
  })

  it("proposes one for three refusals by the same rule, and leaves other projects alone", () => {
    const deny = (project?: string) =>
      rec({ event: "human_decision", tool: "Bash", toolUseId: `t${seq}`, outcome: "deny", ruleId: "git-push", reason: "Pushing waits for you.", ...(project ? { project } : {}) })
    expect(lessons(root, "shop", [deny(), deny("atlas"), deny("atlas")])).toEqual([])
    const l = lessons(root, "shop", [deny(), deny("shop"), deny()])
    expect(l[0]).toMatchObject({ key: "deny:Bash:git-push", kind: "deny", count: 3 })
    expect(l[0]!.line).toContain("Pushing waits for you.")
  })

  it("writes the line under its heading once, and D-059 holds the change until it is approved", async () => {
    const pins = new InstructionPins({
      dir: path.join(dir, "pins"),
      sealer: () => ({ protect: async (b: Uint8Array) => Buffer.from(b), unprotect: async (b: Uint8Array) => Buffer.from(b) }),
    })
    expect(await pins.changedOutside(root)).toEqual([])
    const records = [1, 2, 3].map((n) => undo(`src/db/migrations/00${n}.sql`))
    const [l] = lessons(root, "shop", records)
    await applyLesson(root, l!)
    const text = fs.readFileSync(path.join(root, "CLAUDE.md"), "utf8")
    expect(text).toBe(`# Rules\n\nRun the tests.\n\n${LESSONS_HEADING}\n\n${l!.line}\n`)
    // Proposed once: the same lesson is not offered again.
    expect(lessons(root, "shop", records)).toEqual([])
    expect(await pins.changedOutside(root)).toEqual(["CLAUDE.md"])
  })
})
