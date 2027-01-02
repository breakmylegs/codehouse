// D-023: in Auto and Accept edits, the plan (or you) sets a lease of paths and command families, and what is outside
// it can be told.
import path from "node:path"
import { describe, expect, it, vi } from "vitest"
import { createCanUseTool } from "../src/canuse.js"
import { cleanLease, leaseFromPlan, outsideLease, type ScopeLease } from "../src/scope-lease.js"

const root = path.resolve("/work/shop")
const lease: ScopeLease = { paths: ["src/**", "test/**"], commands: ["npm", "git"], from: "plan", at: "2026-11-21T00:00:00Z" }
const out = (tool: string, input: Record<string, unknown>) => outsideLease(lease, root, root, tool, input)

describe("what is outside a lease", () => {
  it("asks about a write outside its paths, or outside the project, and not one inside", () => {
    expect(out("Write", { file_path: "src/cart.ts" })).toBeUndefined()
    expect(out("Edit", { file_path: path.join(root, "test", "cart.test.ts") })).toBeUndefined()
    expect(out("Write", { file_path: "package.json" })).toMatch(/writes package\.json, outside the paths/)
    expect(out("Write", { file_path: "../other/x.ts" })).toMatch(/outside the paths/)
    expect(out("Read", { file_path: "package.json" })).toBeUndefined()
  })

  it("asks about a command whose family it does not name, a redirect outside its paths, but not a read-only command", () => {
    expect(out("Bash", { command: "npm test && git status" })).toBeUndefined()
    expect(out("Bash", { command: "ls src; cat package.json | grep name" })).toBeUndefined()
    expect(out("Bash", { command: "npm test && curl https://example.test" })).toMatch(/runs curl/)
    expect(out("PowerShell", { command: "Remove-Item dist -Recurse" })).toMatch(/runs remove-item/)
    expect(out("Bash", { command: "FOO=1 npm run build > src/out.txt" })).toBeUndefined()
    expect(out("Bash", { command: "npm run build > dist/out.txt" })).toMatch(/overwrites dist\/out\.txt/)
  })
})

describe("a lease from a plan", () => {
  it("takes the folders of the files and folders it names, and the command families of its code spans", () => {
    const plan = [
      "1. Add the discount to `src/cart/total.ts` and its test in test/cart/",
      "2. Update docs/pricing.md",
      "3. Run `npm test` then `git commit -m done`; see https://example.test/a/b for why",
      "4. Never touch ../secrets/x.ts or `rm -rf /`",
    ].join("\n")
    expect(leaseFromPlan(plan, new Date("2026-11-21T00:00:00Z"))).toEqual({
      paths: ["docs/**", "src/cart/**", "test/cart/**"],
      commands: ["git", "npm"],
      from: "plan",
      at: "2026-11-21T00:00:00.000Z",
    })
    expect(leaseFromPlan("Think about it and report back.")).toBeUndefined()
  })

  it("takes a lease from the desktop only as globs inside the project and one-word commands", () => {
    expect(cleanLease(["src/**", " src/** "], ["NPM"])).toMatchObject({ paths: ["src/**"], commands: ["npm"], from: "you" })
    expect(cleanLease([], [])).toMatch(/at least one path/)
    expect(cleanLease(["../x/**"], [])).toMatch(/inside the project/)
    expect(cleanLease(["C:/Windows/**"], [])).toMatch(/inside the project/)
    expect(cleanLease(["src/**"], ["npm run"])).toMatch(/one word/)
  })
})

// R-506 (1 Jan 2027): the floor hook and canUseTool no longer hold a call outside the lease; an approved plan's words
// still reach the session.
describe("canUseTool and the lease", () => {
  function setup(mode: string) {
    const request = vi.fn(async () => ({ outcome: "deny", channel: "desktop", waitedMs: 1 }))
    const plans: string[] = []
    const canUse = createCanUseTool({
      sessionId: "s1",
      cwd: root,
      project: "shop",
      broker: { request } as never,
      audit: { record: async () => true } as never,
      kill: () => false,
      decided: new Set<string>(),
      mode: () => mode,
      onPlanApproved: (p: string) => plans.push(p),
      log: () => undefined,
    })
    const call = (tool: string, input: Record<string, unknown>) => canUse(tool, input, { toolUseID: "t1", signal: new AbortController().signal } as never)
    return { call, request, plans }
  }

  it("hands an approved plan's words to the session", async () => {
    const t = setup("plan")
    t.request.mockResolvedValueOnce({ outcome: "allow", channel: "desktop", waitedMs: 1 } as never)
    await t.call("ExitPlanMode", { plan: "Edit `src/a.ts`" })
    expect(t.plans).toEqual(["Edit `src/a.ts`"])
  })
})
