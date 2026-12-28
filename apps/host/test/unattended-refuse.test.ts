// Owner, 27 Dec (R-278): in folders you name, a session no one is watching (a routine started it) is refused what would
// ask, recorded, never left waiting for a person; even Max approval or a grant does not answer it. Allows and denies are
// as before, and a session someone is watching still asks.
import { describe, expect, it, vi } from "vitest"
import type { Verdict } from "@gatehouse/shared"
import { createCanUseTool, UNATTENDED_REFUSE_RULE, type CanUseDeps } from "../src/canuse.js"
import { routineSessionOptions } from "../src/routines.js"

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

describe("a session no one is watching, in a folder your rules refuse to ask in", () => {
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
})
