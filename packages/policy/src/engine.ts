import { deferredExecFile, deferredExecShell } from "./deferred-exec.js"
import fs from "node:fs"
import { nugetSignatureFindings } from "./nuget-signature.js"
import path from "node:path"
import type { Outcome, Verdict } from "@gatehouse/shared"
import { counterfactual, type Explanation, type TraceStep } from "./explain.js"
import { analyse, BUILTIN_KNOWN_TOOLS, FILE_TOOLS, type Features } from "./analyse.js"
import { current, floorForCall } from "./floor.js"
import { DEFAULT_LICENCES, licenceFindings } from "./licences.js"
import { admit, dependencyKey, fromCommand, fromManifestEdit, knownDependencies, type AddedDependency, type DependencyFinding } from "./dependencies.js"
import { expandEffects } from "./expand.js"
import { installerCall, SYSTEM_INSTALLS_RULE } from "./installers.js"
import { remoteDatabase } from "./database.js"
import { productionContext } from "./cloud-context.js"
import { bulkExport } from "./data-export.js"
import { toolchainChange } from "./toolchain.js"
import { k8sFindings } from "./k8s-manifest.js"
import { destructiveMigration } from "./migration.js"
import { iamFindings } from "./iam.js"
import { specBreakFindings } from "./spec-diff.js"
import { cardDataFindings } from "./card-data.js"
import { lockfileEdit, lockfileShellEdit } from "./lockfiles.js"
import { INSTALL_SCRIPTS_RULE, installScriptsFinding, withoutScripts } from "./install-scripts.js"
import { hiddenCharacters } from "./hidden.js"
import {
  fileFindings,
  INTEGRITY_PATTERNS,
  INTEGRITY_RISK,
  integrityRuleId,
  shellFindings,
} from "./test-integrity.js"
import { compileGlobs, matchAnyWildcard } from "./match.js"
import { findProjectRoot, isInside, realKey, relativeTo, resolvePath, toKey, type ResolvedPath } from "./paths.js"
import type { PwshWorker } from "./pwsh.js"
import { unwrapVariants, type Segment } from "./segments.js"
import type { EvalContext, Policy, Rule, ToolCall } from "./types.js"

interface Candidate {
  ruleId: string
  reason: string
  risk: number
}

const BUILTIN = {
  parseError: { ruleId: "parse-error", reason: "The command could not be parsed safely.", risk: 50 },
  unavailable: {
    ruleId: "pwsh-unavailable",
    reason: "The PowerShell parser is not available, so the command cannot be checked.",
    risk: 50,
  },
  malformed: { ruleId: "malformed-input", reason: "The tool input is missing a field the policy needs.", risk: 50 },
  heredoc: { ruleId: "bash-heredoc", reason: "A heredoc hides text from the rules.", risk: 60 },
  evalStatic: { ruleId: "bash-eval", reason: "eval runs text the rules cannot see.", risk: 80 },
  dynamic: {
    ruleId: "dynamic-segment",
    reason: "The command uses a variable or substitution, so what runs is not known in advance.",
    risk: 55,
  },
  redirect: { ruleId: "shell-redirect-write", reason: "The command writes to a file by redirection.", risk: 60 },
  startProcess: { ruleId: "pwsh-start-process", reason: "Start-Process launches another program.", risk: 85 },
  scriptBlock: { ruleId: "pwsh-scriptblock-create", reason: "A script block is built from text at run time.", risk: 85 },
  addType: { ruleId: "pwsh-add-type", reason: "Add-Type compiles and loads code.", risk: 85 },
  download: { ruleId: "pwsh-download-string", reason: "The script downloads content directly.", risk: 85 },
  registry: { ruleId: "pwsh-registry-write", reason: "The command changes the registry.", risk: 85 },
  execPolicy: { ruleId: "pwsh-execution-policy", reason: "Set-ExecutionPolicy weakens script controls.", risk: 85 },
  noRule: { ruleId: "no-rule", reason: "No rule allows this call, so it needs your approval.", risk: 50 },
  unknownTool: { ruleId: "unknown-tool", reason: "This tool is not covered by the policy.", risk: 50 },
  engineError: { ruleId: "engine-error", reason: "The policy engine failed, so the call needs your approval.", risk: 50 },
  noPolicy: { ruleId: "policy-unavailable", reason: "No valid policy is loaded.", risk: 50 },
  // W1-10, ADR 0007: a search or address leaves this computer, so one holding a term on your redaction list is
  // refused, never rewritten. The reason never says which term.
  webQuery: {
    ruleId: "web-query-redaction",
    reason:
      "The search or web address contains a term on your redaction list, so it was not sent. Ask again without it.",
    risk: 100,
  },
} as const

/** D-013: what a shell call would run that Codehouse cannot read: an npx fetch, a hook that is a program. */
export const UNKNOWN_EFFECTS = {
  ruleId: "unknown-effects",
  reason: "It would also run something Codehouse cannot read, so what it does is not known in advance:",
  risk: 60,
} as const

/** Backlog G21: a call carrying characters you cannot see goes to a person, whatever rule would allow it. */
export const HIDDEN_UNICODE = {
  ruleId: "hidden-unicode",
  reason:
    "It contains characters you cannot see (shown as their codes on the card), which can make a command or code mean something other than it looks.",
  risk: 80,
} as const

export interface BuiltInRule {
  ruleId: string
  reason: string
  risk: number
}

/** Rule ids the engine produces without any rule in the file. Used to explain a verdict. */
export const BUILTIN_RULES: readonly BuiltInRule[] = [
  ...Object.values(BUILTIN),
  HIDDEN_UNICODE,
  UNKNOWN_EFFECTS,
  {
    ruleId: "shell-obfuscation",
    reason: "The command uses an encoded, dynamic or piped-to-shell form.",
    risk: 90,
  },
  ...INTEGRITY_PATTERNS.map((p) => ({
    ruleId: integrityRuleId(p),
    reason: "The change weakens the project's tests, so it needs your approval (test-integrity).",
    risk: INTEGRITY_RISK,
  })),
]

interface Effective {
  deny: Rule[]
  escalate: Rule[]
  allow: Rule[]
  all: Rule[]
}

type Mode = "any" | "every"

interface RuleMatch {
  call: boolean
  segs: Set<number>
}

export interface EngineOptions {
  getPolicy: () => Policy | undefined
  pwsh?: PwshWorker
  /** Your redaction list: a web search or address holding one of these is refused (W1-10). */
  sensitiveTerms?: () => readonly string[]
  /** D-055: the licences allowed without asking, from Settings. Undefined: the permissive default. */
  allowedLicences?: () => readonly string[] | undefined
}

/** What a call would send out to the web: a search's query, a fetched page's address. Nothing else is checked. */
function sentToWeb(call: ToolCall): string | undefined {
  const i = (call.input ?? {}) as Record<string, unknown>
  if (call.toolName === "WebSearch" && typeof i.query === "string") return i.query
  if (call.toolName === "WebFetch" && typeof i.url === "string") return i.url
  return undefined
}

/** True when the text holds one of the terms, ignoring case. A term under two characters is ignored. */
export function holdsTerm(text: string, terms: readonly string[]): boolean {
  const t = text.toLowerCase()
  return terms.some((x) => x.trim().length >= 2 && t.includes(x.trim().toLowerCase()))
}

function sameText(a: string, b: string, ci: boolean): boolean {
  return ci ? a.toLowerCase() === b.toLowerCase() : a === b
}

export class PolicyEngine {
  readonly #getPolicy: () => Policy | undefined
  readonly #pwsh: PwshWorker | undefined
  readonly #sensitive: () => readonly string[]
  readonly #licences: () => readonly string[] | undefined
  readonly #effectiveCache = new Map<string, Effective>()

  constructor(opts: EngineOptions) {
    this.#getPolicy = opts.getPolicy
    this.#pwsh = opts.pwsh
    this.#sensitive = opts.sensitiveTerms ?? (() => [])
    this.#licences = opts.allowedLicences ?? (() => undefined)
  }

  async evaluate(call: ToolCall, ctx: EvalContext): Promise<Verdict> {
    let policyHash = "none"
    try {
      const policy = this.#getPolicy()
      if (!policy) return this.#verdict("escalate", BUILTIN.noPolicy, policyHash, "rules")
      policyHash = policy.hash
      const v = await this.#evaluate(call, ctx, policy)
      // D-013: a shell call is judged with everything it would run besides what it says.
      const judged = call.toolName === "Bash" || call.toolName === "PowerShell" ? await this.#withEffects(call, ctx, policy, v) : v
      // D-064: the command "Run without scripts" would send instead, for the card to offer as an edited input.
      const command = (call.input as { command?: unknown } | undefined)?.command
      return judged.ruleId === INSTALL_SCRIPTS_RULE && typeof command === "string"
        ? { ...judged, withoutScripts: withoutScripts(command) }
        : judged
    } catch {
      // Invariant 1: any failure escalates. It never allows and never throws.
      return this.#verdict("escalate", BUILTIN.engineError, policyHash, "rules")
    }
  }

  /**
   * D-013: the lines a shell call would run besides itself (npm scripts, Makefile recipes, git hooks, wrappers, local
   * tools, the PowerShell profile), each judged like the call. A deny on any line denies the call; a line a rule
   * escalates, or an effect that cannot be read, makes it ask; the strictest wins. A line no rule speaks of does not by
   * itself make the call ask, so an ordinary test script does not turn every npm test into a question.
   */
  async #withEffects(call: ToolCall, ctx: EvalContext, policy: Policy, v: Verdict): Promise<Verdict> {
    const command = typeof (call.input as { command?: unknown })?.command === "string" ? String((call.input as { command: string }).command) : ""
    if (!command) return v
    const exp = expandEffects(command, call.toolName === "PowerShell" ? "pwsh" : "bash", ctx.cwd)
    if (!exp.lines.length && !exp.unknown.length) return v
    const shown = exp.lines.slice(0, 20).map((l) => ({ from: l.from, line: l.line.slice(0, 300) }))
    const withShown = (x: Verdict): Verdict => ({
      ...x,
      ...(shown.length ? { expanded: shown } : {}),
      ...(exp.unknown.length ? { unknownEffects: exp.unknown.slice(0, 10) } : {}),
    })
    if (v.outcome === "deny") return withShown(v)
    let worst: Verdict | undefined
    for (const l of exp.lines) {
      const lv = await this.#evaluate(
        { toolName: l.shell === "pwsh" ? "PowerShell" : "Bash", input: { command: l.line } },
        ctx,
        policy,
      )
      const said = (x: string) => `${l.from} runs "${l.line.slice(0, 120)}": ${x}`
      if (lv.outcome === "deny") return withShown({ ...lv, reason: said(lv.reason) })
      if (lv.outcome === "escalate" && lv.ruleId !== BUILTIN.noRule.ruleId && lv.ruleId !== BUILTIN.unknownTool.ruleId)
        if (!worst || lv.risk > worst.risk) worst = { ...lv, reason: said(lv.reason) }
    }
    if (exp.unknown.length) {
      const u = this.#verdict("escalate", { ...UNKNOWN_EFFECTS, reason: `${UNKNOWN_EFFECTS.reason} ${exp.unknown[0]}.` }, policy.hash, "rules")
      if (!worst || u.risk > worst.risk) worst = u
    }
    if (worst && (v.outcome === "allow" || worst.risk > v.risk)) return withShown({ ...worst, segments: v.segments } as Verdict)
    return withShown(v)
  }

  /**
   * D-053: what the call adds to the project's dependencies that it does not already use, judged. D-055: and each one's
   * licence, against the managed policy's list, or yours, or the permissive default; a licence finding carries what
   * D-053 said too, so the card says both.
   */
  #dependencies(
    call: ToolCall,
    input: Record<string, unknown>,
    ctx: EvalContext,
    root: string,
    policy: Policy,
  ): Array<DependencyFinding | Candidate> {
    let added: AddedDependency[] = []
    let dirs = [root, ctx.cwd]
    const change = fileChange(call, input, ctx.cwd)
    if ((call.toolName === "Bash" || call.toolName === "PowerShell") && typeof input.command === "string")
      added = fromCommand(input.command)
    else if (change) {
      dirs = [...dirs, path.dirname(change.file)]
      added = fromManifestEdit(change.file, change.before, change.after)
    }
    if (!added.length) return []
    const known = knownDependencies(dirs)
    const found = admit(added, known, new Set(policy.approvedDependencies ?? []))
    if (found.some((d) => d.outcome === "deny")) return found
    const fresh = added.filter((d) => !known.has(dependencyKey(d)))
    const allowed = policy.managedLicences ?? this.#licences() ?? DEFAULT_LICENCES
    // D-063: a new NuGet package whose .nupkg here has no signature asks too, beside its licence.
    const lic = [...licenceFindings(fresh, [...new Set(dirs)], allowed), ...nugetSignatureFindings(fresh)]
    if (!lic.length) return found
    const also = (xs: Array<{ reason: string }>) => xs.map((d) => d.reason).join(" ")
    return [
      ...found.map((d) => ({ ...d, reason: `${d.reason} ${also(lic)}` })),
      ...lic.map((l) => ({ ruleId: l.ruleId, risk: l.risk, reason: found.length ? `${l.reason} ${also(found)}` : l.reason })),
    ]
  }

  #verdict(
    outcome: Outcome,
    c: Candidate,
    policyHash: string,
    decidedBy: "floor" | "rules",
    segments?: Verdict["segments"],
  ): Verdict {
    const risk = outcome === "deny" ? 100 : outcome === "allow" ? Math.min(c.risk, 20) : c.risk
    const verdict: Verdict = { outcome, ruleId: c.ruleId, reason: c.reason, risk, decidedBy, policyHash }
    if (segments && segments.length > 0) verdict.segments = segments
    return verdict
  }

  #effective(policy: Policy, project: string): Effective {
    const key = `${policy.hash}:${project}`
    const hit = this.#effectiveCache.get(key)
    if (hit) return hit
    const overlay = policy.overlays[project]
    const removed = new Set(overlay?.removeAllow ?? [])
    const eff: Effective = {
      deny: [...policy.rules.deny, ...(overlay?.deny ?? [])],
      escalate: [...policy.rules.escalate, ...(overlay?.escalate ?? [])],
      allow: policy.rules.allow.filter((r) => !removed.has(r.id)),
      all: [],
    }
    eff.all = [...policy.rules.floor, ...eff.deny, ...eff.escalate, ...eff.allow]
    if (this.#effectiveCache.size > 64) this.#effectiveCache.clear()
    this.#effectiveCache.set(key, eff)
    return eff
  }

  /**
   * D-020: the decision with how it was reached, stage by stage, and the smallest change that would alter it. The same
   * evaluation as evaluate(), so it is as deterministic; a floor decision is fixed and offers no change.
   */
  async explain(call: ToolCall, ctx: EvalContext): Promise<Explanation> {
    const trace: TraceStep[] = []
    const policy = this.#getPolicy()
    if (!policy) {
      const v = this.#verdict("escalate", BUILTIN.noPolicy, "none", "rules")
      return { verdict: v, trace: [{ stage: "Rules", result: "none are loaded" }], fixed: false, change: "Load Codehouse's rules (Policy page); with none, every call asks." }
    }
    let judged: Verdict
    try {
      const v = await this.#evaluate(call, ctx, policy, trace)
      judged = call.toolName === "Bash" || call.toolName === "PowerShell" ? await this.#withEffects(call, ctx, policy, v) : v
      if (judged.ruleId !== v.ruleId || judged.outcome !== v.outcome)
        trace.push({ stage: "What it also runs", result: `${judged.outcome} by ${judged.ruleId}`, rules: [judged.ruleId] })
    } catch {
      judged = this.#verdict("escalate", BUILTIN.engineError, policy.hash, "rules")
      trace.push({ stage: "Evaluation", result: "failed, so it asks (fail closed)" })
    }
    trace.push({ stage: "Outcome", result: `${judged.outcome} by ${judged.ruleId}`, rules: [judged.ruleId] })
    return { verdict: judged, trace, ...counterfactual(judged, trace, policy) }
  }

  async #evaluate(call: ToolCall, ctx: EvalContext, policy: Policy, trace?: TraceStep[]): Promise<Verdict> {
    const step = (stage: string, result: string, rules?: string[]) => {
      trace?.push(rules?.length ? { stage, result, rules } : { stage, result })
    }
    const rootKeyPath = ctx.projectRoot ?? findProjectRoot(ctx.cwd)
    const projectName = path.basename(rootKeyPath).toLowerCase()
    const rootKey = realKey(rootKeyPath)
    const eff = this.#effective(policy, projectName)
    const f = await analyse(call, ctx, { pwsh: this.#pwsh })
    const hash = policy.hash

    const floor = await floorForCall(call, f, ctx, policy)
    if (floor?.outcome === "ask") {
      // ADR 0086: a secret exception covers it, so a person decides, every time; risk Severe, so nothing else answers.
      step("Floor", `secrets-files, covered by secret exception ${floor.exceptionIds.join(", ")}: asks you`, [floor.ruleId])
      return this.#verdict("escalate", { ruleId: floor.ruleId, reason: floor.reason, risk: 95 }, hash, "rules")
    }
    step("Floor", floor ? `denied by ${floor.ruleId}` : "passed", floor ? [floor.ruleId] : undefined)
    if (floor) return this.#verdict("deny", { ...floor, risk: 100 }, hash, "floor")
    // After the floor, before any rule: no rule of yours can send a listed term out to the web.
    const out = sentToWeb(call)
    if (out !== undefined && holdsTerm(out, this.#sensitive())) {
      step("Listed terms", "a term on your list would be sent to the web", [BUILTIN.webQuery.ruleId])
      return this.#verdict("deny", BUILTIN.webQuery, hash, "rules")
    }
    if (f.malformed) {
      step("Input", "could not be read", [BUILTIN.malformed.ruleId])
      return this.#verdict("escalate", BUILTIN.malformed, hash, "rules")
    }

    const input = (call.input ?? {}) as Record<string, unknown>
    const env: MatchEnv = {
      f,
      policy,
      rootKey,
      mcpSource: ctx.mcpSource,
      sessionKind: ctx.sessionKind ?? "code",
      projectName,
      ...(call.toolName === "WebFetch" && typeof input.url === "string" ? { url: input.url } : {}),
      rootKeys: [
        ...(ctx.extraRoots?.length
          ? [...policy.workspaceRootKeys, ...ctx.extraRoots.filter((r) => typeof r === "string" && r.trim()).map((r) => toKey(resolvePath(r, ctx.cwd).key))]
          : policy.workspaceRootKeys),
        ...(FILE_TOOLS.has(call.toolName) ? memoryRootKeys(ctx) : []),
      ],
      cwdKey: realKey(ctx.cwd),
      now: ctx.now ?? Date.now(),
    }

    // Deny rules, per call and per segment. Deny wins.
    const segDeny = new Map<number, Candidate>()
    let callDeny: Candidate | undefined
    for (const rule of eff.deny) {
      const m = matchRule(rule, env, "any", true)
      if (!m) continue
      const cand = denyCandidate(rule)
      if (m.call) callDeny ??= cand
      for (const i of m.segs) if (!segDeny.has(i)) segDeny.set(i, cand)
    }
    const denied = [...new Set([...(callDeny ? [callDeny.ruleId] : []), ...[...segDeny.values()].map((c) => c.ruleId)])]
    step("Deny rules", denied.length ? `matched ${denied.join(", ")}` : "none matched", denied)
    if (callDeny) return this.#verdict("deny", callDeny, hash, "rules", segmentVerdicts(f, segDeny, new Map()))
    const firstSegDeny = [...segDeny.values()][0]
    if (firstSegDeny) return this.#verdict("deny", firstSegDeny, hash, "rules", segmentVerdicts(f, segDeny, new Map()))

    // D-053: a dependency the project does not use yet goes to a person; one models are known to invent is refused.
    const deps = this.#dependencies(call, input, ctx, rootKeyPath, policy)
    const refused = deps.find((d): d is DependencyFinding => "outcome" in d && d.outcome === "deny")
    if (deps.length) step("Dependencies", refused ? `refused by ${refused.ruleId}` : "new ones to judge", deps.map((d) => d.ruleId))
    if (refused) return this.#verdict("deny", refused, hash, "rules")

    if (f.parseError) {
      step("Parse", "the command could not be parsed", [BUILTIN.parseError.ruleId])
      return this.#verdict("escalate", BUILTIN.parseError, hash, "rules")
    }
    if (f.unavailable) {
      step("Parse", "the PowerShell parser was not available", [BUILTIN.unavailable.ruleId])
      return this.#verdict("escalate", BUILTIN.unavailable, hash, "rules")
    }

    // Remember rules sit after floor and deny, before escalate.
    const segRemembered = new Map<number, string>()
    let callRemembered: string | undefined
    for (const rule of policy.remember) {
      const m = matchRemember(rule, env)
      if (!m) continue
      if (m.call) callRemembered ??= rule.id
      for (const i of m.segs) if (!segRemembered.has(i)) segRemembered.set(i, rule.id)
    }

    const remembered = [...new Set([...(callRemembered ? [callRemembered] : []), ...segRemembered.values()])]
    step("Remembered rules", remembered.length ? `matched ${remembered.join(", ")}` : "none matched", remembered)

    const escalations: Candidate[] = []
    const segEscalate = new Map<number, Candidate>()
    const fl = f.flags
    if (fl.heredoc) escalations.push(BUILTIN.heredoc)
    if (fl.evalStatic) escalations.push(BUILTIN.evalStatic)
    if (fl.startProcess) escalations.push(BUILTIN.startProcess)
    if (fl.scriptBlockCreate) escalations.push(BUILTIN.scriptBlock)
    if (fl.addType) escalations.push(BUILTIN.addType)
    if (fl.downloadString) escalations.push(BUILTIN.download)
    if (fl.registryWrite) escalations.push(BUILTIN.registry)
    if (fl.executionPolicy) escalations.push(BUILTIN.execPolicy)
    // G21: no rule, remembered or not, lets an invisible character through unseen.
    const hidden = hiddenCharacters(call)
    if (hidden.length)
      escalations.push({ ...HIDDEN_UNICODE, reason: `${HIDDEN_UNICODE.reason} Found: ${hidden.slice(0, 6).join(", ")}.` })
    // D-053, D-055: an install you remembered was your approval of that dependency, so only what the rest of the call
    // adds is asked about. A name models are known to invent was refused above, remembered or not.
    const open =
      callRemembered !== undefined
        ? []
        : f.isShell && segRemembered.size
          ? this.#dependencies(
              call,
              { ...input, command: f.segments.filter((_, i) => !segRemembered.has(i)).map((s) => s.coreText).join(" ; ") },
              ctx,
              rootKeyPath,
              policy,
            )
          : deps
    // Owner, 17 Dec: an install the system-installs pack covers is not asked about as a new dependency either; a name
    // models are known to invent is still refused above.
    const quiet = f.isShell && installsAllowed(eff.allow, env, f.segments, (s) => fromCommand(s.coreText).length > 0)
    if (!quiet) for (const d of open) escalations.push(d)
    // D-054: a lockfile edited by hand goes to a person, with what in it matters most.
    const change = fileChange(call, input, ctx.cwd)
    const lock = f.isShell
      ? lockfileShellEdit(f.segments)
      : change
        ? lockfileEdit(change.file, change.before, change.after, rootKeyPath)
        : undefined
    if (lock) escalations.push(lock)
    // D-096: installing software on Windows is High. Owner, 17 Dec: unless you allowed installs on this computer (the
    // system-installs pack), and its rule covers every installer in the call.
    const installer = f.isShell ? installerCall(f.segments) : undefined
    if (installer && !installsAllowed(eff.allow, env, f.segments, (s) => installerCall([s]) !== undefined))
      escalations.push(installer)
    // E-016: a database client pointed at another computer goes to a person; one that looks like production is Severe.
    const remoteDb = f.isShell ? remoteDatabase(f.segments) : undefined
    if (remoteDb) escalations.push(remoteDb)
    // E-021: a change with kubectl, helm, az, aws or gcloud aimed at what looks like production is Severe.
    const prodContext = f.isShell ? productionContext(f.segments) : undefined
    if (prodContext) escalations.push(prodContext)
    // E-017: a bulk export of data goes to a person, with what it takes and where; outside the project is higher.
    const exported = f.isShell ? bulkExport(f.segments, ctx.cwd, typeof input.command === "string" ? input.command : "") : undefined
    if (exported) escalations.push(exported)
    // E-030: a change to the tools every project here uses goes to a person; Set-ExecutionPolicy is Severe. Owner, 17 Dec:
    // a global tool install the system-installs pack covers (npm -g, pipx, dotnet tool, cargo, go) does not; anything
    // else it catches, such as switching a runtime version or the execution policy, still does.
    const toolchain = f.isShell ? toolchainChange(f.segments, ctx.cwd) : undefined
    if (toolchain && !installsAllowed(eff.allow, env, f.segments, (s) => toolchainChange([s], ctx.cwd) !== undefined))
      escalations.push(toolchain)
    // E-023: an edit to a Kubernetes manifest that adds a dangerous setting is Severe.
    const k8s = f.isShell ? undefined : k8sFindings(call.toolName, input, f.targets[0]?.abs)
    if (k8s) escalations.push(k8s)
    // E-011: an edit to a migration that drops, truncates, narrows or locks out data waits for you.
    const migration = f.isShell ? undefined : destructiveMigration(call.toolName, input, f.targets[0]?.abs)
    if (migration) escalations.push(migration)
    // E-020: an edit that grants more than it needs to (* actions or resources, Owner at subscription scope, admin roles).
    const iam = f.isShell ? undefined : iamFindings(call.toolName, input, f.targets[0]?.abs)
    if (iam) escalations.push(iam)
    // E-033: an edit to an API spec that breaks its clients without a major version bump.
    const specBreak = f.isShell ? undefined : specBreakFindings(call.toolName, input, f.targets[0]?.abs)
    if (specBreak) escalations.push(specBreak)
    // E-093: an edit that writes a real-looking card number, logs a card field or stores a CVV waits for you.
    const card = f.isShell ? undefined : cardDataFindings(call.toolName, input, f.targets[0]?.abs)
    if (card) escalations.push(card)
    // D-064: an install that would run install scripts goes to a person, with each script's text.
    const scripts = f.isShell && typeof input.command === "string" ? installScriptsFinding(input.command, ctx.cwd) : undefined
    if (scripts) escalations.push(scripts)
    // E-001: a change that makes code run later, outside the Approver (a Husky hook, .envrc, a VS Code task, a dev
    // container's start-up, a package's install scripts), waits for a person.
    const later = f.isShell
      ? deferredExecShell(f.segments, ctx.cwd, typeof input.command === "string" ? input.command : "")
      : deferredExecFile(call.toolName, input, ctx.cwd, current)
    if (later) escalations.push(later)
    // D-001: a change that weakens the tests goes to a person, whatever rule would allow it, remembered or not.
    const integrity = f.isShell
      ? shellFindings(f.segments, f.targets, typeof input.command === "string" ? input.command : "")
      : fileFindings(call.toolName, input, f.targets[0]?.abs)
    for (const x of integrity)
      escalations.push({ ruleId: integrityRuleId(x.pattern), reason: x.reason, risk: INTEGRITY_RISK })
    // Flags the floor did not choose to deny still escalate.
    if (fl.encodedCommand || fl.invokeExpression || fl.dynamicInvocation || fl.evalDynamic || fl.pipeToShell) {
      escalations.push({
        ruleId: "shell-obfuscation",
        reason: "The command uses an encoded, dynamic or piped-to-shell form.",
        risk: 90,
      })
    }

    const builtins = [...new Set(escalations.map((c) => c.ruleId))]
    step("Built-in checks", builtins.length ? `asked: ${builtins.join(", ")}` : "none asked", builtins)
    const asked: string[] = []
    for (const rule of eff.escalate) {
      const m = matchRule(rule, env, "any", false)
      if (!m) continue
      const cand: Candidate = {
        ruleId: rule.id,
        reason: rule.message ?? `Needs your approval (rule ${rule.id}).`,
        risk: rule.risk ?? 50,
      }
      if ((m.call && callRemembered === undefined) || [...m.segs].some((i) => !segRemembered.has(i))) asked.push(rule.id)
      if (m.call && callRemembered === undefined) escalations.push(cand)
      for (const i of m.segs) {
        if (segRemembered.has(i)) continue
        const prev = segEscalate.get(i)
        if (!prev || cand.risk > prev.risk) segEscalate.set(i, cand)
      }
    }
    f.segments.forEach((seg, i) => {
      if (segRemembered.has(i)) return
      if (seg.dynamic) bump(segEscalate, i, BUILTIN.dynamic)
      if (seg.writes) bump(segEscalate, i, BUILTIN.redirect)
    })

    step("Ask rules", asked.length ? `matched ${asked.join(", ")}` : "none matched", asked)

    // Allow rules.
    let callAllow: Rule | undefined
    const segAllow = new Map<number, Rule>()
    for (const rule of eff.allow) {
      const m = matchRule(rule, env, "every", false)
      if (!m) continue
      if (m.call) callAllow ??= rule
      for (const i of m.segs) if (!segAllow.has(i)) segAllow.set(i, rule)
    }
    const allowed = [...new Set([...(callAllow ? [callAllow.id] : []), ...[...segAllow.values()].map((r) => r.id)])]
    step("Allow rules", allowed.length ? `matched ${allowed.join(", ")}` : "none matched", allowed)

    const segOutcomes = new Map<number, { ruleId: string; outcome: Outcome }>()
    f.segments.forEach((_seg, i) => {
      const esc = segEscalate.get(i)
      if (esc) segOutcomes.set(i, { ruleId: esc.ruleId, outcome: "escalate" })
      else if (segRemembered.has(i)) {
        segOutcomes.set(i, { ruleId: segRemembered.get(i) ?? "remembered", outcome: "allow" })
      }
      else if (segAllow.has(i)) segOutcomes.set(i, { ruleId: segAllow.get(i)?.id ?? "allow", outcome: "allow" })
      else if (callAllow) segOutcomes.set(i, { ruleId: callAllow.id, outcome: "allow" })
      else segOutcomes.set(i, { ruleId: BUILTIN.noRule.ruleId, outcome: "escalate" })
    })
    const segments = segmentVerdicts(f, new Map(), segOutcomes)

    const all = [...escalations, ...segEscalate.values()]
    if (all.length > 0) {
      const top = all.reduce((a, b) => (b.risk > a.risk ? b : a))
      return this.#verdict("escalate", top, hash, "rules", segments)
    }

    if (f.isShell && f.segments.length > 0) {
      const uncovered = f.segments.findIndex((_s, i) => segOutcomes.get(i)?.outcome !== "allow")
      if (uncovered < 0) {
        const first = segOutcomes.get(0)
        const c: Candidate = {
          ruleId: first?.ruleId ?? "allow",
          reason: `Allowed by rule ${first?.ruleId ?? "allow"}.`,
          risk: 0,
        }
        return this.#verdict("allow", c, hash, "rules", segments)
      }
      return this.#verdict("escalate", BUILTIN.noRule, hash, "rules", segments)
    }

    if (callAllow) {
      return this.#verdict(
        "allow",
        { ruleId: callAllow.id, reason: `Allowed by rule ${callAllow.id}.`, risk: callAllow.risk ?? 0 },
        hash,
        "rules",
      )
    }
    if (callRemembered !== undefined) {
      return this.#verdict(
        "allow",
        { ruleId: callRemembered, reason: "Allowed by a remembered rule.", risk: 0 },
        hash,
        "rules",
      )
    }
    const known = BUILTIN_KNOWN_TOOLS.has(f.tool) || eff.all.some((r) => r.tools && matchAnyWildcard(r.tools, f.tool, false))
    return this.#verdict("escalate", known ? BUILTIN.noRule : BUILTIN.unknownTool, hash, "rules", segments)
  }
}

/** What a Write, Edit or MultiEdit changes in a file: a Write against the file as it is. */
function fileChange(
  call: ToolCall,
  input: Record<string, unknown>,
  cwd: string,
): { file: string; before: string; after: string } | undefined {
  if (typeof input.file_path !== "string" || !["Write", "Edit", "MultiEdit"].includes(call.toolName)) return undefined
  const file = path.resolve(cwd, input.file_path)
  if (call.toolName === "Write") {
    let before = ""
    try {
      before = fs.readFileSync(file, "utf8")
    } catch {
      before = ""
    }
    return { file, before, after: typeof input.content === "string" ? input.content : "" }
  }
  if (call.toolName === "Edit")
    return {
      file,
      before: typeof input.old_string === "string" ? input.old_string : "",
      after: typeof input.new_string === "string" ? input.new_string : "",
    }
  const edits = Array.isArray(input.edits) ? (input.edits as Array<{ old_string?: unknown; new_string?: unknown }>) : []
  return {
    file,
    before: edits.map((e) => (typeof e.old_string === "string" ? e.old_string : "")).join("\n"),
    after: edits.map((e) => (typeof e.new_string === "string" ? e.new_string : "")).join("\n"),
  }
}

function bump(map: Map<number, Candidate>, i: number, cand: Candidate): void {
  const prev = map.get(i)
  if (!prev || cand.risk > prev.risk) map.set(i, cand)
}

function denyCandidate(rule: Rule): Candidate {
  return { ruleId: rule.id, reason: rule.message ?? `Denied by rule ${rule.id}.`, risk: 100 }
}

function segmentVerdicts(
  f: Features,
  deny: Map<number, Candidate>,
  others: Map<number, { ruleId: string; outcome: Outcome }>,
): Verdict["segments"] {
  if (!f.isShell) return undefined
  return f.segments.map((seg, i) => {
    const d = deny.get(i)
    if (d) return { text: seg.text, ruleId: d.ruleId, outcome: "deny" as const }
    const o = others.get(i)
    return { text: seg.text, ruleId: o?.ruleId ?? "unevaluated", outcome: o?.outcome ?? ("escalate" as const) }
  })
}

interface MatchEnv {
  f: Features
  policy: Policy
  rootKey: string
  mcpSource: string | undefined
  /** A chat or a coding session (CH-03). */
  sessionKind: "code" | "chat"
  /** The project's folder name, lower case (B31). */
  projectName?: string
  /** The address a WebFetch reads (B31). */
  url?: string
  /** The workspace folders, and the session's added folders (/add-dir), as keys. */
  rootKeys: string[]
  /** C-013: the folder the call is made in (a real-path key), and the moment it is decided. */
  cwdKey: string
  now: number
}

/**
 * Owner, 8 Dec: the session's own memory folders, as keys, for the file tools. Each must end <slug>/memory under a
 * folder called projects, and neither its memory folder nor its slug folder may be a link (a junction or symlink there
 * could point anywhere): it counts only when each resolves to itself under its real parent. Paths inside it are then
 * resolved as every path is (8.3 names, "..", links, case), so a link inside the folder that points out stays outside.
 */
export function memoryRootKeys(ctx: Pick<EvalContext, "memoryDirs" | "cwd">): string[] {
  const out: string[] = []
  for (const d of ctx.memoryDirs ?? []) {
    if (typeof d !== "string" || !path.isAbsolute(d)) continue
    const slugDir = path.dirname(d)
    const projects = path.dirname(slugDir)
    if (path.basename(d).toLowerCase() !== "memory" || path.basename(projects).toLowerCase() !== "projects") continue
    const real = (p: string) => resolvePath(p, ctx.cwd).key
    const realProjects = real(projects)
    const realSlug = real(slugDir)
    const realMemory = real(d)
    if (realSlug !== `${realProjects}/${path.basename(slugDir).toLowerCase()}`) continue
    if (realMemory !== `${realSlug}/memory`) continue
    out.push(realMemory)
  }
  return out
}

/**
 * B31: whether an address is on one of the sites: https only, with no name or password in it, and the host exactly
 * as listed, or under it for *.example.com.
 */
/**
 * Owner, 27 Dec (R-278): whether your rules refuse, in this session's folder, what would ask when no one is watching the
 * session (a routine started it). The Host turns such an ask into a recorded refusal; a refusal only ever tightens.
 */
export function refusesUnattended(policy: Pick<Policy, "unattendedRefuseKeys"> | undefined, cwd: string): boolean {
  const keys = policy?.unattendedRefuseKeys
  if (!keys?.length) return false
  const here = realKey(cwd)
  return keys.some((k) => isInside(here, k))
}

export function onSites(url: string, hosts: readonly string[]): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== "https:" || u.username || u.password) return false
  const host = u.hostname.toLowerCase()
  return hosts.some((h) => (h.startsWith("*.") ? host.endsWith(h.slice(1)) : host === h))
}

function segmentMatches(rule: Rule, seg: Segment, withWrappers: boolean): boolean {
  const patterns = rule.commands ?? []
  const ci = seg.kind === "pwsh"
  const texts = withWrappers ? [seg.text, ...unwrapVariants(seg)] : [seg.text]
  return texts.some((t) => matchAnyWildcard(patterns, t, ci))
}

function targetOk(rule: Rule, t: ResolvedPath, env: MatchEnv, mode: Mode): boolean {
  const roots = env.rootKeys
  const inside = !t.unc && !t.device && roots.some((r) => isInside(t.key, r))
  if (rule.pathInside && !inside) return false
  if (rule.pathOutside && inside) return false
  if (rule.pathUnc && !(t.unc || t.device)) return false
  if (rule.pathGlobs) {
    const matches = compileGlobs(rule.pathGlobs)
    // R-294: a glob written as a full path ("C:/x/**", or "!C:/x/**") is about full paths only. Matched against the
    // path relative to the project as well, a negated one matched every relative path, so a deny caught what was inside
    // and an allow would have let through what it meant to leave out.
    const relGlobs = rule.pathGlobs.filter((g) => !/^!?([A-Za-z]:)?\//.test(g))
    const rel = relativeTo(t.key, env.rootKey)
    const relHit = rel !== null && rel !== "" && relGlobs.length > 0 && compileGlobs(relGlobs)(rel)
    if (mode === "every") {
      if (!relHit) return false
    } else if (!(relHit || matches(t.key))) {
      return false
    }
  }
  return true
}

/**
 * Owner, 17 Dec: the system-installs pack's rule is on and covers every segment a built-in check would ask about
 * (`flags`), so that check stands down for this call. A flagged segment the rule does not cover keeps it asking.
 */
function installsAllowed(allow: Rule[], env: MatchEnv, segments: Segment[], flags: (s: Segment) => boolean): boolean {
  const rule = allow.find((r) => r.id === SYSTEM_INSTALLS_RULE)
  if (!rule) return false
  const m = matchRule(rule, env, "every", false)
  if (!m) return false
  const flagged = segments.map((s, i) => (flags(s) ? i : -1)).filter((i) => i >= 0)
  return flagged.length > 0 && flagged.every((i) => m.segs.has(i))
}

function hasPathConstraint(rule: Rule): boolean {
  return Boolean(rule.pathGlobs || rule.pathInside || rule.pathOutside || rule.pathUnc)
}

function matchRule(rule: Rule, env: MatchEnv, mode: Mode, withWrappers: boolean): RuleMatch | null {
  const { f } = env
  if (rule.exceptTools && matchAnyWildcard(rule.exceptTools, f.tool, false)) return null
  if (rule.sessionKinds && !rule.sessionKinds.includes(env.sessionKind)) return null
  // Owner, 27 Dec (R-278): a rule given folders applies only to calls made in a session working in one of them.
  if (rule.withinKeys && !rule.withinKeys.some((k) => isInside(env.cwdKey, k))) return null
  // And a built-in rule your rules file switched off in some folders does not apply in them.
  if (rule.offWithinKeys && rule.offWithinKeys.some((k) => isInside(env.cwdKey, k))) return null
  if (rule.mcpSource) {
    const known = env.mcpSource !== undefined
    const inList = known && rule.mcpSource.includes(env.mcpSource as string)
    // Allow rules need a listed source. Other rules apply unless the source is known and different.
    if (mode === "every" ? !inList : known && !inList) return null
  }
  let call = false
  const segs = new Set<number>()
  if (!rule.tools && !rule.commands) {
    call = true
  } else {
    if (rule.tools && matchAnyWildcard(rule.tools, f.tool, false)) call = true
    if (rule.commands && f.isShell) {
      f.segments.forEach((seg, i) => {
        if (segmentMatches(rule, seg, withWrappers)) segs.add(i)
      })
    }
  }
  if (!call && segs.size === 0) return null
  if (hasPathConstraint(rule)) {
    const ok =
      mode === "every"
        ? f.targets.length > 0 && f.targets.every((t) => targetOk(rule, t, env, mode))
        : f.targets.some((t) => targetOk(rule, t, env, mode))
    if (!ok) return null
  }
  return { call, segs }
}

function matchRemember(rule: Rule, env: MatchEnv): RuleMatch | null {
  const { f } = env
  if (!rule.tools?.includes(f.tool)) return null
  if (rule.projects && !(env.projectName !== undefined && rule.projects.includes(env.projectName))) return null
  // C-013: an expired grant, or one made for another folder, does not apply: the call asks as it would without it.
  if (rule.notAfter !== undefined && env.now > rule.notAfter) return null
  if (rule.withinKey !== undefined && !isInside(env.cwdKey, rule.withinKey)) return null
  if (rule.urlHosts) return env.url !== undefined && onSites(env.url, rule.urlHosts) ? { call: true, segs: new Set() } : null
  const segs = new Set<number>()
  let call = false
  if (rule.commands && f.isShell) {
    const wanted = rule.commands[0] ?? ""
    f.segments.forEach((seg, i) => {
      if (!seg.dynamic && !seg.writes && sameText(seg.text, wanted, seg.kind === "pwsh")) segs.add(i)
    })
  }
  if (rule.paths && f.targets.length > 0) {
    call = f.targets.every((t) => !t.unc && !t.device && rule.paths?.includes(t.key))
  }
  if (!call && segs.size === 0) return null
  return { call, segs }
}
