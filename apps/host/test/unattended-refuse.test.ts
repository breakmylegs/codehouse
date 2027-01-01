// Owner, 27 Dec (R-278): in folders you name, a session no one is watching (a routine started it) is refused what would
// ask, recorded, never left waiting for a person; even Max approval or a grant does not answer it. Allows and denies are
// as before, and a session someone is watching still asks.
import { describe, expect, it, vi } from "vitest"
import type { Verdict } from "@gatehouse/shared"
import { createCanUseTool, UNATTENDED_REFUSE_RULE, type CanUseDeps } from "../src/canuse.js"
import { routineSessionOptions } from "../src/routines.js"
import { UNATTENDED_GIT_ENV } from "../src/sessions.js"

const asks: Verdict = { outcome: "escalate", ruleId: "no-rule", reason: "Nothing allows it.", risk: 50, decidedBy: "rules", policyHash: "h" }

function setup(o: { refuse: boolean; verdict?: Verdict; extreme?: boolean; recordOk?: boolean }) {
  const request = vi.fn(async () => ({ outcome: "deny", channel: "desktop", waitedMs: 1 }))
  const records: Array<{ event: string; verdict: Verdict }> = []
  const deps = {
    sessionId: "s1",
    cwd: "C:/work/worker-1",
    project: "worker-1",
    approver: { evaluate: async () => o.verdict ?? asks },
    broker: { request },
    audit: {
      record: async (r: { event: string; verdict: Verdict }) => {
        records.push(r)
        return o.recordOk ?? true
      },
    },
    kill: () => false,
    policy: () => undefined,
    engine: {},
    pwsh: undefined,
    decided: new Set<string>(),
    extreme: () => o.extreme === true,
    toolGranted: () => true,
    notifyAutoApproved: () => undefined,
    log: () => undefined,
    refuseUnattended: () => o.refuse,
  } as unknown as CanUseDeps
  const call = (tool: string, input: Record<string, unknown>) =>
    createCanUseTool(deps)(tool, input, { toolUseID: `t${Math.random()}`, signal: new AbortController().signal } as never)
  return { call, request, records }
}

// Retired 1 Jan 2027 (R-506): there are no Codehouse rules to allow or hold a call. The new behaviour is tested in
// auto-mode.test.ts, "with no Codehouse rules (R-506)". Deleted in S2.
describe.skip("a session no one is watching, in a folder your rules refuse to ask in", () => {
  it("is refused what would ask, recorded, with nothing left waiting, even in Max approval with a grant", async () => {
    for (const extreme of [false, true]) {
      const s = setup({ refuse: true, extreme })
      const r = await s.call("Bash", { command: "frobnicate --now" })
      expect(r).toMatchObject({ behavior: "deny" })
      expect(String((r as { message?: string }).message)).toMatch(/No one is watching this session/)
      expect(s.request).not.toHaveBeenCalled()
      expect(s.records.find((x) => x.event === "unattended_refused")?.verdict).toMatchObject({ outcome: "deny", ruleId: UNATTENDED_REFUSE_RULE })
    }
    // Refused even when the record cannot be written: a refusal only tightens.
    expect(await setup({ refuse: true, recordOk: false }).call("Bash", { command: "frobnicate" })).toMatchObject({ behavior: "deny" })
  })

  it("still allows what the rules allow, and a session someone is watching still asks", async () => {
    const allowed: Verdict = { outcome: "allow", ruleId: "my-git", reason: "ok", risk: 10, decidedBy: "rules", policyHash: "h" }
    expect(await setup({ refuse: true, verdict: allowed }).call("Bash", { command: "git status" })).toMatchObject({ behavior: "allow" })
    const watched = setup({ refuse: false })
    await watched.call("Bash", { command: "frobnicate --now" })
    expect(watched.request).toHaveBeenCalledTimes(1)
  })

  it("is what a routine's session is", () => {
    expect(routineSessionOptions({ id: "r", name: "n", folder: "C:/work", prompt: "p" } as never)).toMatchObject({ unattended: true })
  })

  it("N1/N2: is refused a question or a plan at once, recorded, never shown to a person (Everworld, 29 Dec)", async () => {
    for (const tool of ["AskUserQuestion", "ExitPlanMode"]) {
      const s = setup({ refuse: true })
      const r = (await s.call(tool, { questions: [{ question: "Which?" }] })) as { behavior: string; message?: string }
      expect(r.behavior, tool).toBe("deny")
      expect(r.message, tool).toMatch(/No one is watching this session.*unattended-refuse/)
      expect(s.request, tool).not.toHaveBeenCalled()
      expect(s.records.map((x) => x.event), tool).toContain("unattended_refused")
    }
    // A session someone is watching still asks.
    const watched = setup({ refuse: false })
    await watched.call("AskUserQuestion", { questions: [{ question: "Which?" }] })
    expect(watched.request).toHaveBeenCalled()
  })

  it("N13: a line that sets where git connects is held whatever the rules allowed, so a worker refuses it (Everworld, 30 Dec)", async () => {
    const allowedPush: Verdict = { outcome: "allow", ruleId: "my-ew-git", reason: "Allowed.", risk: 0, decidedBy: "rules", policyHash: "h" }
    for (const command of ["$env:GIT_CONFIG_GLOBAL='C:/x'; git push github ew/x", "GIT_SSH_COMMAND='ssh -o ProxyCommand=x' git push github ew/x"]) {
      const s = setup({ refuse: true, verdict: allowedPush })
      const r = (await s.call("PowerShell", { command })) as { behavior: string; message?: string }
      expect(r.behavior, command).toBe("deny")
      expect(r.message, command).toMatch(/from git-redirect/)
    }
    // The same push alone stays allowed.
    const plain = setup({ refuse: true, verdict: allowedPush })
    expect(((await plain.call("PowerShell", { command: "git push github ew/x" })) as { behavior: string }).behavior).toBe("allow")
  })

  it("N18: git in a session no one is watching never waits for a person (Everworld, 30 Dec)", () => {
    expect(UNATTENDED_GIT_ENV).toMatchObject({ GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_HTTP_LOW_SPEED_TIME: "30" })
    // Nothing that changes where git connects (N13 holds those in commands).
    expect(Object.keys(UNATTENDED_GIT_ENV).some((k) => /SSH|CONFIG|DIR|ASKPASS|PROXY/.test(k))).toBe(false)
  })

  it("N1/N3: an interval routine never runs under Max approval, so a run is one task (Everworld, 29 Dec)", () => {
    const base = { id: "r", name: "n", folder: "C:/work", prompt: "p", days: [], time: "00:00", enabled: true, extreme: true }
    expect(routineSessionOptions({ ...base, every: 5 } as never)).not.toHaveProperty("extreme")
    expect(routineSessionOptions(base as never)).toMatchObject({ extreme: true })
  })
})
