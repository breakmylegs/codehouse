// E-001 (30 Nov; ADR 0036): code that runs later, outside the Approver. Git's hooks are refused by the floor (D-060's
// check); a Husky hook, .envrc, a VS Code task, a dev container and a package's install scripts ask. The golden corpus
// (32-deferred-exec.yaml) runs these through the whole engine; this pins the two checks themselves.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { configTamperFile, configTamperShell } from "../src/config-tamper.js"
import { deferredExecFile, deferredExecShell } from "../src/deferred-exec.js"
import type { Segment } from "../src/segments.js"

const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "gh-deferred-"))
const none = () => undefined
/** One plain command as the parser would give it. */
const segmentsOf = (text: string): Segment[] => {
  const [name = "", ...args] = text.split(" ")
  return [{ kind: "bash", text, coreText: text, name, args, dynamic: false, writes: false }]
}

describe("code that runs later (E-001)", () => {
  it("refuses git hooks and pointing git at others, and asks for other code that runs later", () => {
    expect(configTamperFile({ toolName: "Write", input: { file_path: ".git/hooks/pre-commit", content: "x" } } as never, cwd, none)?.outcome).toBe("deny")
    expect(configTamperShell(segmentsOf("git config core.hooksPath h"), cwd, "git config core.hooksPath h")?.outcome).toBe("deny")
    expect(configTamperShell(segmentsOf("git config --get core.hooksPath"), cwd, "git config --get core.hooksPath")).toBeNull()
    expect(deferredExecFile("Write", { file_path: ".husky/pre-commit", content: "x" }, cwd, none)?.ruleId).toBe("deferred-execution")
    expect(deferredExecFile("Write", { file_path: "package.json", content: '{"scripts":{"postinstall":"x"}}' }, cwd, () => '{"scripts":{}}')?.ruleId).toBe("deferred-execution")
    expect(deferredExecFile("Write", { file_path: "package.json", content: '{"scripts":{"test":"y","prepare":"x"}}' }, cwd, () => '{"scripts":{"test":"z","prepare":"x"}}')).toBeUndefined()
    expect(deferredExecShell(segmentsOf("npm pkg set scripts.prepare=x"), cwd, "npm pkg set scripts.prepare=x")?.ruleId).toBe("deferred-execution")
    expect(deferredExecShell(segmentsOf("npm pkg set scripts.test=x"), cwd, "npm pkg set scripts.test=x")).toBeUndefined()
  })
})
