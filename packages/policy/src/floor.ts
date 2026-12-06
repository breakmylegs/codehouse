import type { Features } from "./analyse.js"
import { compileGlobs, matchAnyWildcard } from "./match.js"
import { lexicalResolve } from "./paths.js"
import fs from "node:fs"
import { configTamperFile, configTamperShell } from "./config-tamper.js"
import { macCriticalWrite } from "./critical-paths-mac.js" // Mac fork: O-MAC-1
import type { EvalContext, Rule, ToolCall } from "./types.js"
import { findProjectRoot } from "./paths.js"
import { classifyUses, type UseFound } from "./secret-use.js"
import { inactive, pathMatches, sameProject, SECRET_EXCEPTION_RULE, SECRETS_FILES_RULE, viaHost, type SecretException } from "./secret-exceptions.js"

/**
 * A floor hit can only be a denial. There is deliberately no "allow" member, so the floor
 * cannot grant anything (invariant 2).
 */
export interface FloorHit {
  readonly outcome: "deny"
  readonly ruleId: string
  readonly reason: string
}

/**
 * Owner, 6 Dec (ADR 0086): a secrets-files hit that an active exception covers in full. Not an allow: the call goes to a
 * person on the desktop, every time, in every mode. Invariant 2 still holds: the floor never grants anything.
 */
export interface FloorAsk {
  readonly outcome: "ask"
  readonly ruleId: typeof SECRET_EXCEPTION_RULE
  readonly reason: string
  readonly exceptionIds: string[]
  readonly uses: UseFound[]
}

/**
 * D-002: floor rules built into Codehouse, checked before any in the rules file, so neither an edited rules file nor
 * an older one can leave them out. The sealed held-out checks and the folder they are run in are never reached by a
 * session: every tool, every mode. Paths are matched in lower case, wherever Codehouse's data folder is.
 */
export const BUILTIN_FLOOR: readonly Rule[] = [
  {
    id: "sealed-checks",
    pathGlobs: [
      "**/gatehouse/sealed",
      "**/gatehouse/sealed/**",
      "**/gatehouse/heldout-runs",
      "**/gatehouse/heldout-runs/**",
    ],
    message:
      "Codehouse's sealed held-out checks are never read by a session. Work from the project's own tests; the person runs the held-out checks and you are told only how many pass.",
  },
  {
    // D-007: the pins of the locked tests, and the key that seals them.
    id: "test-locks",
    pathGlobs: ["**/gatehouse/locks", "**/gatehouse/locks/**"],
    message:
      "Codehouse's locks on tests are kept by the person, not by a session. Ask the person if a locked test needs to change.",
  },
]

function toolApplies(rule: Rule, tool: string): boolean {
  if (!rule.tools) return true
  return matchAnyWildcard(rule.tools, tool, false)
}

/** Keys of every word and target of the call, resolved without touching the file system. */
function candidateKeys(f: Features, ctx: EvalContext): string[] {
  const keys = new Set<string>()
  for (const t of f.targets) keys.add(t.key)
  for (const token of f.scanTokens) {
    const value = token.value
    if (value === "") continue
    const variants = [value]
    const opt = /^-{1,2}[A-Za-z][\w-]*[=:](.+)$/s.exec(value)
    if (opt?.[1]) variants.push(opt[1])
    for (const v of variants) keys.add(lexicalResolve(v, ctx.cwd).key)
  }
  return [...keys]
}

/** The file as it is, for a Write compared with it; nothing when it is not there. */
/** A file as it is now, for a check that compares a Write with it (D-060, E-001). */
export const current = (file: string): string | undefined => {
  try {
    return fs.readFileSync(file, "utf8")
  } catch {
    return undefined
  }
}

/**
 * The floor for a whole call: its rules on the call's paths and words, then D-060's built-in check of what it would
 * change in an AI tool's settings, which needs the call itself.
 */
export function checkCallFloor(call: ToolCall, f: Features, ctx: EvalContext, rules: readonly Rule[]): FloorHit | null {
  return (
    checkFloor(f, ctx, rules) ??
    configTamperFile(call, ctx.cwd, current) ??
    (f.isShell
      ? configTamperShell(f.segments, ctx.cwd, typeof (call.input as { command?: unknown })?.command === "string" ? String((call.input as { command: string }).command) : "")
      : null) ??
    macCriticalWrite(call, f.isShell ? f.segments : [], ctx.cwd) // Mac fork: O-MAC-1, the Mac's system folders
  )
}

/**
 * Owner, 6 Dec (ADR 0086): the floor with secret exceptions, the one function the Approver's engine and the Host's
 * PreToolUse hook both use, so the two always agree. A secrets-files deny becomes an ask only when no other floor rule
 * stops the call, an active exception for this project lists every secrets file it names, and each use (reference, pipe
 * or read-out), judged on the real command, is one that exception allows, in a command form it lists. Anything else is
 * the deny, exactly as before.
 */
export async function floorForCall(call: ToolCall, f: Features, ctx: EvalContext, policy: { rules: { floor: readonly Rule[] }; secretExceptions?: readonly SecretException[] }): Promise<FloorHit | FloorAsk | null> {
  const hit = checkCallFloor(call, f, ctx, policy.rules.floor)
  if (!hit || hit.ruleId !== SECRETS_FILES_RULE || !policy.secretExceptions?.length) return hit
  const secrets = policy.rules.floor.find((r) => r.id === SECRETS_FILES_RULE)
  if (!secrets?.pathGlobs || !toolApplies(secrets, f.tool)) return hit
  // Any other floor rule still denies.
  const other = checkCallFloor(call, f, ctx, policy.rules.floor.filter((r) => r.id !== SECRETS_FILES_RULE))
  if (other) return other
  const now = ctx.now ?? Date.now()
  const roots = [ctx.projectRoot, findProjectRoot(ctx.cwd)].filter((r): r is string => !!r)
  const active = policy.secretExceptions.filter((e) => roots.some((r) => sameProject(e.project, r)) && !inactive(e, now, ctx.sessionId))
  if (!active.length) return hit
  const found = await classifyUses(call, ctx.cwd, secrets.pathGlobs, active.flatMap((e) => e.paths)).catch(() => ({ ok: false as const, why: "it could not be judged" }))
  if (!found.ok) return { ...hit, reason: `${hit.reason} No secret exception covers this: ${found.why}.` }
  const ids = new Set<string>()
  for (const u of found.uses) {
    const via = u.where === "local" ? "local" : `ssh ${u.where}`
    const e = active.find((x) => x.paths.some((p) => pathMatches(p, u.path)) && x.allow.includes(u.use) && x.via.some((v) => viaHost(v) === viaHost(via)))
    if (!e) {
      const listing = active.find((x) => x.paths.some((p) => pathMatches(p, u.path)))
      const why = !listing
        ? "no exception lists the file"
        : !listing.allow.includes(u.use)
          ? `exception ${listing.id} does not allow ${u.use}`
          : `exception ${listing.id} does not allow it ${u.where === "local" ? "on this computer" : `through ssh ${u.where}`}`
      return { ...hit, reason: `${hit.reason} No secret exception covers this: ${u.path} (${u.use}): ${why}.` }
    }
    ids.add(e.id)
  }
  const exceptionIds = [...ids]
  const what = found.uses.map((u) => `${u.path} (${u.use}${u.where === "local" ? "" : `, through ssh ${u.where}`})`)
  return {
    outcome: "ask",
    ruleId: SECRET_EXCEPTION_RULE,
    exceptionIds,
    uses: found.uses,
    reason: `Secret exception ${exceptionIds.join(", ")}: ${[...new Set(what)].join("; ")}. Only you, on the desktop, can approve it, each time.`,
  }
}

export function checkFloor(f: Features, ctx: EvalContext, rules: readonly Rule[]): FloorHit | null {
  let keys: string[] | undefined
  for (const rule of [...BUILTIN_FLOOR, ...rules]) {
    if (!toolApplies(rule, f.tool)) continue
    if (rule.pathGlobs) {
      keys ??= candidateKeys(f, ctx)
      const matches = compileGlobs(rule.pathGlobs)
      if (keys.some((k) => matches(k))) {
        return {
          outcome: "deny",
          ruleId: rule.id,
          reason: rule.message ?? `Blocked by floor rule ${rule.id}.`,
        }
      }
    }
    if (rule.powershell) {
      const p = rule.powershell
      if (
        (p.encodedCommand && f.flags.encodedCommand) ||
        (p.invokeExpression && f.flags.invokeExpression) ||
        (p.dynamicInvocation && f.flags.dynamicInvocation)
      ) {
        return {
          outcome: "deny",
          ruleId: rule.id,
          reason: rule.message ?? "Obfuscated or dynamic PowerShell is blocked by policy.",
        }
      }
    }
    if (rule.bash) {
      const b = rule.bash
      if ((b.evalDynamic && f.flags.evalDynamic) || (b.pipeToShell && f.flags.pipeToShell)) {
        return {
          outcome: "deny",
          ruleId: rule.id,
          reason: rule.message ?? "Dynamic eval or piping into a shell is blocked by policy.",
        }
      }
    }
  }
  return null
}
