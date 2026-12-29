// R-311 (owner's guidance through Everworld Games, 29 Dec): a session proposes a rules change, Codehouse checks it with
// the real engine, and only the person applies it, from the window (with a paired phone's passkey too). The file it
// replaces is kept for rollback, and every step is recorded.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import Fastify from "fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { PolicyEngine, PolicyStore } from "@gatehouse/policy"
import { registerApi, type AdminContext } from "../src/api.js"
import { compareRules, proposeRules, RulesProposals } from "../src/rules-proposals.js"

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..")
let root: string
let ctx: AdminContext
let store: RulesProposals
const recorded: Array<{ event: string; input: Record<string, unknown>; decidedBy?: string }> = []

beforeAll(() => {
  root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-rules-prop-")))
  const loadOptions = {
    rulesPath: path.join(REPO, "policy", "rules.yaml"),
    libraryDir: path.join(REPO, "policy", "library"),
    userRulesPath: path.join(root, "rules.user.yaml"),
    workspaceRootsOverride: [root],
  }
  const policy = new PolicyStore(loadOptions)
  policy.load()
  store = new RulesProposals(path.join(root, "data", "rules-proposal.json"))
  ctx = {
    engine: new PolicyEngine({ getPolicy: () => policy.current }),
    store: policy,
    pwsh: undefined,
    audit: { record: async (e: { event: string; input: Record<string, unknown>; verdict: { decidedBy: string } }) => (recorded.push({ event: e.event, input: e.input, decidedBy: e.verdict.decidedBy }), true) },
    auditDir: path.join(root, "audit"),
    loadOptions,
    rulesProposals: store,
  } as unknown as AdminContext
})
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

const RULES = (extra = "") => `version: 1\nallow:\n  - { id: my-frob, commands: ["frobnicate --headless*"] }\ndeny:\n  - { id: my-no-curl, commands: ["curl*"] }\n${extra}`

describe("a rules change a session proposes", () => {
  it("is checked with the real engine, said in words, and applies nothing", async () => {
    const told: string[] = []
    const propose = proposeRules(ctx, store, { session: "s1", project: "work" }, (t) => void told.push(t))
    const r = await propose({
      content: RULES(),
      reason: "Let workers run the frobnicator",
      review: { reviewer: "QA-006", record: "REV-012", verdict: "GO" },
      cases: [
        { tool: "Bash", input: { command: "frobnicate --headless" }, cwd: root, expect: "allow", rule: "my-frob" },
        { tool: "Bash", input: { command: "curl https://x" }, cwd: root, expect: "deny" },
        { tool: "Bash", input: { command: "frobnicate --danger" }, cwd: root, expect: "allow" },
      ],
    })
    expect(r.isError).toBeUndefined()
    const p = store.current()!
    expect(p.check).toMatchObject({ loads: true })
    expect(p.check.loosens).toEqual(["adds an allow rule, my-frob"])
    expect(p.check.tightens).toEqual(["adds a deny rule, my-no-curl"])
    expect(p.check.cases.map((c) => c.ok)).toEqual([true, true, false])
    expect(told).toEqual(["A rules change waits for you"])
    // Nothing applied.
    expect(fs.existsSync(ctx.loadOptions.userRulesPath!)).toBe(false)
    expect(recorded.map((x) => x.event)).toContain("rules_proposed")
    // A file that does not load is kept, said, and cannot be approved.
    await propose({ content: "version: 1\nfloor: []\n", reason: "x" })
    expect(store.current()!.check.loads).toBe(false)
  })

  it("is applied only by the window's approve, kept for rollback, and recorded with its review", async () => {
    const app = Fastify()
    registerApi(app, ctx)
    await app.ready()
    try {
      // The proposal that does not load cannot be approved.
      const broken = store.current()!
      expect((await app.inject({ method: "POST", url: "/api/rules-proposal/approve", payload: { id: broken.id } })).statusCode).toBe(409)
      await proposeRules(ctx, store, { session: "s1" })({ content: RULES(), reason: "Again", review: { reviewer: "QA-006", record: "REV-013", verdict: "GO" } })
      const view = (await app.inject({ method: "GET", url: "/api/rules-proposal" })).json()
      expect(view.proposal.reviewLine).toBe("Independent review: GO by QA-006 (REV-013)")
      const ok = await app.inject({ method: "POST", url: "/api/rules-proposal/approve", payload: { id: view.proposal.id } })
      expect(ok.statusCode).toBe(200)
      expect(fs.readFileSync(ctx.loadOptions.userRulesPath!, "utf8")).toContain("my-frob")
      expect(ctx.store.current?.rules.allow.some((r) => r.id === "my-frob")).toBe(true)
      expect(recorded.find((x) => x.event === "rules_proposal_applied")).toMatchObject({ decidedBy: "human-desktop", input: { review: "Independent review: GO by QA-006 (REV-013)" } })
      expect((await app.inject({ method: "GET", url: "/api/rules-proposal" })).json()).toMatchObject({ proposal: null, previous: { replacedBy: view.proposal.id } })
      // One tap back to the file it replaced (none: back to no rules of yours).
      const back = await app.inject({ method: "POST", url: "/api/rules-proposal/rollback", payload: {} })
      expect(back.statusCode).toBe(200)
      expect(ctx.store.current?.rules.allow.some((r) => r.id === "my-frob")).toBe(false)
      // Rejected: dropped and recorded, nothing applied.
      await proposeRules(ctx, store, { session: "s1" })({ content: RULES(), reason: "Third" })
      const id = store.current()!.id
      expect((await app.inject({ method: "POST", url: "/api/rules-proposal/reject", payload: { id } })).statusCode).toBe(200)
      expect(store.current()).toBeUndefined()
      expect(recorded.map((x) => x.event)).toEqual(expect.arrayContaining(["rules_proposal_rolled_back", "rules_proposal_rejected"]))
    } finally {
      await app.close()
    }
  })

  it("with a phone paired, waits for its passkey; the desktop alone applies nothing", async () => {
    const asked: unknown[] = []
    let answer: (v: { outcome: string; channel: string }) => void = () => undefined
    const app = Fastify()
    registerApi(app, { ...ctx, phone: { listPhones: () => [{ id: "p1" }] }, broker: { request: (r: unknown) => (asked.push(r), new Promise((res) => (answer = res))) } } as never)
    await app.ready()
    try {
      fs.rmSync(ctx.loadOptions.userRulesPath!, { force: true })
      ctx.store.load()
      await proposeRules(ctx, store, { session: "s1" })({ content: RULES(), reason: "Phone" })
      const id = store.current()!.id
      const r = await app.inject({ method: "POST", url: "/api/rules-proposal/approve", payload: { id } })
      expect(r.statusCode).toBe(202)
      expect(r.json().waitingForPhone).toBe(true)
      expect(asked).toHaveLength(1)
      expect(fs.existsSync(ctx.loadOptions.userRulesPath!)).toBe(false)
      answer({ outcome: "allow", channel: "phone" })
      await new Promise((res) => setTimeout(res, 200))
      expect(fs.readFileSync(ctx.loadOptions.userRulesPath!, "utf8")).toContain("my-frob")
      expect(recorded.filter((x) => x.event === "rules_proposal_applied").at(-1)?.decidedBy).toBe("human-phone")
    } finally {
      await app.close()
    }
  })

  it("says what switching built-in rules off and on, packs and refusals loosen or tighten", () => {
    const sections = (id: string) => (id === "git-remote" ? "escalate" : id === "safe-shell" ? "allow" : undefined)
    // Switching an ask off loosens; switching an allow back on loosens too; a pack can allow; dropping a refusal loosens.
    expect(compareRules({ version: 1, disabled: ["safe-shell"], unattended: { refuse: ["C:/w"] } }, { version: 1, disabled: ["git-remote"], packs: ["node-dev"] }, sections)).toEqual({
      loosens: [
        "switches off the built-in escalate rule git-remote",
        "switches back on the built-in rule safe-shell",
        "switches on the pack node-dev (packs can allow)",
        "stops refusing unattended sessions in C:/w",
      ],
      tightens: [],
    })
  })
})
