// E-042: how ready a project is for agents, out of 100, with a fix for each gap. Read only.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { agentReadiness } from "../src/agent-readiness.js"

let root: string
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-ready-"))
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), text)
}
const ok = (r: ReturnType<typeof agentReadiness>) => Object.fromEntries(r.checks.map((c) => [c.id, c.ok]))

describe("E-042: the agent-readiness score", () => {
  it("is 0 for a bare folder, each gap with what to do", () => {
    write("package.json", JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }))
    const r = agentReadiness(root, ["package.json"], { stale: 0, locked: 0 })
    expect(r.score).toBe(0)
    expect(r.checks.find((c) => c.id === "instructions")!.detail).toMatch(/Run \/init/)
    expect(r.checks.find((c) => c.id === "tests")!.detail).toMatch(/No test command found/)
  })

  it("adds up what a well set up project has, and counts stale instructions against it", () => {
    write("CLAUDE.md", "# shop\n")
    write("package.json", JSON.stringify({ scripts: { test: "vitest run", lint: "eslint .", typecheck: "tsc --noEmit" } }))
    write("docs/decisions/0001-start.md", "# start\n")
    const files = ["CLAUDE.md", "package.json", "docs/decisions/0001-start.md"]
    const full = agentReadiness(root, files, { stale: 0, locked: 2, cap: "acceptEdits" })
    expect(full.score).toBe(100)
    expect(full.checks.find((c) => c.id === "architecture")!.detail).toBe("docs/decisions.")
    expect(full.checks.find((c) => c.id === "cap")!.detail).toBe("Capped at Accept edits.")
    // A cap at Max approval is no cap.
    expect(agentReadiness(root, files, { stale: 0, locked: 2, cap: "extreme" }).score).toBe(90)
    const stale = agentReadiness(root, files, { stale: 3, locked: 0 })
    expect(stale.score).toBe(70)
    expect(ok(stale)).toMatchObject({ fresh: false, locked: false, cap: false, tests: true })
    expect(stale.checks.find((c) => c.id === "fresh")!.detail).toMatch(/3 things the project no longer has/)
  })

  it("finds Python, Go and .NET set-ups as well as npm", () => {
    write("AGENTS.md", "x")
    write("pyproject.toml", "[tool.pytest.ini_options]\n[tool.ruff]\n[tool.mypy]\n")
    expect(ok(agentReadiness(root, [], { stale: 0, locked: 0 }))).toMatchObject({ instructions: true, tests: true, lint: true, types: true })
    fs.rmSync(path.join(root, "pyproject.toml"))
    write("go.mod", "module x\n")
    expect(ok(agentReadiness(root, [], { stale: 0, locked: 0 }))).toMatchObject({ tests: true, types: true, lint: false })
    fs.rmSync(path.join(root, "go.mod"))
    expect(ok(agentReadiness(root, ["src/Shop.Tests/Shop.Tests.csproj"], { stale: 0, locked: 0 }))).toMatchObject({ tests: true, types: true })
  })
})
