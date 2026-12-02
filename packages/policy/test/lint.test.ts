import path from "node:path"
import { describe, expect, it } from "vitest"
import { covers, lintPolicy } from "../src/lint.js"
import { loadPolicy } from "../src/loader.js"
import type { Rule } from "../src/types.js"

const rules = (o: Partial<Record<"floor" | "deny" | "escalate" | "allow", Rule[]>>) => ({ floor: [], deny: [], escalate: [], allow: [], ...o })

describe("E-021: whether one rule covers another", () => {
  it("by tools, commands and globs as text, and never when the earlier sets a condition the later does not", () => {
    expect(covers({ id: "a", tools: ["*"] }, { id: "b", tools: ["Bash"], commands: ["ls"] })).toBe(true)
    // A rule that names no tools applies to every tool: only a wildcard covers it.
    expect(covers({ id: "a", tools: ["*"] }, { id: "b", commands: ["ls"] })).toBe(true)
    expect(covers({ id: "a", tools: ["Bash"] }, { id: "b", commands: ["ls"] })).toBe(false)
    expect(covers({ id: "a", tools: ["Bash"], commands: ["git push*", "ls"] }, { id: "b", tools: ["Bash"], commands: ["git push*"] })).toBe(true)
    expect(covers({ id: "a", tools: ["Bash"], commands: ["git push*"] }, { id: "b", tools: ["Bash"], commands: ["git push*", "ls"] })).toBe(false)
    expect(covers({ id: "a", tools: ["Bash"], pathUnc: true }, { id: "b", tools: ["Bash"] })).toBe(false)
    expect(covers({ id: "a", tools: ["Read"] }, { id: "b", tools: ["Bash"] })).toBe(false)
    expect(covers({ id: "a", tools: ["Bash"], everySegmentMustMatch: true }, { id: "b", tools: ["Bash"] })).toBe(false)
    expect(covers({ id: "a" }, { id: "b", tools: ["Bash"] })).toBe(false)
  })
})

describe("E-021: rules that silently do nothing", () => {
  const push = { tools: ["Bash"], commands: ["git push*"] }
  it("finds an allow a deny or ask rule covers, naming the rule that wins", () => {
    const f = lintPolicy(rules({ deny: [{ id: "no-push", ...push }], allow: [{ id: "push-ok", ...push }] }), { "push-ok": "yours", "no-push": "base" })
    expect(f).toEqual([expect.objectContaining({ kind: "never-decides", ruleId: "push-ok", by: "no-push", bySection: "deny", source: "yours" })])
    const g = lintPolicy(rules({ escalate: [{ id: "ask-push", ...push }], allow: [{ id: "push-ok", ...push }] }))
    expect(g[0]).toMatchObject({ kind: "never-decides", by: "ask-push", message: expect.stringContaining("ask rule ask-push") })
  })

  it("says when your rule is overridden by your organisation's or a shared pack's", () => {
    const f = lintPolicy(rules({ escalate: [{ id: "it-ask", ...push }], allow: [{ id: "mine", ...push }] }), { "it-ask": "managed", mine: "yours" })
    expect(f[0]).toMatchObject({ kind: "overridden", message: expect.stringContaining("your organisation's") })
    const g = lintPolicy(rules({ deny: [{ id: "pack-no", ...push }], allow: [{ id: "mine", ...push }] }), { "pack-no": "shared:acme", mine: "yours" })
    expect(g[0]).toMatchObject({ kind: "overridden", message: expect.stringContaining("a shared pack's") })
  })

  it("finds a rule its own list already covers, except an ask rule with a higher risk", () => {
    const allow = lintPolicy(rules({ allow: [{ id: "a", tools: ["Read"] }, { id: "b", tools: ["Read"], pathGlobs: ["**/*.md"] }] }))
    expect(allow).toEqual([expect.objectContaining({ kind: "redundant", ruleId: "b", by: "a" })])
    expect(lintPolicy(rules({ escalate: [{ id: "low", ...push, risk: 40 }, { id: "high", ...push, risk: 80 }] }))).toEqual([])
    expect(lintPolicy(rules({ escalate: [{ id: "high", ...push, risk: 80 }, { id: "low", ...push, risk: 40 }] }))[0]).toMatchObject({ kind: "redundant", ruleId: "low" })
  })

  it("leaves overlapping rules that each still decide something alone", () => {
    expect(lintPolicy(rules({ deny: [{ id: "no-push", ...push }], allow: [{ id: "git", tools: ["Bash"], commands: ["git push*", "git status"] }] }))).toEqual([])
  })

  it("lists only allow rules you wrote that matched nothing in 90 days", () => {
    const r = rules({ deny: [{ id: "rare-deny", tools: ["Bash"], commands: ["format c:*"] }], allow: [{ id: "mine-used", tools: ["Read"] }, { id: "mine-idle", tools: ["Glob"] }, { id: "base-idle", tools: ["Grep"] }] })
    const f = lintPolicy(r, { "mine-used": "yours", "mine-idle": "yours", "base-idle": "base", "rare-deny": "base" }, { used: new Set(["mine-used"]) })
    expect(f).toEqual([expect.objectContaining({ kind: "unused", ruleId: "mine-idle", fix: expect.stringContaining("only makes Codehouse ask more") })])
  })

  it("runs over Codehouse's own rules", () => {
    const p = loadPolicy({ rulesPath: path.resolve(import.meta.dirname, "../../../policy/rules.yaml") })
    const f = lintPolicy(p.rules, p.sources as Record<string, string>)
    expect(Array.isArray(f)).toBe(true)
    expect(f.filter((x) => x.kind === "never-decides").map((x) => x.ruleId)).toEqual([])
  })
})
