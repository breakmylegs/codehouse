// ADR 0086 (owner, 6 Dec): a call a secret exception covers goes to you, on the desktop, in every mode. The Host's
// PreToolUse hook answers "ask" (never allow); canUseTool sends it to you in Manual and Max approval alike; your desktop
// allow is checked again, claims and hashes, and the command reports its exit status as text so its output can be
// masked; an allow from anywhere else is refused; the judge never answers it. An unlisted file is still denied.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { applyJudge, loadPolicy, PolicyEngine, type Policy } from "@gatehouse/policy"
import { createCanUseTool, type CanUseDeps } from "../src/canuse.js"
import { createFloorHook } from "../src/hooks.js"

const REPO = path.resolve(import.meta.dirname, "../../..")
let dir: string
let project: string
let policy: Policy
const NOW = Date.now()
const COVERED = 'ssh pve "bao kv put -mount=secret homarr api_key=- < /root/homarr/api.key"'

beforeAll(() => {
  dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-secret-flow-")))
  project = path.join(dir, "home-services")
  fs.mkdirSync(project)
  const file = path.join(dir, "secret-exceptions.json")
  fs.writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      exceptions: [{ id: "home-ops-keys", project, paths: ["/root/homarr/api.key"], via: ["ssh pve"], allow: ["reference", "pipe"], expires: new Date(NOW + 3600_000).toISOString(), endsWithSession: true, createdAt: new Date(NOW).toISOString() }],
    }),
  )
  policy = loadPolicy({ rulesPath: path.join(REPO, "policy", "rules.yaml"), workspaceRootsOverride: [dir], secretExceptionsPath: file })
})
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

async function hook(command: string, mode = "default") {
  const h = createFloorHook({
    sessionId: "s1",
    cwd: project,
    projectRoot: project,
    policy: () => policy,
    pwsh: undefined,
    audit: { record: async () => true } as never,
    kill: () => false,
    decided: new Set<string>(),
    onEvent: () => undefined,
    log: () => undefined,
    mode: () => mode,
    scanCommits: false,
  } as never)
  const out = (await h({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, tool_use_id: "t", cwd: project, session_id: "x" } as never, "t", { signal: new AbortController().signal })) as {
    hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string }
  }
  return out.hookSpecificOutput
}

function canUse(o: { extreme: boolean; answer: { outcome: string; channel: string } }) {
  const engine = new PolicyEngine({ getPolicy: () => policy })
  const approved = vi.fn(async () => undefined)
  const request = vi.fn(async (_r: unknown) => ({ ...o.answer, waitedMs: 1 }))
  const deps = {
    sessionId: "s1",
    cwd: project,
    projectRoot: project,
    project: "home-services",
    approver: { evaluate: async (call: { toolName: string; input: Record<string, unknown> }) => engine.evaluate(call, { cwd: project, projectRoot: project, sessionId: "s1" }) },
    broker: { request },
    audit: { record: async () => true },
    kill: () => false,
    policy: () => policy,
    engine: {},
    pwsh: undefined,
    decided: new Set<string>(),
    extreme: () => o.extreme,
    notifyAutoApproved: () => undefined,
    secretExceptions: { approved },
    log: () => undefined,
  } as unknown as CanUseDeps
  const run = (command: string) => createCanUseTool(deps)("Bash", { command }, { toolUseID: "t1", signal: new AbortController().signal } as never)
  return { run, request, approved }
}

describe("ADR 0086: a covered call, end to end in the Host", () => {
  it("is asked about by the PreToolUse hook in every mode, never allowed; an unlisted file is denied", async () => {
    for (const mode of ["default", "acceptEdits", "auto", "plan"]) {
      const out = await hook(COVERED, mode)
      expect(out, mode).toMatchObject({ permissionDecision: "ask", permissionDecisionReason: expect.stringMatching(/^Secret exception home-ops-keys: \/root\/homarr\/api\.key \(pipe, through ssh pve\)/) })
    }
    expect(await hook('ssh pve "sha256sum /root/miniflux/api.key"')).toMatchObject({ permissionDecision: "deny" })
  })

  it("goes to you in Manual and in Max approval alike", async () => {
    for (const extreme of [false, true]) {
      const t = canUse({ extreme, answer: { outcome: "deny", channel: "desktop" } })
      expect((await t.run(COVERED))?.behavior).toBe("deny")
      expect(t.request, String(extreme)).toHaveBeenCalledTimes(1)
      expect(t.request.mock.calls[0]?.[0]).toMatchObject({ verdict: { ruleId: "secret-exception", risk: 95 } })
    }
  })

  it("runs on your desktop allow: claimed, hashed, and its exit status reported as text", async () => {
    const t = canUse({ extreme: false, answer: { outcome: "allow", channel: "desktop" } })
    const r = (await t.run(COVERED)) as { behavior: string; updatedInput?: { command?: string } }
    expect(r.behavior).toBe("allow")
    expect(r.updatedInput?.command).toBe(`${COVERED}\necho "[exit status $?]"`)
    expect(t.approved).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "s1", toolUseId: "t1", exceptionIds: ["home-ops-keys"], channel: "desktop" }))
  })

  it("refuses an allow that did not come from the desktop", async () => {
    const t = canUse({ extreme: false, answer: { outcome: "allow", channel: "phone" } })
    expect((await t.run(COVERED))?.behavior).toBe("deny")
    expect(t.approved).not.toHaveBeenCalled()
  })

  it("is never answered by the judge, whatever the rules file lists", async () => {
    const judged = vi.fn(async () => ({ decision: "allow", confidence: 1, rationale: "fine" }))
    const p = { ...policy, rules: { ...policy.rules, judgeEligible: ["secret-exception"], defaults: { ...policy.rules.defaults, judge: { ...policy.rules.defaults?.judge, enabled: true } } } } as unknown as Policy
    const verdict = { outcome: "escalate" as const, ruleId: "secret-exception", reason: "x", risk: 95, decidedBy: "rules" as const, policyHash: "h" }
    const out = await applyJudge({ verdict, call: { toolName: "Bash", input: { command: COVERED } }, policy: p, judge: judged })
    expect(out.verdict.outcome).toBe("escalate")
    expect(judged).not.toHaveBeenCalled()
  })
})
