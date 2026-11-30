// /add-dir: a folder you added to a session is inside for that session's calls, as a workspace folder is; the floor and
// the secrets rules are the same in it, and a folder that only starts with the same letters is not in it.
import fs from "node:fs"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { PolicyEngine } from "../src/index.js"
import { makeEngine, makeFixture, type Fixture } from "./helpers.js"

let fx: Fixture
let engine: PolicyEngine
beforeAll(() => {
  fx = makeFixture()
  engine = makeEngine(fx).engine
  fs.mkdirSync(`${fx.out}-other`, { recursive: true })
  fs.writeFileSync(path.join(`${fx.out}-other`, "notes.md"), "x")
})
afterAll(() => {
  fs.rmSync(`${fx.out}-other`, { recursive: true, force: true })
  fx.dispose()
})

const read = (file: string, extraRoots?: string[]) =>
  engine.evaluate({ toolName: "Read", input: { file_path: file } }, { cwd: fx.ws, ...(extraRoots ? { extraRoots } : {}) })
const write = (file: string, extraRoots?: string[]) =>
  engine.evaluate({ toolName: "Write", input: { file_path: file, content: "x" } }, { cwd: fx.ws, ...(extraRoots ? { extraRoots } : {}) })

describe("a folder added to a session", () => {
  it("is inside for reads and writes, only when it is given", async () => {
    const notes = path.join(fx.out, "notes.md")
    expect((await read(notes)).outcome).not.toBe("allow")
    expect(await write(notes)).toMatchObject({ outcome: "deny", ruleId: "outside-workspace-write" })
    expect(await read(notes, [fx.out])).toMatchObject({ outcome: "allow", ruleId: "read-workspace" })
    expect((await write(notes, [fx.out])).ruleId).not.toBe("outside-workspace-write")
  })

  it("keeps the secrets rules in it, and does not take in a folder that only starts the same", async () => {
    expect((await read(path.join(fx.out, ".env"), [fx.out])).outcome).toBe("deny")
    const sibling = path.join(`${fx.out}-other`, "notes.md")
    expect((await read(sibling, [fx.out])).outcome).not.toBe("allow")
    expect(await write(sibling, [fx.out])).toMatchObject({ outcome: "deny", ruleId: "outside-workspace-write" })
  })
})
