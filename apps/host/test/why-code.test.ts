// D-081: why a line is as it is cites the commit, its session note (D-030) and the session's decisions, and any ADR;
// a line not committed says so; a file outside the project is refused.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import type { AuditRecord } from "@gatehouse/shared/audit"
import { whyCode } from "../src/why-code.js"

const r = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-why-")))
afterAll(() => fs.rmSync(r, { recursive: true, force: true }))
const git = (...a: string[]) => execFileSync("git", a, { cwd: r, windowsHide: true }).toString().trim()
const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(r, rel)), { recursive: true })
  fs.writeFileSync(path.join(r, rel), text)
}
git("init", "-q", "-b", "main")
git("config", "user.email", "t@example.com")
git("config", "user.name", "T")
git("config", "core.autocrlf", "false")
write("src/total.ts", "export const VAT = 0.2\nexport const ROUND = 2\n")
write("docs/adr/0001-vat-rate.md", "---\nstatus: accepted\nsession: s-42\n---\n\n# 0001. VAT rate\n\nChosen option: \"A fixed rate\".\n")
write("docs/adr/0002-other.md", "---\nstatus: accepted\n---\n\n# 0002. Logging\n")
git("add", ".")
git("commit", "-q", "-m", "feat: a fixed VAT rate", "-m", "The rate is set by finance.")
const sha = git("rev-parse", "HEAD")
git("notes", "--ref=codehouse", "add", "-m", JSON.stringify({ codehouse: 1, session: "s-42", auditSeq: 7, auditHash: "a".repeat(64), at: "2026-11-12T10:00:00Z" }), "HEAD")

const records = [
  {
    seq: 5,
    ts: "2026-11-12T09:00:00.000Z",
    session: "s-42",
    event: "question_answered",
    tool: "AskUserQuestion",
    inputJson: JSON.stringify({ questions: [{ question: "Which VAT rate?", header: "VAT", options: [{ label: "Fixed", description: "finance sets it" }] }], answers: { "Which VAT rate?": "Fixed" } }),
    verdict: { outcome: "allow", ruleId: "r", reason: "x", risk: 0, decidedBy: "human-desktop", policyHash: "" },
  },
  {
    seq: 6,
    ts: "2026-11-12T09:00:00.000Z",
    session: "other",
    event: "plan_decision",
    tool: "ExitPlanMode",
    inputJson: JSON.stringify({ plan: "# Something else" }),
    verdict: { outcome: "allow", ruleId: "r", reason: "x", risk: 0, decidedBy: "human-desktop", policyHash: "" },
  },
] as unknown as AuditRecord[]

describe("why is this code like this (D-081)", () => {
  it("cites the commit, its session note, the session's decisions and the ADR", async () => {
    const a = await whyCode(r, "src/total.ts", 1, records)
    expect(a.commit).toMatchObject({ sha, author: "T", subject: "feat: a fixed VAT rate", body: "The rate is set by finance." })
    expect(a.note).toMatchObject({ session: "s-42", auditSeq: 7 })
    expect(a.decisions).toEqual([{ seq: 5, kind: "question", title: "VAT", chosen: "Fixed", why: "finance sets it" }])
    expect(a.adrs).toEqual([{ file: "docs/adr/0001-vat-rate.md", title: "0001. VAT rate", status: "accepted", outcome: '"A fixed rate".', because: "session" }])
  })

  it("says a line is not committed yet, and refuses a file outside the project", async () => {
    write("src/total.ts", "export const VAT = 0.2\nexport const ROUND = 2\nexport const NEW = 1\n")
    expect((await whyCode(r, path.join(r, "src", "total.ts"), 3, records)).uncommitted).toBe(true)
    await expect(whyCode(r, "../elsewhere.ts", 1, records)).rejects.toThrow(/not in this project/)
  })
})
