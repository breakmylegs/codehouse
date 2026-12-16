// Code intelligence for Claude (code_intel): TypeScript's own answers about the session's code, with the file view's
// checks: inside the folder, not a file the floor keeps from being read, answers outside the folder left out.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { codeIntel, offsetOf, type CodeIntelDeps } from "../src/code-intel.js"
import { TsService } from "../src/ts-service.js"
import { CODE_INTEL_TOOLS, CompanionHandlers } from "@gatehouse/companion"

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-intel-")))
fs.mkdirSync(path.join(root, "src"))
fs.writeFileSync(path.join(root, "src", "total.ts"), "export function total(xs: number[]): number {\n  return xs.reduce((a, b) => a + b, 0)\n}\n")
fs.writeFileSync(path.join(root, "src", "cart.ts"), 'import { total } from "./total"\nexport const sum = total([1, 2])\nconst wrong: string = 5\n')
fs.writeFileSync(path.join(root, ".env"), "SECRET=1\n")
fs.writeFileSync(path.join(root, "notes.py"), "x = 1\n")
const ts = new TsService()
const deps: CodeIntelDeps = {
  engine: {
    evaluate: async (c: { input: Record<string, unknown> }) =>
      String(c.input.file_path).endsWith(".env")
        ? { outcome: "deny", ruleId: "secrets-files", reason: "Secrets files are blocked by policy.", risk: 100, decidedBy: "floor", policyHash: "h" }
        : { outcome: "allow", ruleId: "read", reason: "ok", risk: 0, decidedBy: "rules", policyHash: "h" },
  } as never,
  ts,
}
afterAll(async () => {
  await ts.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe("code intelligence for Claude", () => {
  it("finds where a name is defined and used, and what is wrong in a file, with paths from the folder", async () => {
    // "total" in cart.ts, line 2 column 20.
    const def = await codeIntel(deps, root, "definition", "src/cart.ts", 2, 20)
    expect(def.text).toMatch(/^Defined at:\n- src\/total\.ts:1:17: export function total/)
    const uses = await codeIntel(deps, root, "references", "src/total.ts", 1, 17)
    expect(uses.text).toMatch(/3 use\(s\):/)
    expect(uses.text).toContain("src/cart.ts:2")
    const problems = await codeIntel(deps, root, "diagnostics", "src/cart.ts")
    expect(problems.text).toMatch(/1 problem\(s\) in src\/cart\.ts:\n- src\/cart\.ts:3:7 error: Type 'number' is not assignable to type 'string'/)
    expect((await codeIntel(deps, root, "info", "src/cart.ts", 2, 20)).text).toContain("total(xs: number[]): number")
  }, 60_000)

  it("keeps its answers when the folder is reached by another spelling of its path, as through a link", async () => {
    // TypeScript follows links when it resolves an import, so its answers come back under the real path. A Windows
    // short 8.3 name for the folder does the same; a link shows it on every system.
    const link = path.join(fs.realpathSync(os.tmpdir()), `codehouse-intel-link-${process.pid}`)
    fs.symlinkSync(root, link, "junction")
    try {
      const def = await codeIntel(deps, link, "definition", "src/cart.ts", 2, 20)
      expect(def.text).toMatch(/^Defined at:\n- src\/total\.ts:1:17: export function total/)
    } finally {
      if (process.platform === "win32") fs.rmdirSync(link)
      else fs.unlinkSync(link)
    }
  }, 60_000)

  it("refuses a file outside the folder, one the floor blocks, and a kind with no language service", async () => {
    expect(await codeIntel(deps, root, "diagnostics", "../elsewhere.ts")).toMatchObject({ isError: true })
    expect(await codeIntel(deps, root, "diagnostics", ".env")).toMatchObject({ isError: true, text: expect.stringMatching(/^Not read: Secrets files/) })
    expect(await codeIntel(deps, root, "definition", "notes.py", 1, 1)).toMatchObject({ isError: true, text: expect.stringMatching(/no language service/) })
    expect(await codeIntel(deps, root, "diagnostics", "src/missing.ts")).toMatchObject({ isError: true })
  })

  it("counts lines and columns from 1, kept inside the line", () => {
    expect([offsetOf("ab\ncd", 2, 2), offsetOf("ab\ncd", 1, 99), offsetOf("ab\ncd", 9, 1)]).toEqual([4, 2, 5])
  })

  it("is offered to a session only with a client, and says so without one", async () => {
    expect(CODE_INTEL_TOOLS.map((t) => [t.name, t.annotations.readOnlyHint])).toEqual([["code_intel", true]])
    const without = new CompanionHandlers({ sessionId: "s1", cwd: root } as never)
    expect(await without.codeIntel("definition", "src/a.ts", 1, 1)).toMatchObject({ isError: true })
  })
})
