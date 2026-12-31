/**
 * N36 (Everworld R-443, owner FI-129, 30 Dec): "This session just asked this which is an issue for something that should
 * have full control". A session on Max approval was asked about a read-only git grep because the Approver could not be
 * reached in time. Unchecked must never mean allowed, and the founder must not be the fallback either.
 *
 * When the Approver cannot answer, the Host decides with the same signed rules (its own PolicyEngine on the same
 * PolicyStore, which the Approver also loads): the kill switch first, then the engine, then the audit record, which says
 * the Host decided. A record that cannot be written turns an allow into "could not decide" (invariants 1 and 13), as in
 * the Approver. With no policy loaded it cannot decide, and says so (undefined). The floor and the decoy tripwires have
 * already run in the floor hook before any of this.
 */
import type { PolicyEngine } from "@gatehouse/policy"
import type { Verdict } from "@gatehouse/shared"
import type { EvaluateCall, EvaluateCtx } from "./approver-client.js"

export const FALLBACK_EVENT = "evaluate_permission_host"

export interface FallbackDeps {
  engine: Pick<PolicyEngine, "evaluate">
  policyHash: () => string | undefined
  killed: () => boolean
  audit: (r: { session: string; event: string; tool: string; toolUseId?: string; cwd: string; input: Record<string, unknown>; verdict: Verdict; latencyMs: number }) => Promise<boolean>
  log?: (line: string) => void
}

export function hostFallback(d: FallbackDeps): (call: EvaluateCall, ctx: EvaluateCtx) => Promise<Verdict | undefined> {
  return async (call, ctx) => {
    const hash = d.policyHash()
    if (!hash) return undefined
    const t0 = performance.now()
    const verdict: Verdict = d.killed()
      ? { outcome: "deny", ruleId: "kill-switch", reason: "The Codehouse kill switch is engaged.", risk: 100, decidedBy: "rules", policyHash: hash }
      : await d.engine.evaluate(
          { toolName: call.toolName, input: call.input },
          {
            cwd: ctx.cwd,
            sessionId: ctx.sessionId,
            ...(ctx.projectRoot !== undefined ? { projectRoot: ctx.projectRoot } : {}),
            ...(ctx.extraRoots?.length ? { extraRoots: ctx.extraRoots } : {}),
            ...(ctx.memoryDirs?.length ? { memoryDirs: ctx.memoryDirs } : {}),
            ...(ctx.mcpSource !== undefined ? { mcpSource: ctx.mcpSource } : {}),
            ...(ctx.sessionKind !== undefined ? { sessionKind: ctx.sessionKind } : {}),
          },
        )
    const written = await d
      .audit({
        session: ctx.sessionId,
        event: FALLBACK_EVENT,
        tool: call.toolName,
        ...(ctx.toolUseId !== undefined ? { toolUseId: ctx.toolUseId } : {}),
        cwd: ctx.cwd,
        input: { ...call.input, evaluator: "host" },
        verdict,
        latencyMs: performance.now() - t0,
      })
      .catch(() => false)
    if (!written && verdict.outcome === "allow") {
      d.log?.(`approver fallback: ${call.toolName} allowed by the rules but not recorded, so not decided`)
      return undefined
    }
    return verdict
  }
}
