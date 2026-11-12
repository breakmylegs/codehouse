import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify, { type FastifyInstance } from "fastify"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { appendRemember, PolicyEngine, PolicyStore, redact } from "@gatehouse/policy"
import { AuditWriter } from "@gatehouse/shared/audit"
import { GatehouseConfig } from "@gatehouse/shared/node"
import { registerApi, queryAudit, regressionsOf, type AdminContext } from "../src/api.js"
import { LooseningService } from "../src/loosening.js"
import { HostAudit } from "../src/hostaudit.js"
import { AI_MARK, ArtifactStore } from "../src/artifacts.js"
import { MemoryStore } from "../src/memory.js"
import { ProjectStore } from "../src/projects.js"
import { UsageStore } from "../src/usage.js"

/** What every page Claude saves starts with (B38). */
const MARKED = `<meta name="generator" content="${AI_MARK}">\n`

const REPO = path.resolve(import.meta.dirname, "../../..")
let root: string
let app: FastifyInstance
let ctx: AdminContext
let rulesPath: string
let auditDir: string
// The real Host keeps one config object and reads it as it goes, so the test does too.
const runningConfig = GatehouseConfig.parse({})

const verdict = (outcome: "allow" | "deny" | "escalate", ruleId: string) => ({
  outcome,
  ruleId,
  reason: `because ${ruleId}`,
  risk: outcome === "escalate" ? 60 : 5,
  decidedBy: "rules" as const,
  policyHash: "h",
})

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-api-"))
  rulesPath = path.join(root, "rules.yaml")
  fs.copyFileSync(path.join(REPO, "policy", "rules.yaml"), rulesPath)
  auditDir = path.join(root, "audit")
  const store = new PolicyStore({
    rulesPath,
    localPath: path.join(root, "rules.local.yaml"),
    workspaceRootsOverride: [root],
  })
  store.load()
  const writer = new AuditWriter({ dir: auditDir, redact: (v) => redact(v, { terms: [] }) })
  const audit = new HostAudit(writer)
  const engine = new PolicyEngine({ getPolicy: () => store.current })
  const env = { GATEHOUSE_CONFIG: path.join(root, "config.json") } as NodeJS.ProcessEnv
  ctx = {
    engine,
    store,
    pwsh: undefined,
    audit,
    auditDir,
    loadOptions: {
      rulesPath,
      localPath: path.join(root, "rules.local.yaml"),
      workspaceRootsOverride: [root],
    },
    env,
    config: () => runningConfig,
    log: () => undefined,
    projects: new ProjectStore(path.join(root, "projects")),
    memory: new MemoryStore(path.join(root, "memory")),
    artifacts: new ArtifactStore(path.join(root, "artifacts")),
  }
  for (const [tool, input, v, channel, project] of [
    [
      "Read",
      { file_path: path.join(root, "a.txt") },
      verdict("allow", "read-workspace"),
      "approver",
      "alpha",
    ],
    [
      "Bash",
      { command: "npm install left-pad" },
      verdict("escalate", "no-rule"),
      "desktop",
      "alpha",
    ],
    ["Bash", { command: "rm -rf /" }, verdict("deny", "destructive-shell"), "approver", "beta"],
  ] as const) {
    await audit.record({
      session: "s1",
      event: "decision",
      channel,
      tool,
      cwd: root,
      project,
      input,
      verdict: v,
      latencyMs: 3,
    })
  }
  app = Fastify()
  registerApi(app, ctx)
  await app.ready()
})

afterAll(async () => {
  await app.close()
  fs.rmSync(root, { recursive: true, force: true })
})

const get = async (url: string) => (await app.inject({ method: "GET", url })).json()

describe("audit endpoints", () => {
  it("lists newest first and pages with nextBefore", async () => {
    const all = await get("/api/audit?limit=10")
    expect(all.records.map((r: { seq: number }) => r.seq)).toEqual([3, 2, 1])
    const page = await get("/api/audit?limit=2")
    expect(page.records.length).toBe(2)
    expect(page.nextBefore).toBe(2)
    const rest = await get(`/api/audit?limit=2&before=${page.nextBefore}`)
    expect(rest.records.map((r: { seq: number }) => r.seq)).toEqual([1])
    expect(rest.nextBefore).toBeUndefined()
  })

  it("filters by decision, channel, project, rule and text", async () => {
    expect((await get("/api/audit?decision=deny")).records.length).toBe(1)
    expect((await get("/api/audit?channel=desktop")).records[0].tool).toBe("Bash")
    expect((await get("/api/audit?project=alpha")).records.length).toBe(2)
    expect((await get("/api/audit?rule=DESTRUCTIVE")).records.length).toBe(1)
    expect((await get("/api/audit?q=left-pad")).records.length).toBe(1)
    expect((await get("/api/audit?q=nothing-like-this")).records.length).toBe(0)
    expect(queryAudit(auditDir, { limit: 5, session: "other" }).records).toEqual([])
  })

  it("reports an intact chain, then a broken one", async () => {
    const ok = await get("/api/audit/verify")
    expect(ok).toMatchObject({ ok: true, records: 3, problems: [] })
    const file = path.join(
      auditDir,
      fs.readdirSync(auditDir).find((f) => f.endsWith(".jsonl")) as string,
    )
    const text = fs.readFileSync(file, "utf8")
    fs.writeFileSync(file, text.replace("destructive-shell", "destructive-shelx"))
    const broken = await get("/api/audit/verify")
    expect(broken.ok).toBe(false)
    expect(broken.problems.length).toBeGreaterThan(0)
    fs.writeFileSync(file, text)
  })

  it("exports the log as it is on disk", async () => {
    const res = await app.inject({ method: "GET", url: "/api/audit/export" })
    expect(res.headers["content-type"]).toContain("application/x-ndjson")
    expect(res.headers["content-disposition"]).toContain("attachment")
    expect(res.body.trim().split("\n").length).toBe(3)
  })

  it("exports a bundle that can be checked, as a zip, and records that it did (G30)", async () => {
    const res = await app.inject({ method: "GET", url: "/api/audit/bundle" })
    expect(res.statusCode).toBe(200)
    expect(res.headers["content-type"]).toContain("application/zip")
    expect(res.headers["content-disposition"]).toMatch(/codehouse-audit-\d{4}-\d{2}-\d{2}\.zip/)
    expect(res.rawPayload.subarray(0, 2).toString()).toBe("PK")
    const log = await app.inject({ method: "GET", url: "/api/audit/export" })
    expect(log.body).toContain('"event":"audit_exported"')
  })
})

describe("policy endpoints", () => {
  it("returns the rules file, its hash and the loaded rules", async () => {
    const p = await get("/api/policy")
    expect(p.rulesYaml).toBe(fs.readFileSync(rulesPath, "utf8"))
    expect(p.rulesYamlHash).toMatch(/^[0-9a-f]{64}$/)
    expect(p.rules.allow.length).toBeGreaterThan(0)
    expect(p.status.errors).toEqual([])
  })

  it("tests a command without writing to the audit log", async () => {
    const before = (await get("/api/audit?limit=50")).records.length
    const post = (body: unknown) =>
      app.inject({ method: "POST", url: "/api/policy/test", payload: body as object })
    const r = await post({ toolName: "Bash", input: { command: "git status" }, cwd: root })
    expect(r.statusCode).toBe(200)
    expect(r.json().outcome).toBe("allow")
    const d = await post({
      toolName: "Bash",
      input: { command: "git push --force origin main" },
      cwd: root,
    })
    expect(d.json().outcome).not.toBe("allow")
    expect((await get("/api/audit?limit=50")).records.length).toBe(before)
    for (const bad of [
      {},
      { toolName: "Bash", input: "x", cwd: root },
      { toolName: "", input: {}, cwd: root },
    ]) {
      expect((await post(bad)).statusCode).toBe(400)
    }
  })

  it("replays a candidate against the log and lists what would change", async () => {
    const yaml = fs.readFileSync(rulesPath, "utf8")
    const same = await app.inject({
      method: "POST",
      url: "/api/policy/replay",
      payload: { rulesYaml: yaml },
    })
    expect(same.statusCode).toBe(200)
    expect(same.json().total).toBe(3)
    expect(same.json().changes).toEqual([])
    const bad = await app.inject({
      method: "POST",
      url: "/api/policy/replay",
      payload: { rulesYaml: "version: 1\nnope: [" },
    })
    expect(bad.statusCode).toBe(422)
    expect(bad.json().errors.length).toBeGreaterThan(0)
    expect(
      (await app.inject({ method: "POST", url: "/api/policy/replay", payload: {} })).statusCode,
    ).toBe(400)
  })

  it("activates only a valid file, only on the hash it was based on, and audits it", async () => {
    const p = await get("/api/policy")
    const put = (body: unknown) =>
      app.inject({ method: "PUT", url: "/api/policy/rules", payload: body as object })
    expect((await put({ yaml: "x" })).statusCode).toBe(400)
    expect((await put({ yaml: p.rulesYaml, baseHash: "0".repeat(64) })).statusCode).toBe(409)
    const broken = await put({ yaml: "not: [valid", baseHash: p.rulesYamlHash })
    expect(broken.statusCode).toBe(422)
    expect(fs.readFileSync(rulesPath, "utf8")).toBe(p.rulesYaml)
    const edited = p.rulesYaml + "\n# edited from the desktop\n"
    const ok = await put({ yaml: edited, baseHash: p.rulesYamlHash })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ ok: true, audited: true })
    expect(fs.readFileSync(rulesPath, "utf8")).toBe(edited)
    const last = (await get("/api/audit?limit=1")).records[0]
    expect(last).toMatchObject({ event: "policy_activated", channel: "desktop" })
    expect((await get("/api/audit/verify")).ok).toBe(true)
  })

  it("refuses rules that would allow what was refused or asked about until you type the phrase, and saves a tightening at once (D-026)", async () => {
    await ctx.audit.record({
      session: "s1",
      event: "decision",
      channel: "approver",
      tool: "Bash",
      cwd: root,
      project: "alpha",
      input: { command: "echo hello" },
      verdict: verdict("escalate", "no-rule"),
      latencyMs: 1,
    })
    const put = (body: unknown) =>
      app.inject({ method: "PUT", url: "/api/policy/rules", payload: body as object })
    let p = await get("/api/policy")
    const looser = p.rulesYaml.replace('"npm test*",', '"npm test*", "echo hello*",')
    expect(looser).not.toBe(p.rulesYaml)
    const blocked = await put({ yaml: looser, baseHash: p.rulesYamlHash })
    expect(blocked.statusCode).toBe(409)
    const reg = blocked.json().regression
    expect(reg.phrase).toBe("allow 1")
    expect(reg.changes).toMatchObject([
      { summary: "Bash: echo hello", before: { outcome: "escalate" }, after: { outcome: "allow", ruleId: "safe-shell" } },
    ])
    expect(fs.readFileSync(rulesPath, "utf8")).toBe(p.rulesYaml)
    expect((await get("/api/audit?limit=1")).records[0]).toMatchObject({ event: "policy_regression_blocked" })
    // The wrong phrase saves nothing.
    expect((await put({ yaml: looser, baseHash: p.rulesYamlHash, confirm: "allow 2" })).statusCode).toBe(409)
    const ok = await put({ yaml: looser, baseHash: p.rulesYamlHash, confirm: "allow 1" })
    expect(ok.statusCode).toBe(200)
    expect((await get("/api/audit?limit=2")).records.map((r: { event: string }) => r.event)).toEqual([
      "policy_activated",
      "policy_regression_accepted",
    ])
    // Only the last 90 days count.
    expect((await regressionsOf(ctx, ctx.store.current!)).total).toBeGreaterThan(0)
    expect((await regressionsOf(ctx, ctx.store.current!, Date.now() + 91 * 86_400_000)).total).toBe(0)
    // Taking it out again only tightens: saved at once.
    p = await get("/api/policy")
    const tighter = p.rulesYaml.replace(' "echo hello*",', "")
    expect(tighter).not.toBe(p.rulesYaml)
    expect((await put({ yaml: tighter, baseHash: p.rulesYamlHash })).statusCode).toBe(200)
    expect((await get("/api/audit/verify")).ok).toBe(true)
  })
})

describe("a second confirmation for loosening (D-024)", () => {
  it("does not apply a loosening until the phrase is typed and ten minutes pass; a tightening applies at once", async () => {
    let now = Date.parse("2026-11-12T10:00:00Z")
    const notes: string[] = []
    ctx.loosening = new LooseningService({ dataDir: path.join(root, "loosen"), audit: ctx.audit, reload: () => ctx.store.load(), notify: (t) => notes.push(t), log: () => undefined, now: () => now })
    try {
      const put = (body: unknown) => app.inject({ method: "PUT", url: "/api/policy/rules", payload: body as object })
      const p = await get("/api/policy")
      // Removing a deny rule loosens.
      const looser = p.rulesYaml.replace(/\n  - id: outside-workspace-write\n[\s\S]*?(?=\n  - id: |\n\n)/, "")
      expect(looser).not.toBe(p.rulesYaml)
      const first = await put({ yaml: looser, baseHash: p.rulesYamlHash })
      expect(first.statusCode).toBe(409)
      expect(first.json().loosening.changes).toEqual(["the deny rule outside-workspace-write is removed or switched off"])
      const ok = await put({ yaml: looser, baseHash: p.rulesYamlHash, confirmLoosen: "loosen" })
      expect(ok.statusCode).toBe(200)
      expect(ok.json().pending.applyAt).toBe("2026-11-12T10:10:00.000Z")
      expect(fs.readFileSync(rulesPath, "utf8")).toBe(p.rulesYaml)
      expect(notes).toHaveLength(1)
      // Not yet; then after the cooling-off it applies.
      now += 9 * 60_000
      expect(await ctx.loosening.tick()).toBe(false)
      expect(fs.readFileSync(rulesPath, "utf8")).toBe(p.rulesYaml)
      now += 2 * 60_000
      expect(await ctx.loosening.tick()).toBe(true)
      expect(fs.readFileSync(rulesPath, "utf8")).toBe(looser)
      expect((await get("/api/audit?limit=1")).records[0]).toMatchObject({ event: "policy_loosening_applied" })
      // Putting the deny rule back only tightens: it applies at once.
      const q = await get("/api/policy")
      const back = await put({ yaml: p.rulesYaml, baseHash: q.rulesYamlHash })
      expect(back.statusCode).toBe(200)
      expect(back.json().pending).toBeUndefined()
      expect(fs.readFileSync(rulesPath, "utf8")).toBe(p.rulesYaml)
    } finally {
      ctx.loosening = undefined
    }
  })
})

describe("remember rules", () => {
  it("removes one by id and audits it, and says so when it is gone", async () => {
    const localPath = path.join(root, "rules.local.yaml")
    const { id } = await appendRemember(localPath, { tool: "Bash", command: "npm test" })
    ctx.store.load()
    expect((await get("/api/policy")).remember.map((r: { id: string }) => r.id)).toContain(id)
    const post = (body: unknown) =>
      app.inject({ method: "POST", url: "/api/policy/remember/remove", payload: body as object })
    expect((await post({})).statusCode).toBe(400)
    expect((await post({ id: "remember-nope" })).statusCode).toBe(404)
    const ok = await post({ id })
    expect(ok.statusCode).toBe(200)
    expect((await get("/api/policy")).remember.map((r: { id: string }) => r.id)).not.toContain(id)
    expect((await get("/api/audit?limit=1")).records[0]).toMatchObject({
      event: "remember_removed",
    })
    expect((await post({ id })).statusCode).toBe(404)
  })

  it("says when each was added and last used, from the audit log (G29)", async () => {
    const localPath = path.join(root, "rules.local.yaml")
    const used = await appendRemember(localPath, { tool: "Bash", command: "npm run dev" })
    const idle = await appendRemember(localPath, { tool: "Bash", command: "npm run lint" })
    ctx.store.load()
    await ctx.audit.record({
      session: "s1",
      event: "evaluate_permission",
      channel: "approver",
      tool: "Bash",
      input: { command: "npm run dev" },
      verdict: {
        outcome: "allow",
        ruleId: used.id,
        reason: "Allowed by rule.",
        risk: 0,
        decidedBy: "rules",
        policyHash: "h",
      },
      latencyMs: 1,
    })
    const rules = (await get("/api/policy/remember/usage")).rules as Array<{
      id: string
      uses: number
      createdAt?: string
      lastUsed?: string
    }>
    const a = rules.find((r) => r.id === used.id)!
    const b = rules.find((r) => r.id === idle.id)!
    expect(a).toMatchObject({ uses: 1 })
    expect(a.lastUsed).toBeTruthy()
    expect(a.createdAt).toBeTruthy()
    expect(b).toMatchObject({ uses: 0 })
    expect(b.lastUsed).toBeUndefined()
  })
})

describe("settings endpoints", () => {
  it("rejects unknown keys and bad values", async () => {
    const put = (body: unknown) =>
      app.inject({ method: "PUT", url: "/api/settings", payload: body as object })
    expect((await put({ surprise: 1 })).statusCode).toBe(422)
    expect((await put({ phoneExpiryMs: 5 })).statusCode).toBe(422)
    expect(
      (await put({ quietHours: { start: "25:00", end: "07:00", tz: "Europe/London" } })).statusCode,
    ).toBe(422)
    expect(fs.existsSync(path.join(root, "config.json"))).toBe(false)
  })

  it("keeps a setting a newer version wrote, but still refuses one nobody has", async () => {
    const put = (body: unknown) =>
      app.inject({ method: "PUT", url: "/api/settings", payload: body as object })
    fs.writeFileSync(path.join(root, "config.json"), JSON.stringify({ fromNewer: { a: 1 } }))
    expect((await put({ fromNewer: { a: 1 }, hardTimeoutMs: 60_000 })).statusCode).toBe(200)
    expect(JSON.parse(fs.readFileSync(path.join(root, "config.json"), "utf8")).fromNewer).toEqual({
      a: 1,
    })
    const r = await put({ fromNewer: { a: 2 } })
    expect(r.statusCode).toBe(422)
    expect(r.json().errors).toEqual(["fromNewer: not a setting Codehouse knows"])
    expect((await put({ fromNewer: { a: 1 }, typo: true })).statusCode).toBe(422)
    fs.rmSync(path.join(root, "config.json"))
  })

  it("saves valid settings, says a restart is needed, and records names but not values", async () => {
    const r = await app.inject({
      method: "PUT",
      url: "/api/settings",
      payload: {
        expectedOrg: "ACN - Premium",
        redactTerms: ["SecretClient"],
        workspaceRoots: ["C:/dev"],
      },
    })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ ok: true, restartRequired: true, audited: true })
    expect(JSON.parse(fs.readFileSync(path.join(root, "config.json"), "utf8")).expectedOrg).toBe(
      "ACN - Premium",
    )
    const s = await get("/api/settings")
    expect(s.saved.redactTerms).toEqual(["SecretClient"])
    const log = await app.inject({ method: "GET", url: "/api/audit/export" })
    expect(log.body).not.toContain("SecretClient")
    expect(log.body).toContain("redactTerms")
  })

  it("applies the organisation, the redaction list and the digest time at once, and says a restart is only for the rest", async () => {
    const put = (body: unknown) =>
      app.inject({ method: "PUT", url: "/api/settings", payload: body as object })
    const live = await put({
      expectedOrg: "Another Org",
      redactTerms: ["Acme"],
      digestTime: "09:30",
      phoneExpiryMs: 120000,
    })
    expect(live.json()).toMatchObject({ ok: true, restartRequired: true })
    expect(live.json().appliedNow).toEqual(
      expect.arrayContaining(["expectedOrg", "redactTerms", "digestTime"]),
    )
    expect(ctx.config()).toMatchObject({
      expectedOrg: "Another Org",
      redactTerms: ["Acme"],
      digestTime: "09:30",
    })
    const onlyLive = await put({
      expectedOrg: "Third Org",
      redactTerms: [],
      digestTime: null,
    })
    expect(onlyLive.json()).toMatchObject({ ok: true, restartRequired: false })
    expect(ctx.config().expectedOrg).toBe("Third Org")
    expect(ctx.config().digestTime).toBeNull()
    const cleared = await put({})
    expect(cleared.json().restartRequired).toBe(false)
    expect(ctx.config().expectedOrg).toBeUndefined()
  })

  it("says no restart is needed when nothing differs from what is running", async () => {
    const r = await app.inject({ method: "PUT", url: "/api/settings", payload: {} })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ ok: true, restartRequired: false, changed: [] })
  })
})
describe("insights endpoints", () => {
  const human = (
    input: unknown,
    by: "human-desktop" | "human-phone" | "timeout" = "human-desktop",
    outcome: "allow" | "deny" = "allow",
  ) =>
    ctx.audit.record({
      session: "s9",
      event: "human_decision",
      channel: by === "human-phone" ? "phone" : "desktop",
      tool: "Bash",
      cwd: root,
      project: "alpha",
      input,
      verdict: { ...verdict(outcome, "package-install"), decidedBy: by },
      latencyMs: 4000,
    })

  it("reports analytics and a digest from the log", async () => {
    await ctx.audit.record({
      session: "s9",
      event: "evaluate_permission",
      channel: "approver",
      tool: "Bash",
      cwd: root,
      project: "alpha",
      input: { command: "npm install left-pad" },
      verdict: verdict("escalate", "package-install"),
      latencyMs: 2,
    })
    await human({ command: "npm install left-pad" })
    const a = await get("/api/analytics?days=7")
    expect(a.byOutcome.escalate).toBeGreaterThanOrEqual(1)
    const rule = a.byRule.find((r: { ruleId: string }) => r.ruleId === "package-install")
    expect(rule).toMatchObject({ escalated: 1, approved: 1 })
    expect(a.timeToDecideMs.p50).toBe(4000)
    const d = await get("/api/digest")
    expect(d.text).toMatch(/^In the last 24 hours:/)
    expect(d.askedYou).toBeGreaterThanOrEqual(1)
  })

  it("suggests only a call approved three times, accepts it as one exact rule, and refuses anything wider", async () => {
    const cmd = { command: "npm install left-pad" }
    await human(cmd)
    await human(cmd)
    const list = await get("/api/suggestions")
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      approvals: 3,
      candidate: { tool: "Bash", command: "npm install left-pad" },
    })
    expect(list[0].preview).toContain("exactly")
    const post = (body: unknown) =>
      app.inject({ method: "POST", url: "/api/suggestions/accept", payload: body as object })
    expect((await post({})).statusCode).toBe(400)
    expect((await post({ candidate: { tool: "Bash", command: "a", path: "b" } })).statusCode).toBe(
      400,
    )
    expect(
      (await post({ candidate: { tool: "Bash", command: "npm install a && rm -rf /" } }))
        .statusCode,
    ).toBe(422)
    expect(
      (await post({ candidate: { tool: "Bash", command: "git push --force origin main" } }))
        .statusCode,
    ).toBe(422)
    const ok = await post({ candidate: list[0].candidate, cwd: root })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ ok: true, added: true })
    expect((await get("/api/policy")).remember.length).toBeGreaterThanOrEqual(1)
    expect((await get("/api/audit?limit=1")).records[0]).toMatchObject({ event: "remember_added" })
    expect(await get("/api/suggestions")).toEqual([])
    expect((await post({ candidate: list[0].candidate, cwd: root })).statusCode).toBe(422)
  })

  it("does not suggest a call that was ever denied or left to time out", async () => {
    const cmd = { command: "npm install is-odd" }
    await human(cmd)
    await human(cmd)
    await human(cmd)
    await human(cmd, "human-desktop", "deny")
    expect(
      (await get("/api/suggestions")).some(
        (x: { candidate: { command?: string } }) => x.candidate.command === "npm install is-odd",
      ),
    ).toBe(false)
  })

  it("opens the folder chooser through the picker it is given, and says when you cancel", async () => {
    const starts: Array<string | undefined> = []
    ctx.pickFolder = async (start) => {
      starts.push(start)
      return start === "cancel" ? undefined : "C:\dev\chosen"
    }
    const ok = await app.inject({
      method: "POST",
      url: "/api/pick-folder",
      payload: { start: "C:\dev" },
    })
    expect(ok.json()).toEqual({ path: "C:\dev\chosen" })
    const no = await app.inject({
      method: "POST",
      url: "/api/pick-folder",
      payload: { start: "cancel" },
    })
    expect(no.json()).toEqual({ path: null })
    const bad = await app.inject({
      method: "POST",
      url: "/api/pick-folder",
      payload: { start: 42 },
    })
    expect(bad.statusCode).toBe(200)
    expect(starts.at(-1)).toBeUndefined()
    delete ctx.pickFolder
    const none = await app.inject({ method: "POST", url: "/api/pick-folder", payload: {} })
    expect(none.statusCode).toBe(501)
  })

  it("reports the Approver's status, tools and recent decisions for the workbench", async () => {
    const info = (await app.inject({ method: "GET", url: "/api/approver" })).json()
    expect(info.supervised).toBe(false)
    expect(info.tools.map((t: { name: string }) => t.name)).toEqual([
      "evaluate_permission",
      "explain_verdict",
      "policy_status",
      "approval_prompt",
    ])
    expect(info.recent.length).toBeGreaterThan(0)
    expect(info.recent.every((r: { outcome: string }) => typeof r.outcome === "string")).toBe(true)
    // Only the Approver's own decisions: none of the desktop's.
    expect(JSON.stringify(info.recent)).not.toContain("npm install left-pad")
  })

  it("restarts the Approver only through its supervisor, and audits the restart", async () => {
    expect((await app.inject({ method: "POST", url: "/api/approver/restart" })).statusCode).toBe(
      409,
    )
    let restarts = 0
    let state = "up"
    ctx.approver = {
      state: () => state,
      restart: async () => {
        restarts++
        state = "up"
      },
    }
    try {
      const r = await app.inject({ method: "POST", url: "/api/approver/restart" })
      expect(r.json()).toEqual({ ok: true, state: "up" })
      expect(restarts).toBe(1)
      const audit = (await app.inject({ method: "GET", url: "/api/audit?limit=5" })).json()
      expect(JSON.stringify(audit)).toContain("approver-restarted")
      ctx.approver.restart = async () => {
        throw new Error("port in use")
      }
      const bad = await app.inject({ method: "POST", url: "/api/approver/restart" })
      expect(bad.statusCode).toBe(500)
      expect(bad.json().error).toContain("port in use")
    } finally {
      delete ctx.approver
    }
  })

  describe("the rule library", () => {
    const swap = () => {
      const before = { loadOptions: ctx.loadOptions, store: ctx.store }
      const userRulesPath = path.join(root, "rules.user.yaml")
      const loadOptions = {
        ...ctx.loadOptions,
        libraryDir: path.join(REPO, "policy", "library"),
        userRulesPath,
      }
      const store = new PolicyStore(loadOptions)
      store.load()
      ctx.loadOptions = loadOptions
      ctx.store = store
      return {
        userRulesPath,
        restore: () => {
          ctx.loadOptions = before.loadOptions
          ctx.store = before.store
          fs.rmSync(userRulesPath, { force: true })
        },
      }
    }

    it("lists the packs, all off, and the built-in rules with the floor and deny fixed", async () => {
      const t = swap()
      try {
        const lib = (await app.inject({ method: "GET", url: "/api/library" })).json()
        expect(lib.errors).toEqual([])
        expect(lib.packs.length).toBeGreaterThanOrEqual(10)
        expect(lib.packs.every((p: { on: boolean }) => !p.on)).toBe(true)
        const floor = lib.base.find((r: { id: string }) => r.id === "secrets-files")
        expect(floor).toMatchObject({ section: "floor", fixed: true })
        expect(lib.base.find((r: { id: string }) => r.id === "safe-shell")).toMatchObject({
          fixed: false,
        })
      } finally {
        t.restore()
      }
    })

    it("saves only rules that load, applies them at once, and audits what changed", async () => {
      const t = swap()
      try {
        const ok = await app.inject({
          method: "PUT",
          url: "/api/library",
          payload: { version: 1, packs: ["node-dev"], disabled: ["safe-shell"] },
        })
        expect(ok.statusCode).toBe(200)
        expect(ok.json().changed).toEqual(["pack on: node-dev", "switched off: safe-shell"])
        expect(ctx.store.current?.rules.allow.some((r) => r.id === "node-dev-scripts")).toBe(true)
        expect(ctx.store.current?.rules.allow.some((r) => r.id === "safe-shell")).toBe(false)
        const lib = (await app.inject({ method: "GET", url: "/api/library" })).json()
        expect(lib.base.find((r: { id: string }) => r.id === "safe-shell")).toMatchObject({
          off: true,
        })
        expect(lib.packs.find((p: { id: string }) => p.id === "node-dev").on).toBe(true)
        const log = await app.inject({ method: "GET", url: "/api/audit/export" })
        expect(log.body).toContain("policy-library-changed")

        const saved = fs.readFileSync(t.userRulesPath, "utf8")
        for (const payload of [
          { version: 1, disabled: ["secrets-files"] },
          { version: 1, packs: ["no-such-pack"] },
          { version: 1, floor: [] },
          { version: 1, allow: [{ id: "my-everything" }] },
        ]) {
          const r = await app.inject({ method: "PUT", url: "/api/library", payload })
          expect(r.statusCode, JSON.stringify(payload)).toBe(422)
        }
        // A refused save writes nothing.
        expect(fs.readFileSync(t.userRulesPath, "utf8")).toBe(saved)
      } finally {
        t.restore()
      }
    })

    it("saves a choice that would allow what was refused only with the typed phrase in ?confirm= (D-026)", async () => {
      const t = swap()
      try {
        await ctx.audit.record({
          session: "s1",
          event: "decision",
          channel: "approver",
          tool: "Bash",
          cwd: root,
          input: { command: "echo library" },
          verdict: verdict("escalate", "no-rule"),
          latencyMs: 1,
        })
        const payload = { version: 1, allow: [{ id: "my-echo", commands: ["echo library*"] }] }
        const blocked = await app.inject({ method: "PUT", url: "/api/library", payload })
        expect(blocked.statusCode).toBe(409)
        const { phrase } = blocked.json().regression
        expect(fs.existsSync(t.userRulesPath)).toBe(false)
        const ok = await app.inject({ method: "PUT", url: `/api/library?confirm=${encodeURIComponent(phrase)}`, payload })
        expect(ok.statusCode).toBe(200)
        expect(ctx.store.current?.rules.allow.some((r) => r.id === "my-echo")).toBe(true)
      } finally {
        t.restore()
      }
    })

    it("tries asks against candidate choices, without saving or recording anything (W1-17)", async () => {
      const t = swap()
      try {
        const before = (await app.inject({ method: "GET", url: "/api/audit/export" })).body
        const ask = { toolName: "Bash", input: { command: "git status" }, cwd: process.cwd() }
        const run = async (rules: object) =>
          app.inject({ method: "POST", url: "/api/library/try", payload: { rules, asks: [ask] } })
        const plain = await run({ version: 1 })
        expect(plain.statusCode).toBe(200)
        expect(plain.json().verdicts[0]).toMatchObject({ outcome: "allow", ruleId: "safe-shell" })
        // The same ask, with that rule switched off in the candidate: it no longer goes through by itself.
        const off = await run({ version: 1, disabled: ["safe-shell"] })
        expect(off.json().verdicts[0].outcome).not.toBe("allow")
        expect(fs.existsSync(t.userRulesPath)).toBe(false)
        expect((await app.inject({ method: "GET", url: "/api/audit/export" })).body).toBe(before)
        const many = await app.inject({
          method: "POST",
          url: "/api/library/try",
          payload: { rules: { version: 1 }, asks: Array.from({ length: 21 }, () => ask) },
        })
        expect(many.statusCode).toBe(400)
        const floorOff = await run({ version: 1, disabled: ["secrets-files"] })
        expect(floorOff.statusCode).toBe(422)
      } finally {
        t.restore()
      }
    })

    it("previews which past decisions a change would alter, without saving", async () => {
      const t = swap()
      try {
        const r = await app.inject({
          method: "POST",
          url: "/api/library/preview",
          payload: { version: 1, disabled: ["read-workspace"] },
        })
        expect(r.statusCode).toBe(200)
        expect(r.json()).toHaveProperty("candidateHash")
        expect(fs.existsSync(t.userRulesPath)).toBe(false)
      } finally {
        t.restore()
      }
    })
  })

  it("starts the Relay inside Codehouse, remembers it for next time, audits it, and forgets it on stop", async () => {
    expect(
      (await app.inject({ method: "POST", url: "/api/relay/local/start", payload: {} })).statusCode,
    ).toBe(501)
    let state: "off" | "running" = "off"
    ctx.localRelay = {
      status: () => ({ state, port: 8099, publicUrl: "https://x.ts.net" }),
      start: async (publicUrl, port) => {
        state = "running"
        return { state, port, publicUrl: new URL(publicUrl).origin }
      },
      stop: async () => {
        state = "off"
      },
    }
    try {
      const bad = await app.inject({
        method: "POST",
        url: "/api/relay/local/start",
        payload: { port: 8099 },
      })
      expect(bad.statusCode).toBe(400)
      const r = await app.inject({
        method: "POST",
        url: "/api/relay/local/start",
        payload: { publicUrl: "https://x.ts.net", port: 8099 },
      })
      expect(r.json()).toMatchObject({ state: "running", port: 8099 })
      expect(runningConfig.localRelay).toEqual({
        enabled: true,
        publicUrl: "https://x.ts.net",
        port: 8099,
      })
      const saved = JSON.parse(fs.readFileSync(path.join(root, "config.json"), "utf8"))
      expect(saved.localRelay).toEqual({ enabled: true, publicUrl: "https://x.ts.net", port: 8099 })
      const status = (await app.inject({ method: "GET", url: "/api/relay/local" })).json()
      expect(status).toMatchObject({ state: "running", saved: { enabled: true } })
      const log = await app.inject({ method: "GET", url: "/api/audit/export" })
      expect(log.body).toContain("relay-local-started")
      await app.inject({ method: "POST", url: "/api/relay/local/stop" })
      expect(runningConfig.localRelay).toBeUndefined()
      expect(
        JSON.parse(fs.readFileSync(path.join(root, "config.json"), "utf8")).localRelay,
      ).toBeUndefined()
    } finally {
      delete ctx.localRelay
    }
  })

  it("switches ntfy on with two fresh random topics, keeps them on save, and audits it", async () => {
    let started = 0
    ctx.ntfy = {
      status: () => ({
        enabled: runningConfig.push?.ntfy?.enabled === true,
        listening: true,
        sent: 0,
        ...(runningConfig.push?.ntfy ? { topic: runningConfig.push.ntfy.topic } : {}),
      }),
      start: () => void started++,
      stop: () => undefined,
      test: async () => ({ ok: true }),
    }
    try {
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/push/ntfy/enable",
            payload: { server: "http://ntfy.example" },
          })
        ).statusCode,
      ).toBe(400)
      const on = await app.inject({
        method: "POST",
        url: "/api/push/ntfy/enable",
        payload: { maxRisk: 99 },
      })
      expect(on.statusCode).toBe(200)
      const first = runningConfig.push?.ntfy
      expect(first).toMatchObject({ enabled: true, server: "https://ntfy.sh", maxRisk: 84 })
      expect(first?.topic).toMatch(/^codeh-[a-z2-9]{4}(-[a-z2-9]{4}){4}$/)
      expect(first?.topic).not.toBe(first?.replyTopic)
      expect(started).toBe(1)
      // Saving again keeps the topics, so the phone subscription keeps working.
      await app.inject({ method: "POST", url: "/api/push/ntfy/enable", payload: { maxRisk: 39 } })
      expect(runningConfig.push?.ntfy?.topic).toBe(first?.topic)
      expect(runningConfig.push?.ntfy?.maxRisk).toBe(39)
      // New topics on request.
      await app.inject({
        method: "POST",
        url: "/api/push/ntfy/enable",
        payload: { newTopics: true },
      })
      expect(runningConfig.push?.ntfy?.topic).not.toBe(first?.topic)
      await app.inject({ method: "POST", url: "/api/push/ntfy/disable" })
      expect(runningConfig.push?.ntfy?.enabled).toBe(false)
      const log = await app.inject({ method: "GET", url: "/api/audit/export" })
      expect(log.body).toContain("push-ntfy-enabled")
      expect(log.body).toContain("push-ntfy-disabled")
      expect((await app.inject({ method: "POST", url: "/api/push/ntfy/test" })).json()).toEqual({
        ok: true,
      })
    } finally {
      delete ctx.ntfy
    }
  })

  it("takes back a topic Codehouse makes, even pasted as an address, and refuses any other", async () => {
    ctx.ntfy = {
      status: () => ({ enabled: true, listening: true, sent: 0 }),
      start: () => undefined,
      stop: () => undefined,
      test: async () => ({ ok: true }),
    }
    const enable = (payload: unknown) =>
      app.inject({ method: "POST", url: "/api/push/ntfy/enable", payload: payload as object })
    try {
      await enable({})
      const before = runningConfig.push?.ntfy
      // As the phone shows it: an address, with spaces around it.
      const typed = await enable({
        topic: " https://ntfy.sh/codeh-abcd-efgh-jkmn-pqrs-tuvw ",
        maxRisk: 39,
      })
      expect(typed.statusCode).toBe(200)
      expect(runningConfig.push?.ntfy).toMatchObject({
        topic: "codeh-abcd-efgh-jkmn-pqrs-tuvw",
        replyTopic: before?.replyTopic,
        maxRisk: 39,
      })
      await enable({ topic: "codeh-wxyz-2345-6789-abcd-efgh", newTopics: true })
      expect(runningConfig.push?.ntfy).toMatchObject({
        topic: "codeh-wxyz-2345-6789-abcd-efgh",
        replyTopic: before?.replyTopic,
      })
      // ntfy treats capitals as different letters, so a phone on this name would get nothing.
      const caps = await enable({ topic: "Codehouse-ABCD-EFGH-JKMN-PQRS-TUVW" })
      expect(caps.statusCode).toBe(400)
      expect(caps.json().error).toMatch(/capital letters/)
      // Whoever reads the topic can tap Approve, so a name someone could guess is refused. So is the older
      // mixed-case kind, and any with letters that are easy to mix up (owner, 30 Oct). Nothing changes.
      for (const topic of [
        "alerts",
        "codeh-abc",
        "codeh-abcd-efgh",
        "my-phone-topic-2026-abcdef",
        "codeh-t6YdOCy5dH5TBqoPnEXrLC",
        "codeh-abcd-efgh-jkmn-pqrs-tuvo",
        "codeh-abcd-efgh-jkmn-pqrs-tuv0",
        42,
      ]) {
        const r = await enable({ topic })
        expect(r.statusCode).toBe(400)
        expect(r.json().error).toMatch(/all lower case with no o or 0/)
      }
      expect(runningConfig.push?.ntfy?.topic).toBe("codeh-wxyz-2345-6789-abcd-efgh")
      const log = await app.inject({ method: "GET", url: "/api/audit/export" })
      expect(log.body).toContain("typedTopic")
      expect(log.body).not.toContain("wxyz-2345")
    } finally {
      delete ctx.ntfy
    }
  })

  it("signs in to an ntfy server that needs it, with the secret sealed away, never in the settings file or the audit (owner, 4 Nov)", async () => {
    let sealed: string | undefined
    ctx.ntfy = {
      status: () => ({
        enabled: true,
        listening: true,
        sent: 0,
        ...(runningConfig.push?.ntfy?.auth ? { auth: runningConfig.push.ntfy.auth } : {}),
      }),
      start: () => undefined,
      stop: () => undefined,
      test: async () => ({ ok: true }),
    }
    ctx.ntfySecrets = {
      has: () => sealed !== undefined,
      save: async (s: string) => void (sealed = s),
      forget: () => void (sealed = undefined),
    } as never
    const enable = (payload: object) =>
      app.inject({ method: "POST", url: "/api/push/ntfy/enable", payload })
    try {
      expect((await enable({ auth: "token" })).json().error).toMatch(/Give the access token/)
      expect((await enable({ auth: "basic", secret: "pw" })).json().error).toMatch(/user name/)
      expect((await enable({ auth: "key", secret: "x" })).statusCode).toBe(400)
      const on = await enable({
        server: "https://ntfy.internal.example",
        auth: "token",
        secret: "tk_live_123",
      })
      expect(on.statusCode).toBe(200)
      expect(sealed).toBe("tk_live_123")
      expect(runningConfig.push?.ntfy).toMatchObject({ auth: "token" })
      // Saving again without the token keeps the one sealed.
      expect((await enable({ maxRisk: 39 })).statusCode).toBe(200)
      expect(sealed).toBe("tk_live_123")
      await enable({ auth: "basic", user: "codehouse", secret: "s3cret-pw" })
      expect(runningConfig.push?.ntfy).toMatchObject({ auth: "basic", user: "codehouse" })
      expect(sealed).toBe("s3cret-pw")
      const file = fs.readFileSync(path.join(root, "config.json"), "utf8")
      expect(file).not.toMatch(/tk_live_123|s3cret-pw/)
      const log = (await app.inject({ method: "GET", url: "/api/audit/export" })).body
      expect(log).toContain("newSecret")
      expect(log).not.toMatch(/tk_live_123|s3cret-pw/)
      // No sign-in forgets the secret.
      await enable({ auth: "none" })
      expect(sealed).toBeUndefined()
      expect(runningConfig.push?.ntfy?.auth).toBeUndefined()
    } finally {
      delete ctx.ntfy
      delete ctx.ntfySecrets
    }
  })

  it("switches Slack on with both tokens sealed away, never in the settings file, and audits it", async () => {
    let sealed: unknown
    let hasTokens = false
    ctx.slack = {
      status: () => ({
        enabled: runningConfig.push?.slack?.enabled === true,
        connected: false,
        hasTokens,
        sent: 0,
      }),
      start: async () => undefined,
      stop: () => undefined,
      test: async () => ({ ok: true }),
      saveSecrets: async (v) => {
        sealed = v
        hasTokens = true
      },
      forgetSecrets: () => {
        hasTokens = false
      },
    }
    try {
      const post = (payload: object) =>
        app.inject({ method: "POST", url: "/api/push/slack/enable", payload })
      expect((await post({ userId: "U0OWNER1" })).statusCode).toBe(400)
      expect(
        (await post({ botToken: "abc", appToken: "def", userId: "U0OWNER1", channel: "C0123ABCD" }))
          .statusCode,
      ).toBe(400)
      expect(
        (
          await post({
            botToken: "xoxb-1-2-abc",
            appToken: "xapp-1-A-2-def",
            userId: "nope",
            channel: "C0123ABCD",
          })
        ).statusCode,
      ).toBe(400)
      const ok = await post({
        botToken: "xoxb-1-2-abc",
        appToken: "xapp-1-A-2-def",
        userId: "u0owner1",
        channel: "u0owner1",
      })
      expect(ok.statusCode).toBe(200)
      expect(sealed).toEqual({ botToken: "xoxb-1-2-abc", appToken: "xapp-1-A-2-def" })
      expect(runningConfig.push?.slack).toEqual({
        enabled: true,
        channel: "U0OWNER1",
        userId: "U0OWNER1",
        maxRisk: 69,
      })
      const file = fs.readFileSync(path.join(root, "config.json"), "utf8")
      expect(file).not.toContain("xoxb-")
      expect(file).not.toContain("xapp-")
      // Saving again without tokens keeps the sealed ones.
      expect(
        (await post({ userId: "U0OWNER1", channel: "C0123ABCD", maxRisk: 39 })).statusCode,
      ).toBe(200)
      expect(runningConfig.push?.slack?.channel).toBe("C0123ABCD")
      await app.inject({
        method: "POST",
        url: "/api/push/slack/disable",
        payload: { forgetTokens: true },
      })
      expect(runningConfig.push?.slack?.enabled).toBe(false)
      expect(hasTokens).toBe(false)
      const log = await app.inject({ method: "GET", url: "/api/audit/export" })
      expect(log.body).toContain("push-slack-enabled")
      expect(log.body).not.toContain("xoxb-1-2-abc")
    } finally {
      delete ctx.slack
    }
  })
})

describe("the plan meter's limits", () => {
  it("gives the account's limits, or null, and keeps an account name to the shape Codehouse makes", async () => {
    const asked: Array<[string, boolean]> = []
    ctx.planUsage = async (account, fresh) => {
      asked.push([account, fresh])
      return account === "main" ? { limits: [], at: "2026-10-31T10:00:00Z" } : undefined
    }
    try {
      const main = await app.inject({ method: "GET", url: "/api/plan-usage?fresh=1" })
      expect(main.json()).toEqual({ usage: { limits: [], at: "2026-10-31T10:00:00Z" } })
      const other = await app.inject({ method: "GET", url: "/api/plan-usage?account=personal" })
      expect(other.json()).toEqual({ usage: null })
      await app.inject({ method: "GET", url: "/api/plan-usage?account=..%2F..%2Fx" })
      expect(asked).toEqual([
        ["main", true],
        ["personal", false],
        ["main", false],
      ])
    } finally {
      delete ctx.planUsage
    }
  })
})

describe("the Usage page's report", () => {
  it("gives cost and tokens for a range of days, and refuses a range it cannot read", async () => {
    const usage = new UsageStore(undefined, () => new Date(2026, 9, 31, 9))
    usage.record("s1", "shop", { total_cost_usd: 1, num_turns: 1, usage: {} })
    ctx.usage = usage
    try {
      const ok = await app.inject({
        method: "GET",
        url: "/api/usage/report?from=2026-10-31&to=2026-10-31",
      })
      expect(ok.statusCode).toBe(200)
      expect(ok.json().days["2026-10-31"].s1.total.costUsd).toBe(1)
      for (const q of [
        "",
        "?from=2026-10-31",
        "?from=31-10-2026&to=2026-10-31",
        "?from=2026-11-01&to=2026-10-31",
      ]) {
        const bad = await app.inject({ method: "GET", url: `/api/usage/report${q}` })
        expect(bad.statusCode).toBe(400)
      }
    } finally {
      delete ctx.usage
    }
  })

  it("says what drove the usage for a real range of days and a session, and refuses one it cannot read (B15)", async () => {
    // The route once checked dates with its backslashes lost, so every real date was refused (inventory, 4 Nov).
    const ok = await app.inject({
      method: "GET",
      url: "/api/usage/drivers?from=2026-10-31&to=2026-11-04&session=01a1a559-4b41-72ef",
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ from: "2026-10-31", to: "2026-11-04" })
    for (const q of [
      "",
      "?from=2026-10-31",
      "?from=2026-11-05&to=2026-11-04",
      "?from=dddd-dd-dd&to=dddd-dd-dd",
    ]) {
      const bad = await app.inject({ method: "GET", url: `/api/usage/drivers${q}` })
      expect(bad.statusCode, q).toBe(400)
    }
  })
})

describe("chat project endpoints (owner's plan, W1-07)", () => {
  const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
    app.inject({ method, url, ...(payload ? { payload } : {}) })

  // Each of these makes a dozen audited writes; the 60 s limit is for a computer busy with other work, where one
  // took seconds in a 20 minute full run (31 Oct), as the checkpoint tests did.
  it("makes a project, keeps its instructions and files, and records each change without the content", async () => {
    expect((await call("POST", "/api/projects", { name: "Garden" })).statusCode).toBe(200)
    expect((await call("POST", "/api/projects", { name: "Garden" })).statusCode).toBe(409)
    expect((await call("POST", "/api/projects", { name: "../escape" })).statusCode).toBe(422)
    const text = "Secret plan: the gate code is 4401."
    expect((await call("PUT", "/api/projects/Garden/instructions", { text })).statusCode).toBe(200)
    expect((await call("PUT", "/api/projects/Garden/instructions", { text: 5 })).statusCode).toBe(
      422,
    )
    expect(
      (await call("PUT", "/api/projects/Garden/instructions", { text: "x".repeat(8001) }))
        .statusCode,
    ).toBe(413)
    const added = await call("POST", "/api/projects/Garden/files", {
      name: "beds.md",
      base64: Buffer.from("raised beds").toString("base64"),
    })
    expect(added.statusCode).toBe(200)
    expect(added.json().file).toEqual({ name: "beds.md", size: 11 })
    const got = (await call("GET", "/api/projects/Garden")).json().project
    expect(got).toEqual({
      name: "Garden",
      instructions: text,
      files: [{ name: "beds.md", size: 11 }],
    })
    expect((await call("GET", "/api/projects")).json().projects).toEqual([
      { name: "Garden", hasInstructions: true, files: 1 },
    ])
    expect((await call("DELETE", "/api/projects/Garden/files/beds.md")).statusCode).toBe(200)
    expect((await call("DELETE", "/api/projects/Garden/files/beds.md")).statusCode).toBe(404)
    // Each change is in the audit log, by name and size, and never the instructions themselves.
    const log = (await call("GET", "/api/audit?limit=20")).json().records as Array<{
      event: string
      inputJson: string
    }>
    const events = log.map((r) => r.event)
    for (const e of [
      "project_created",
      "project_instructions_changed",
      "project_file_added",
      "project_file_removed",
    ])
      expect(events, e).toContain(e)
    expect(JSON.stringify(log)).not.toContain("4401")
    expect((await call("DELETE", "/api/projects/Garden")).statusCode).toBe(200)
    expect((await call("GET", "/api/projects/Garden")).statusCode).toBe(404)
  }, 60_000)

  it("turns away what is not a project or a file name", async () => {
    await call("POST", "/api/projects", { name: "Plain" })
    expect((await call("GET", "/api/projects/con")).statusCode).toBe(422)
    const bad = await call("POST", "/api/projects/Plain/files", {
      name: "..\\x.md",
      base64: "eA==",
    })
    expect(bad.statusCode).toBe(422)
    expect((await call("POST", "/api/projects/Plain/files", { name: "x.md" })).statusCode).toBe(422)
    expect(
      (await call("POST", "/api/projects/Nothing/files", { name: "x.md", base64: "eA==" }))
        .statusCode,
    ).toBe(404)
  })

  it("takes global instructions as a setting an older version keeps", async () => {
    const put = (body: unknown) =>
      app.inject({ method: "PUT", url: "/api/settings", payload: body as object })
    expect((await put({ globalInstructions: "Be brief." })).statusCode).toBe(200)
    expect(
      JSON.parse(fs.readFileSync(path.join(root, "config.json"), "utf8")).globalInstructions,
    ).toBe("Be brief.")
    // It is read each time it is used: no restart.
    expect(runningConfig.globalInstructions).toBe("Be brief.")
    expect((await put({ globalInstructions: "x".repeat(8001) })).statusCode).toBe(422)
    delete runningConfig.globalInstructions
  })
})

describe("memory endpoints (owner's plan, W1-08)", () => {
  const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
    app.inject({ method, url, ...(payload ? { payload } : {}) })

  it("adds, edits and forgets, and records each change without the words", async () => {
    const made = await call("POST", "/api/memory", {
      scope: "everyone",
      topic: "Units",
      text: "The vault code is 7788.",
    })
    expect(made.statusCode).toBe(200)
    const id = made.json().entry.id as string
    expect(made.json().entry).toMatchObject({ topic: "Units", by: "you" })
    expect(
      (await call("POST", "/api/memory", { scope: "Home", topic: "Beds", text: "Raised." }))
        .statusCode,
    ).toBe(200)
    const all = (await call("GET", "/api/memory")).json()
    expect(all.everyone.map((e: { id: string }) => e.id)).toContain(id)
    expect(Object.keys(all.projects)).toEqual(["Home"])
    expect(
      (await call("PUT", "/api/memory/" + id, { text: "Prefers metric." })).json().entry.text,
    ).toBe("Prefers metric.")
    expect((await call("PUT", "/api/memory/nope", { text: "x" })).statusCode).toBe(404)
    expect((await call("PUT", "/api/memory/" + id, { text: "" })).statusCode).toBe(422)
    expect((await call("DELETE", "/api/memory/" + id)).statusCode).toBe(200)
    expect((await call("DELETE", "/api/memory/" + id)).statusCode).toBe(404)
    // Waited for, not read once: on a busy computer the last record can land a moment after the reply (it failed
    // three times only under load, 1 and 2 Nov). A record that never lands still fails.
    let log: Array<{ event: string }> = []
    await vi.waitFor(
      async () => {
        log = (await call("GET", "/api/audit?limit=30")).json().records as Array<{ event: string }>
        for (const e of ["memory_written", "memory_edited", "memory_forgotten"])
          expect(
            log.map((r) => r.event),
            e,
          ).toContain(e)
      },
      { timeout: 10_000, interval: 200 },
    )
    // Never the words themselves, even the one that was later edited out.
    expect(JSON.stringify(log)).not.toMatch(/7788|metric|Raised/)
  }, 60_000)

  it("refuses a bad topic, text or project name", async () => {
    expect((await call("POST", "/api/memory", { topic: "", text: "x" })).statusCode).toBe(422)
    expect(
      (await call("POST", "/api/memory", { topic: "t", text: "x".repeat(1001) })).statusCode,
    ).toBe(422)
    expect(
      (await call("POST", "/api/memory", { scope: "../escape", topic: "t", text: "x" })).statusCode,
    ).toBe(422)
  })

  it("exports as Markdown and imports it back, once", async () => {
    await call("POST", "/api/memory", { scope: "everyone", topic: "Tea", text: "Likes it strong." })
    const md = (await call("GET", "/api/memory-export")).json().markdown as string
    expect(md).toContain("- [Tea] Likes it strong.")
    expect((await call("POST", "/api/memory-import", { markdown: md })).json()).toMatchObject({
      added: 0,
    })
    expect(
      (
        await call("POST", "/api/memory-import", { markdown: "## Global\n- [New] A new one." })
      ).json(),
    ).toEqual({ added: 1, skipped: 0 })
    expect((await call("POST", "/api/memory-import", { markdown: 5 })).statusCode).toBe(422)
  }, 60_000)
})

describe("artifact endpoints (owner's plan, W1-09, ADR 0003)", () => {
  const SESSION = "019a0000-0000-7000-8000-0000000000aa"
  const call = (
    method: "GET" | "POST",
    url: string,
    payload?: object,
    headers?: Record<string, string>,
  ) => app.inject({ method, url, ...(payload ? { payload } : {}), ...(headers ? { headers } : {}) })

  it("lists what was saved, gives an address, and serves the page only in the sandbox", async () => {
    await ctx.artifacts!.save(SESSION, "Chart", "html", "<h1>hello</h1><script>1+1</script>")
    expect((await call("GET", "/api/artifacts?session=" + SESSION)).json().artifacts).toEqual([
      expect.objectContaining({ id: "chart", kind: "html" }),
    ])
    const open = await call("POST", "/api/artifacts/open", {
      session: SESSION,
      artifact: "chart",
      version: 1,
    })
    expect(open.statusCode).toBe(200)
    const where = open.json().path as string
    expect(where).toMatch(/^\/artifact\/[\w-]{20,}$/)
    // The same version gets the same address.
    expect(
      (
        await call("POST", "/api/artifacts/open", {
          session: SESSION,
          artifact: "chart",
          version: 1,
        })
      ).json().path,
    ).toBe(where)
    const page = await call("GET", where, undefined, { host: "127.0.0.1:5199" })
    expect(page.statusCode).toBe(200)
    // Marked as made by AI where a program can read it (B38).
    expect(page.body).toBe(`${MARKED}<h1>hello</h1><script>1+1</script>`)
    const csp = String(page.headers["content-security-policy"])
    expect(csp).toContain("sandbox allow-scripts;")
    expect(csp).toContain("connect-src 'none'")
    expect(csp).toContain("frame-ancestors http://127.0.0.1:5199")
    expect(csp).not.toContain("allow-same-origin")
    expect(page.headers["x-content-type-options"]).toBe("nosniff")
    expect(page.headers["cache-control"]).toBe("no-store")
    expect(String(page.headers["content-type"])).toContain("text/html")
  })

  it("has no address for what was not saved, or for a session that is not one", async () => {
    expect(
      (
        await call("POST", "/api/artifacts/open", {
          session: SESSION,
          artifact: "nope",
          version: 1,
        })
      ).statusCode,
    ).toBe(404)
    expect(
      (
        await call("POST", "/api/artifacts/open", {
          session: SESSION,
          artifact: "chart",
          version: 9,
        })
      ).statusCode,
    ).toBe(404)
    expect(
      (
        await call("POST", "/api/artifacts/open", {
          session: "../x",
          artifact: "chart",
          version: 1,
        })
      ).statusCode,
    ).toBe(422)
    expect((await call("GET", "/artifact/not-a-token")).statusCode).toBe(404)
    expect((await call("GET", "/api/artifacts?session=../x")).statusCode).toBe(422)
  })

  it("exports the stored page as it is", async () => {
    const r = await call(
      "GET",
      "/api/artifacts/export?session=" + SESSION + "&artifact=chart&version=1",
    )
    expect(r.json()).toEqual({
      name: "chart-v1.html",
      kind: "html",
      content: `${MARKED}<h1>hello</h1><script>1+1</script>`,
    })
    expect(
      (await call("GET", "/api/artifacts/export?session=" + SESSION + "&artifact=chart&version=7"))
        .statusCode,
    ).toBe(404)
  })
})
