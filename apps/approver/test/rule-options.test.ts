// REV-035 L2 (QA-006, 31 Dec): the Approver's normal path applies Group Policy and signed rule packs, as the Host's
// engine and its fallback do, so a deny from either is not lost when the Approver answers.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { readGroupPolicy, registryOverlay } from "@gatehouse/policy"
import type { loadConfig } from "@gatehouse/shared/node"
import { approverRuleOptions } from "../src/rule-options.js"
import { fwd, SEED_RULES } from "../../../packages/policy/test/helpers.js"
import { startApprover, type Running } from "./helpers.js"

const dirs: string[] = []
let running: Running | undefined
afterEach(async () => {
  await running?.stop()
  running = undefined
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

const gpoDenying = (cmd: string) => registryOverlay(new Map([["DenyCommands", { type: "REG_MULTI_SZ", values: [cmd] }]]))

describe("the Approver's rules (REV-035 L2)", () => {
  it("load Group Policy, the signed rule packs folder and the keys you trust, as the Host's do", () => {
    const data = fs.mkdtempSync(path.join(os.tmpdir(), "gh-ruleopts-"))
    dirs.push(data)
    const gpo = gpoDenying("npm publish")
    const o = approverRuleOptions({ GATEHOUSE_DATA_DIR: data }, { rulePackKeys: ["key-1"] } as ReturnType<typeof loadConfig>, path.join(data, "rules.yaml"), gpo)
    expect(o.registryOverlay).toBe(gpo)
    expect(o.sharedPacksDir).toBe(path.join(data, "rule-packs"))
    expect(fs.existsSync(o.sharedPacksDir!)).toBe(true)
    expect(o.trustedPackKeys).toEqual(["key-1"])
    // No policy key: nothing added, nothing loosened.
    expect("registryOverlay" in approverRuleOptions({ GATEHOUSE_DATA_DIR: data }, {} as ReturnType<typeof loadConfig>, path.join(data, "rules.yaml"), undefined)).toBe(false)
  })

  it("reads Group Policy the same way the Host does, and only on Windows", () => {
    const out = "\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Codehouse\r\n    DenyCommands    REG_MULTI_SZ    npm publish\r\n"
    expect(readGroupPolicy("win32", () => out)?.deny.map((r) => r.id)).toEqual(["gpo-deny-1"])
    expect(readGroupPolicy("darwin", () => out)).toBeUndefined()
    expect(readGroupPolicy("win32", () => { throw new Error("no key") })).toBeUndefined()
  })

  it("refuse on the Approver's normal path what Group Policy refuses", async () => {
    const decide = async (gpo: ReturnType<typeof gpoDenying> | undefined) => {
      const data = fs.mkdtempSync(path.join(os.tmpdir(), "gh-ruleopts-"))
      dirs.push(data)
      const ws = path.join(data, "ws")
      fs.mkdirSync(ws)
      const rulesPath = path.join(data, "rules.yaml")
      fs.copyFileSync(SEED_RULES, rulesPath)
      running = await startApprover({
        server: {
          rules: { ...approverRuleOptions({ GATEHOUSE_DATA_DIR: data }, {} as ReturnType<typeof loadConfig>, rulesPath, gpo), workspaceRootsOverride: [fwd(ws)] },
        },
      })
      const r = await running.call("evaluate_permission", { toolName: "Bash", input: { command: "git status" }, ctx: { cwd: fwd(ws), sessionId: "s" } })
      await running.stop()
      running = undefined
      return r.structured
    }
    // A routine command the rules allow, until Group Policy refuses it.
    expect((await decide(undefined)).outcome).toBe("allow")
    expect(await decide(gpoDenying("git status"))).toMatchObject({ outcome: "deny", ruleId: "gpo-deny-1" })
  })
})
