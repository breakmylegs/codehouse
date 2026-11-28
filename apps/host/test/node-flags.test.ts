// O61, 28 Nov: the Host, the Approver and the Relay start with V8's baseline WebAssembly compiler only. Its optimising
// compiler, compiling the tree-sitter grammars the policy and the outline load, made native memory jump by hundreds of
// MB, and V8 died ("Fatal process out of memory: Zone") when memory was short. V8 reads the flag only at start.
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { expect, it } from "vitest"
import { childArgs, NODE_FLAGS } from "../src/bootstrap.js"

const REPO = path.resolve(import.meta.dirname, "../../..")

it("starts the Approver and the Relay with the flag before anything else", () => {
  expect(NODE_FLAGS).toEqual(["--liftoff-only"])
  for (const name of ["approver", "relay"] as const) expect(childArgs(name).slice(0, 1)).toEqual(NODE_FLAGS)
})

it("has Codehouse.exe and the source start script start the Host with the same flag", () => {
  const cs = fs.readFileSync(path.join(REPO, "packaging", "Common.cs"), "utf8")
  expect(/const string NodeFlags = "([^"]*)"/.exec(cs)?.[1]).toBe(NODE_FLAGS.join(" "))
  expect(cs).toMatch(/psi\.Arguments = NodeFlags \+ " " \+ run/)
  const ps = fs.readFileSync(path.join(REPO, "scripts", "start.ps1"), "utf8")
  expect(ps).toContain("$psi.ArgumentList.Add('--liftoff-only')")
})

it("is a flag this Node accepts, so nothing fails to start for it", () => {
  const r = spawnSync(process.execPath, [...NODE_FLAGS, "-e", "process.exit(0)"], { encoding: "utf8", windowsHide: true })
  expect([r.status, r.stderr]).toEqual([0, ""])
})
