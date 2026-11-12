// D-077: instruction blocks never referenced in a session are listed. D-082: a deleted symbol (and a deleted file)
// that CLAUDE.md still mentions is flagged. D-083: a synonym clash in names is flagged.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import type { AuditRecord } from "@gatehouse/shared/audit"
import { glossary, instructionBlocks, staleMentions, unreferencedBlocks, wordsOf } from "../src/project-knowledge.js"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-know-"))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), text)
}
write(
  "CLAUDE.md",
  [
    "# Shop",
    "",
    "## Tests",
    "Run `npm run gate` before a push.",
    "",
    "## Billing",
    "Totals come from `computeTotal()` in `src/billing/total.ts`.",
    "",
    "## Search",
    "The index is built by `buildSearchIndex` in `src/search/index.ts`.",
    "",
    "## Style",
    "Plain English, short sentences.",
    "",
  ].join("\n"),
)
write("src/billing/total.ts", "export function computeTotal(lines: number[]) { return lines.reduce((a, b) => a + b, 0) }\n")
const files = ["CLAUDE.md", "src/billing/total.ts"]

let seq = 0
const rec = (session: string, input: Record<string, unknown>): AuditRecord =>
  ({ seq: ++seq, ts: "2026-11-12T10:00:00.000Z", session, event: "decision", tool: "Bash", inputJson: JSON.stringify(input) }) as unknown as AuditRecord

describe("the context efficiency report (D-077)", () => {
  it("lists the blocks whose names no tool call of the session used, and not a block that names nothing", () => {
    const blocks = instructionBlocks(root, files)
    expect(blocks.map((b) => b.heading)).toEqual(["Tests", "Billing", "Search"])
    const records = [rec("s1", { command: "npm run gate" }), rec("s1", { file_path: path.join(root, "src", "billing", "total.ts") }), rec("s2", { command: "x" })]
    expect(unreferencedBlocks(blocks, records, "s1").map((b) => b.heading)).toEqual(["Search"])
    expect(unreferencedBlocks(blocks, records, "s3")).toEqual([])
  })
})

describe("the stale instruction detector (D-082)", () => {
  it("flags a deleted symbol and a deleted file CLAUDE.md still mentions, and not the ones still there", () => {
    const stale = staleMentions(root, files)
    expect(stale).toEqual([
      { file: "CLAUDE.md", line: 10, name: "buildSearchIndex", kind: "symbol" },
      { file: "CLAUDE.md", line: 10, name: "src/search/index.ts", kind: "file" },
    ])
  })
})

describe("the ubiquitous language glossary (D-083)", () => {
  it("splits names into words", () => {
    expect(wordsOf("getCustomerOrders")).toEqual(["get", "customer", "order"])
    expect(wordsOf("client_address.ts")).toEqual(["client", "address"])
  })

  it("flags two words for the same thing, with examples", () => {
    const g = glossary(["src/customer-list.ts", "src/client/api.ts"], ["CustomerCard", "loadClient", "saveClient", "Order"])
    expect(g.clashes).toEqual([
      {
        words: [
          { word: "customer", count: 2, examples: ["CustomerCard", "customer-list.ts"] },
          { word: "client", count: 2, examples: ["loadClient", "saveClient"] },
        ],
      },
    ])
    expect(glossary(["src/customer.ts"], ["Customer"]).clashes).toEqual([])
  })
})
