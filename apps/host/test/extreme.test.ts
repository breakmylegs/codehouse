import { LOCKED_TEST_RULE } from "../src/test-locks.js"
import { HANDOFF_RULE, HANDOFF_TOOL } from "../src/about-session.js"
import { describe, expect, it, vi } from "vitest"
import {
  createCanUseTool,
  EXTREME_ASKS,
  EXTREME_CANNOT_APPROVE,
  HANDOFF_ASKS,
  MAX_ASKS,
  NEVER_AUTO_APPROVED,
  type CanUseDeps,
} from "../src/canuse.js"

const verdict = (outcome: "allow" | "deny" | "escalate", ruleId: string) => ({
  outcome,
  ruleId,
  reason: "because",
  risk: 60,
  decidedBy: "rules" as const,
  policyHash: "h",
})

const lost = {
  kind: "delete" as const,
  count: 2,
  paths: ["a.txt", "b.txt"],
  more: false,
  reversible: false,
  undo: "Cannot be undone.",
}

function setup(opts: {
  extreme: boolean
  v:
    | ReturnType<typeof verdict>
    | (Omit<ReturnType<typeof verdict>, "decidedBy"> & { decidedBy: "judge" })
  auditOk?: boolean
  effects?: CanUseDeps["effects"]
}) {
  const records: Array<{ verdict: { decidedBy: string; outcome: string }; input: unknown }> = []
  const request = vi.fn(async (_r: unknown) => ({
    outcome: "deny",
    channel: "desktop",
    waitedMs: 1,
  }))
  const notified: Array<[string, string]> = []
  const deps = {
    sessionId: "s1",
    cwd: "C:/p",
    project: "proj",
    approver: { evaluate: async () => opts.v },
    broker: { request },
    audit: {
      record: async (r: (typeof records)[number]) => {
        records.push(r)
        return opts.auditOk ?? true
      },
    },
    kill: () => false,
    policy: () => undefined,
    engine: {},
    pwsh: undefined,
    decided: new Set<string>(),
    extreme: () => opts.extreme,
    notifyAutoApproved: (tool: string, project: string) => notified.push([tool, project]),
    ...(opts.effects ? { effects: opts.effects } : {}),
    log: () => undefined,
  } as unknown as CanUseDeps
  const canUse = createCanUseTool(deps)
  const call = (tool = "Bash", input: Record<string, unknown> = { command: "npm install x" }) =>
    canUse(tool, input, {
      toolUseID: "t1",
      signal: new AbortController().signal,
    } as never)
  return { call, records, request, notified }
}

// Retired 1 Jan 2027 (R-506): Max and Extreme approval are removed. Deleted in S2.
describe.skip("Extreme approval mode", () => {
  it("approves what would have waited, audits it first, and tells the phone without the input", async () => {
    const t = setup({ extreme: true, v: verdict("escalate", "no-rule") })
    const r = await t.call()
    expect(r?.behavior).toBe("allow")
    expect(t.request).not.toHaveBeenCalled()
    expect(t.records).toHaveLength(1)
    expect(t.records[0]?.verdict).toMatchObject({ decidedBy: "extreme-mode", outcome: "allow" })
    expect(t.notified).toEqual([["Bash", "proj"]])
    expect(JSON.stringify(t.notified)).not.toContain("npm install")
  })

  it("asks as usual when the mode is off", async () => {
    const t = setup({ extreme: false, v: verdict("escalate", "no-rule") })
    const r = await t.call()
    expect(t.request).toHaveBeenCalledTimes(1)
    expect(r?.behavior).toBe("deny")
    expect(t.notified).toEqual([])
  })

  it("never turns a deny into an allow", async () => {
    const t = setup({ extreme: true, v: verdict("deny", "destructive-shell") })
    expect((await t.call())?.behavior).toBe("deny")
    expect(t.notified).toEqual([])
  })

  // N36 (Everworld R-443, owner FI-129): on Max approval, a call that could not be checked is refused back to the
  // session (it may try again), not allowed and not put to the founder.
  it("refuses, never allows and never asks, a call the rules could not be evaluated for", async () => {
    const t = setup({ extreme: true, v: verdict("escalate", "evaluator-unavailable") })
    const r = await t.call()
    expect(r?.behavior).toBe("deny")
    expect((r as { message?: string }).message).toMatch(/Try it again in a moment/)
    expect(t.request).not.toHaveBeenCalled()
    expect(t.notified).toEqual([])
    expect(t.records.at(-1)?.verdict).toMatchObject({ outcome: "deny" })
    // Without Max approval a person is still asked, as before.
    const watched = setup({ extreme: false, v: verdict("escalate", "evaluator-unavailable") })
    await watched.call()
    expect(watched.request).toHaveBeenCalledTimes(1)
  })

  // REV-035 M1 (QA-006): an overlay that relabels a verdict (here git-redirect, for GIT_DIR named in a comment) must
  // not hide that the call could not be evaluated; Max approval would otherwise answer it under the new rule.
  it("decides a failure escalation on its original verdict, whatever an overlay relabels it as", async () => {
    const t = setup({ extreme: true, v: verdict("escalate", "evaluator-unavailable") })
    const r = await t.call("Bash", { command: `git push --force github main ${" ".repeat(4000)}# GIT_DIR=/tmp/x` })
    expect(r?.behavior).toBe("deny")
    expect((r as { message?: string }).message).toMatch(/Try it again in a moment/)
    expect(t.notified).toEqual([])
    const audit = setup({ extreme: true, v: verdict("escalate", "audit-failure") })
    await audit.call("Bash", { command: "GIT_DIR=/tmp/x git push --force github main" })
    expect(audit.notified).toEqual([])
    expect(audit.request.mock.calls[0]?.[0]).toMatchObject({ verdict: { ruleId: "audit-failure" } })
  })

  it("never approves an escalation that came from a failure, nor a chat's hand-off", async () => {
    for (const id of EXTREME_ASKS) {
      // N36: this one is refused on Max approval (the test above), so it is not asked.
      if (id === "evaluator-unavailable") continue
      const t = setup({ extreme: true, v: verdict("escalate", id) })
      await t.call()
      expect(t.request, id).toHaveBeenCalledTimes(1)
      expect(t.notified, id).toEqual([])
      // The card says why Max approval did not approve it.
      expect(t.request.mock.calls[0]?.[0], id).toMatchObject({
        verdict: {
          ruleId: id,
          reason:
            id === HANDOFF_RULE
              ? `because ${HANDOFF_ASKS}`
              : id === "secret-exception"
                ? "because Max approval never answers a secret exception (owner, 6 Dec)."
                : id === "linked-request" || id === "link-suggestion"
                  ? "because Max approval never answers a linked session's request or a link suggestion (owner, 9 Dec)."
                  : `because ${EXTREME_CANNOT_APPROVE}`,
        },
      })
    }
    expect(EXTREME_ASKS.has("evaluator-unavailable")).toBe(true)
    expect(EXTREME_ASKS.has("audit-failure")).toBe(true)
    // O34 (owner, 14 Nov): a chat's prompt for a code session is always your own approval.
    expect(EXTREME_ASKS.has(HANDOFF_RULE)).toBe(true)
    // ADR 0086 (owner, 6 Dec): and a use of a secrets file under a secret exception, in every mode.
    expect(EXTREME_ASKS.has("secret-exception")).toBe(true)
    expect(NEVER_AUTO_APPROVED.has("secret-exception")).toBe(true)
    // ADR 0088 (owner, 9 Dec): and a request to a linked session or a link suggestion.
    expect(EXTREME_ASKS.has("linked-request")).toBe(true)
    expect(EXTREME_ASKS.has("link-suggestion")).toBe(true)
  })

  it("lets a chat's prompt for its own code session through on its rule, without asking (owner, 29 Dec, in place of O34)", async () => {
    // Owner: "A chat in ask should not have to have this level of severity. Ask should be able to read and write to the
    // session it is answering questions about." The rule's allow is no longer turned into an ask.
    const t = setup({ extreme: false, v: verdict("allow", HANDOFF_RULE) })
    expect((await t.call(HANDOFF_TOOL, { prompt: "Fix it" }))?.behavior).toBe("allow")
    expect(t.request).not.toHaveBeenCalled()
    const denied = setup({ extreme: true, v: verdict("deny", "chat-no-shell") })
    expect((await denied.call(HANDOFF_TOOL, { prompt: "Fix it" }))?.behavior).toBe("deny")
  })

  it("Max approval answers every request a rule makes, whatever its risk, locked and strict tests too (O45)", async () => {
    // O45 (owner, 20 Nov): one option, behaving as Extreme max approval did: "approves everything".
    for (const id of [...NEVER_AUTO_APPROVED, LOCKED_TEST_RULE, "no-rule"].filter((x) => !MAX_ASKS.has(x))) {
      const t = setup({ extreme: true, v: { ...verdict("escalate", id), risk: 100 } })
      expect((await t.call())?.behavior, id).toBe("allow")
      expect(t.request, id).not.toHaveBeenCalled()
    }
    const strict = setup({ extreme: true, v: verdict("escalate", "test-integrity-assertion-removed") })
    expect((await strict.call())?.behavior).toBe("allow")
    // There is no risk limit any more: 100 is approved like 1.
    const top = setup({ extreme: true, v: { ...verdict("escalate", "git-remote"), risk: 100 } })
    expect((await top.call())?.behavior).toBe("allow")
  })

  it("Max approval still waits for a failure and a chat's hand-off, and a floor deny stays a deny", async () => {
    expect(MAX_ASKS).toBe(EXTREME_ASKS)
    for (const id of MAX_ASKS) {
      const t = setup({ extreme: true, v: verdict("escalate", id) })
      await t.call()
      // N36: a call that could not be checked is refused on Max approval, not put to you (tested above).
      expect(t.request, id).toHaveBeenCalledTimes(id === "evaluator-unavailable" ? 0 : 1)
    }
    expect(MAX_ASKS.has("evaluator-unavailable")).toBe(true)
    expect(MAX_ASKS.has(HANDOFF_RULE)).toBe(true)
    expect(MAX_ASKS.has(LOCKED_TEST_RULE)).toBe(false)
    const deny = setup({ extreme: true, v: verdict("deny", "secrets-files") })
    expect((await deny.call())?.behavior).toBe("deny")
  })

  it("does not approve when the decision cannot be recorded", async () => {
    const t = setup({ extreme: true, v: verdict("escalate", "no-rule"), auditOk: false })
    const r = await t.call()
    expect(r?.behavior).toBe("deny")
    expect(t.notified).toEqual([])
  })

  it("approves what cannot be undone too, in Extreme approval (owner, 14 Nov), and shows what would go in Manual (G20)", async () => {
    const t = setup({ extreme: true, v: verdict("escalate", "no-rule"), effects: async () => lost })
    expect((await t.call("Bash", { command: "rm a.txt b.txt" }))?.behavior).toBe("allow")
    expect(t.request).not.toHaveBeenCalled()
    const manual = setup({ extreme: false, v: verdict("escalate", "no-rule"), effects: async () => lost })
    await manual.call("Bash", { command: "rm a.txt b.txt" })
    expect(manual.request.mock.calls[0]?.[0]).toMatchObject({ effects: lost })
  })

  it("does not let the judge allow what cannot be undone (G20)", async () => {
    const judged = { ...verdict("allow", "network"), decidedBy: "judge" as const }
    const t = setup({ extreme: false, v: judged, effects: async () => lost })
    await t.call("Bash", { command: "curl x && rm a.txt" })
    expect(t.request).toHaveBeenCalledTimes(1)
    expect(t.request.mock.calls[0]?.[0]).toMatchObject({
      effects: lost,
      verdict: { outcome: "escalate", decidedBy: "judge" },
    })
    const fine = setup({ extreme: false, v: judged, effects: async () => undefined })
    expect((await fine.call())?.behavior).toBe("allow")
  })

  it("still waits for you on questions from Claude", async () => {
    const t = setup({ extreme: true, v: verdict("escalate", "no-rule") })
    await t.call("AskUserQuestion", { questions: [] })
    expect(t.request).toHaveBeenCalledTimes(1)
  })
})
