// E-072: tutor mode tells the session to give hints, and knows a test file and a test run. R-506 (1 Jan 2027) removed
// the canUseTool and floor-hook refusals of a source edit in tutor mode.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { isTestFile, isTestRun, tutorOverlay, tutorPrompt } from "../src/tutor.js"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "codeh-tutor-"))

describe("tutor mode", () => {
  it("knows a test run from any other command", () => {
    expect(isTestRun("npx vitest run src/a.test.ts")).toBe(true)
    expect(isTestRun("pytest -k invoice")).toBe(true)
    expect(isTestRun("sed -i s/a/b/ src/a.ts")).toBe(false)
    expect(isTestRun("npm test; rm -rf src")).toBe(false)
  })

  it("tells the session to give hints, and knows a test file", () => {
    const p = tutorPrompt("how the invoice totals are worked out")
    expect(p).toMatch(/give hints/)
    expect(p).toMatch(/Do not change source files/)
    expect(p).toContain("how the invoice totals are worked out")
    for (const f of ["src/a.test.ts", "tests/test_x.py", "pkg/x_test.go", "Billing.Tests/InvoiceTests.cs", "src/__tests__/a.tsx"]) expect(isTestFile(f), f).toBe(true)
    for (const f of ["src/a.ts", "src/testing-utils.ts", "README.md"]) expect(isTestFile(f), f).toBe(false)
    expect(tutorOverlay("Read", { file_path: "src/a.ts" }, root)).toBeUndefined()
  })
})
