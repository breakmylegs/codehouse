// D-047, D-051, D-068 and D-065: a change names the capabilities it touches; an email field is traced to the logger;
// unreferenced fixture code is listed with coverage evidence, in slices; the tests a change reaches are a subset of all
// of them, and a release still runs the gate rather than this quick set.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import type { ArchGraph } from "../src/architecture.js"
import { affectedTests, capabilitiesTouched, deadExports, personalFlows, readCapabilities, removalSlices } from "../src/code-insights.js"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-insight-"))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), text)
}

describe("the capability map (D-047)", () => {
  it("names the capabilities a change touches, and none without the file", () => {
    expect(readCapabilities(root)).toEqual([])
    write(".codehouse/capabilities.yml", "capabilities:\n  Checkout:\n    - src/cart/**\n    - src/pay.ts\n  Search: src/search/**\n")
    const caps = readCapabilities(root)
    expect(capabilitiesTouched(caps, ["src/cart/total.ts", "src\\pay.ts", "README.md"])).toEqual([
      { capability: "Checkout", files: ["src/cart/total.ts", "src\\pay.ts"] },
    ])
  })
})

describe("the personal data flow map (D-051)", () => {
  it("traces an email field to the logger, and leaves a plain field alone", async () => {
    const flows = await personalFlows(
      "src/signup.ts",
      "export function signup(user: { email: string; plan: string }) {\n  logger.info('signed up', { email: user.email })\n  console.log(user.plan)\n  fetch('/x', { body: JSON.stringify({ phone: user.phone }) })\n}\n",
    )
    expect(flows).toEqual([
      { field: "email", file: "src/signup.ts", line: 2, sink: "log", call: "logger.info" },
      { field: "phone", file: "src/signup.ts", line: 4, sink: "network", call: "fetch" },
    ])
  })
})

describe("dead code with evidence (D-068)", () => {
  it("lists an export nothing uses, with the coverage report's evidence, in slices", async () => {
    write("src/used.ts", "export function used() { return 1 }\nexport const stale = 2\n")
    write("src/app.ts", "import { used } from './used'\nused()\n")
    write("src/index.ts", "export const entry = 1\n")
    write("coverage/coverage-final.json", JSON.stringify({ [path.join(root, "src", "used.ts")]: { s: { 0: 3, 1: 0 } } }))
    const dead = await deadExports(root, ["src/used.ts", "src/app.ts", "src/index.ts"])
    expect(dead.map((d) => d.name)).toEqual(["stale"])
    expect(dead[0]!.coverage).toMatch(/^1 of 2 statements/)
    const many = Array.from({ length: 7 }, (_, i) => ({ file: "a.ts", name: `n${i}`, declaration: `n${i}` }))
    expect(removalSlices(many).map((s) => s.length)).toEqual([5, 2])
  })
})

describe("test impact analysis (D-065)", () => {
  it("finds the tests a change reaches through the imports, a subset of all the tests", () => {
    const node = (internal: string[]) => ({ size: 1, mtimeMs: 1, imports: [], internal })
    const graph: ArchGraph = {
      v: 1,
      files: {
        "src/a.ts": node([]),
        "src/b.ts": node(["src/a.ts"]),
        "src/c.ts": node([]),
        "test/b.test.ts": node(["src/b.ts"]),
        "test/c.test.ts": node(["src/c.ts"]),
      },
    }
    const all = Object.keys(graph.files).filter((f) => f.includes("test"))
    const hit = affectedTests(graph, ["src/a.ts"])
    expect(hit).toEqual(["test/b.test.ts"])
    expect(hit.every((t) => all.includes(t))).toBe(true)
  })

  it("is never what a release runs: the release still runs the gate", () => {
    const release = fs.readFileSync(path.resolve(import.meta.dirname, "../../../scripts/release.ts"), "utf8")
    expect(release).toContain('"gate.mjs"')
    expect(release).not.toContain("code-insights")
  })
})
