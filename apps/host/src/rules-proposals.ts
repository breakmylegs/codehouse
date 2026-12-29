/**
 * Owner's guidance through Everworld Games (FI-015, R-309 and R-311, 29 Dec): a change to your rules file can be proposed
 * by a session (the Companion's propose_rules) or by Codehouse itself, and applied only by you. Proposing never applies
 * anything: the proposal is kept in Codehouse's data folder, which no session can write, checked at once by loading it
 * with the real engine (what loosens, what tightens, and any check cases sent with it), and shown to you on the Policy
 * page, on CNW's copy of the window and, for information, on the phone and push channels.
 *
 * Approving is yours alone: in the window (the desktop, or CNW's /app/ signed in), and, with a phone paired, confirmed
 * with its passkey too (as D-019's raises are). A change that would allow past calls that were held still needs D-026's
 * typed phrase. Applying keeps the file it replaces, for one-tap rollback, and records the proposer, the review, the
 * old and new hash. No session tool approves, applies or rolls back; the rules files stay under the floor.
 */
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { FastifyInstance, FastifyReply } from "fastify"
import { parse as parseYaml, stringify as stringifyYaml } from "yaml"
import { checkUserRules, PolicyEngine, readUserRules, type Rule, type UserRules } from "@gatehouse/policy"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { AdminContext } from "./api.js"
import { dryLoad, saveUserRules } from "./library-api.js"

export const RULES_PROPOSAL_TOOL = "RulesChange"
export const RULES_PROPOSAL_RULE = "rules-proposal"
const MAX_CONTENT = 200_000
const MAX_CASES = 60

export interface ProposalReview {
  /** Who reviewed it, by their role id (QA-006). */
  reviewer: string
  /** Where the review is recorded (REV-012, or a path). */
  record: string
  /** The verdict line (GO, NO-GO, ...). */
  verdict: string
}

export interface ProposalCase {
  tool: string
  input: Record<string, unknown>
  cwd: string
  expect: "allow" | "deny" | "escalate"
  /** The rule expected to decide, when it matters. */
  rule?: string
}

export interface ProposalCheck {
  loads: boolean
  errors: string[]
  hash?: string
  loosens: string[]
  tightens: string[]
  cases: Array<{ tool: string; cwd: string; expect: string; got: string; rule: string; ok: boolean }>
}

export interface RulesProposal {
  id: string
  /** Who proposed it: a session (its id and project) or Codehouse. */
  from: { session: string; project?: string }
  reason: string
  review?: ProposalReview
  content: string
  at: string
  check: ProposalCheck
}

interface Saved {
  proposal?: RulesProposal
  /** The rules file a proposal replaced, for rollback (its text; empty when there was none). */
  previous?: { text: string; at: string; replacedBy: string }
}

/** The proposal waiting for you, and the file the last one replaced. Kept in Codehouse's data folder. */
export class RulesProposals {
  #s: Saved = {}
  constructor(private readonly file: string) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Saved
      if (raw && typeof raw === "object") this.#s = raw
    } catch {
      // none yet
    }
  }
  current(): RulesProposal | undefined {
    return this.#s.proposal
  }
  previous(): Saved["previous"] {
    return this.#s.previous
  }
  async put(p: RulesProposal | undefined): Promise<void> {
    this.#s = { ...this.#s, proposal: p }
    if (!p) delete this.#s.proposal
    await this.#save()
  }
  async keepPrevious(text: string, replacedBy: string): Promise<void> {
    this.#s = { ...this.#s, previous: { text, at: new Date().toISOString(), replacedBy } }
    await this.#save()
  }
  async #save(): Promise<void> {
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    await writeFileAtomic(this.file, JSON.stringify(this.#s, null, 2) + "\n")
  }
}

const ids = (rules: Rule[] | undefined) => new Map((rules ?? []).map((r) => [r.id, JSON.stringify(r)]))
const offs = (u: UserRules) => new Set((u.disabled ?? []).map((d) => (typeof d === "string" ? d : `${d.id} in ${d.within.join(", ")}`)))

/** What a new rules file loosens and tightens against the one in use, in words, by rule id. */
export function compareRules(before: UserRules, after: UserRules, sectionOf: (id: string) => string | undefined): { loosens: string[]; tightens: string[] } {
  const loosens: string[] = []
  const tightens: string[] = []
  const diff = (section: "allow" | "escalate" | "deny") => {
    const a = ids(before[section])
    const b = ids(after[section])
    for (const [id, r] of b)
      if (!a.has(id)) (section === "allow" ? loosens : tightens).push(`adds ${section === "allow" ? "an allow" : section === "deny" ? "a deny" : "an ask"} rule, ${id}`)
      else if (a.get(id) !== r) loosens.push(`changes the ${section} rule ${id} (it may widen or narrow)`)
    for (const id of a.keys())
      if (!b.has(id)) (section === "allow" ? tightens : loosens).push(`removes the ${section === "allow" ? "allow" : section === "deny" ? "deny" : "ask"} rule ${id}`)
  }
  diff("allow")
  diff("escalate")
  diff("deny")
  const offA = offs(before)
  const offB = offs(after)
  for (const d of offB)
    if (!offA.has(d)) (sectionOf(d.split(" ")[0]!) === "allow" ? tightens : loosens).push(`switches off the built-in ${sectionOf(d.split(" ")[0]!) ?? ""} rule ${d}`.replace(/\s+/g, " "))
  for (const d of offA)
    if (!offB.has(d)) (sectionOf(d.split(" ")[0]!) === "allow" ? loosens : tightens).push(`switches back on the built-in rule ${d}`)
  const packsA = new Set(before.packs ?? [])
  const packsB = new Set(after.packs ?? [])
  for (const p of packsB) if (!packsA.has(p)) loosens.push(`switches on the pack ${p} (packs can allow)`)
  for (const p of packsA) if (!packsB.has(p)) tightens.push(`switches off the pack ${p}`)
  const refA = new Set(before.unattended?.refuse ?? [])
  const refB = new Set(after.unattended?.refuse ?? [])
  for (const f of refB) if (!refA.has(f)) tightens.push(`refuses unattended sessions in ${f}`)
  for (const f of refA) if (!refB.has(f)) loosens.push(`stops refusing unattended sessions in ${f}`)
  return { loosens, tightens }
}

/** Loads a proposed rules file with the real engine, beside the one in use, and runs its check cases. Saves nothing. */
/** What checking and proposing need of the Host. */
export type ProposalHost = Pick<AdminContext, "loadOptions" | "store" | "audit" | "pwsh">

export async function checkProposal(ctx: ProposalHost, content: string, cases: ProposalCase[]): Promise<ProposalCheck> {
  const empty: ProposalCheck = { loads: false, errors: [], loosens: [], tightens: [], cases: [] }
  let data: unknown
  try {
    data = parseYaml(content)
  } catch (e) {
    return { ...empty, errors: [`It is not valid YAML: ${(e as Error).message}`] }
  }
  const checked = checkUserRules(data)
  if (!checked.ok) return { ...empty, errors: checked.errors }
  const cand = dryLoad(ctx, checked.value)
  if (!cand.policy) return { ...empty, errors: cand.errors }
  const policy = cand.policy
  const before = (ctx.loadOptions.userRulesPath ? readUserRules(ctx.loadOptions.userRulesPath, []) : undefined) ?? { version: 1 as const }
  const sections = new Map<string, string>()
  for (const s of ["floor", "deny", "escalate", "allow"] as const) for (const r of policy.rules[s]) sections.set(r.id, s)
  for (const s of ["escalate", "allow"] as const) for (const r of ctx.store.current?.rules[s] ?? []) sections.set(r.id, s)
  const { loosens, tightens } = compareRules(before, checked.value, (id) => sections.get(id))
  const engine = new PolicyEngine({ getPolicy: () => policy, ...(ctx.pwsh ? { pwsh: ctx.pwsh } : {}) })
  const results: ProposalCheck["cases"] = []
  for (const c of cases.slice(0, MAX_CASES)) {
    const v = await engine.evaluate({ toolName: c.tool, input: c.input }, { cwd: c.cwd })
    results.push({ tool: c.tool, cwd: c.cwd, expect: c.expect, got: v.outcome, rule: v.ruleId, ok: v.outcome === c.expect && (!c.rule || c.rule === v.ruleId) })
  }
  return { loads: true, errors: [], hash: policy.hash, loosens, tightens, cases: results }
}

/** The review line the card shows. */
export const reviewLine = (r: ProposalReview | undefined) => (r ? `Independent review: ${r.verdict} by ${r.reviewer} (${r.record})` : "No independent review")

/** What a session's propose_rules sends. */
export interface ProposeSpec {
  content: string
  reason: string
  review?: ProposalReview
  cases?: ProposalCase[]
}

/** propose_rules, for one session: checks, keeps and tells you. Applies nothing. */
export function proposeRules(ctx: ProposalHost, store: RulesProposals, who: { session: string; project?: string }, tell?: (title: string, body: string) => void) {
  return async (spec: ProposeSpec): Promise<{ text: string; isError?: boolean }> => {
    if (typeof spec.content !== "string" || !spec.content.trim() || spec.content.length > MAX_CONTENT)
      return { text: "Not proposed: send the whole rules file as content (YAML, up to 200,000 characters).", isError: true }
    if (typeof spec.reason !== "string" || !spec.reason.trim()) return { text: "Not proposed: say why, in reason.", isError: true }
    const check = await checkProposal(ctx, spec.content, Array.isArray(spec.cases) ? spec.cases : [])
    const p: RulesProposal = {
      id: randomBytes(8).toString("hex"),
      from: who,
      reason: spec.reason.trim().slice(0, 2000),
      ...(spec.review ? { review: { reviewer: String(spec.review.reviewer).slice(0, 60), record: String(spec.review.record).slice(0, 300), verdict: String(spec.review.verdict).slice(0, 200) } } : {}),
      content: spec.content,
      at: new Date().toISOString(),
      check,
    }
    await store.put(p)
    await ctx.audit
      .record({
        session: who.session,
        event: "rules_proposed",
        channel: "host",
        tool: "rules",
        input: { id: p.id, loads: check.loads, loosens: check.loosens.length, tightens: check.tightens.length, cases: check.cases.length, casesFailed: check.cases.filter((c) => !c.ok).length, review: reviewLine(p.review) },
        verdict: { outcome: "allow", ruleId: RULES_PROPOSAL_RULE, reason: "A rules change was proposed. Nothing is applied until you approve it.", risk: 0, decidedBy: "rules", policyHash: ctx.store.current?.hash ?? "" },
        latencyMs: 0,
      })
      .catch(() => undefined)
    tell?.("A rules change waits for you", `${check.loads ? `It loosens ${check.loosens.length} and tightens ${check.tightens.length}` : "It does not load"}. ${reviewLine(p.review)}. Approve it on the Policy page.`)
    const failed = check.cases.filter((c) => !c.ok).length
    return {
      text: check.loads
        ? `Proposed (id ${p.id}). It loads; it loosens ${check.loosens.length} and tightens ${check.tightens.length}${check.cases.length ? `; ${check.cases.length - failed} of ${check.cases.length} check cases pass` : ""}. Nothing is applied: the person approves it on the Policy page.`
        : `Proposed (id ${p.id}), but it does not load, so it cannot be approved: ${check.errors.slice(0, 3).join("; ")}`,
    }
  }
}

const bad = (reply: FastifyReply, status: number, error: string, extra: object = {}) => reply.code(status).header("cache-control", "no-store").send({ error, ...extra })

/** The admin routes: the window's own sign-in only; no session reaches them. */
export function registerRulesProposalRoutes(app: FastifyInstance, ctx: AdminContext, store: RulesProposals): void {
  const view = () => {
    const p = store.current()
    const prev = store.previous()
    return { proposal: p ? { ...p, reviewLine: reviewLine(p.review) } : null, previous: prev ? { at: prev.at, replacedBy: prev.replacedBy } : null }
  }
  const record = (event: string, input: Record<string, unknown>, reason: string, by: "human-desktop" | "human-phone") =>
    ctx.audit
      .record({ session: "desktop", event, channel: by === "human-phone" ? "phone" : "desktop", tool: "rules", input, verdict: { outcome: "allow", ruleId: RULES_PROPOSAL_RULE, reason, risk: 0, decidedBy: by, policyHash: ctx.store.current?.hash ?? "" }, latencyMs: 0 })
      .then(() => true, () => false)

  const apply = async (p: RulesProposal, confirm: unknown, by: "human-desktop" | "human-phone") => {
    const file = ctx.loadOptions.userRulesPath
    const was = file && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""
    const before = ctx.store.current?.hash ?? ""
    const r = await saveUserRules(ctx, parseYaml(p.content), confirm)
    if ("error" in r) return r
    await store.keepPrevious(was, p.id)
    await store.put(undefined)
    await record("rules_proposal_applied", { id: p.id, from: p.from, review: reviewLine(p.review), before: before.slice(0, 12), after: (ctx.store.current?.hash ?? "").slice(0, 12) }, `You approved the rules change ${p.id}${by === "human-phone" ? ", confirmed with your phone's passkey" : ""}.`, by)
    return r
  }

  app.get("/api/rules-proposal", async () => view())
  const confirming = new Set<string>()
  app.post("/api/rules-proposal/approve", async (req, reply) => {
    const b = (req.body ?? {}) as { id?: unknown; confirm?: unknown }
    const p = store.current()
    if (!p || p.id !== b.id) return bad(reply, 404, "That proposal is not waiting any more.")
    if (!p.check.loads) return bad(reply, 409, "It does not load, so it cannot be approved.")
    // With a phone paired, its passkey confirms too (D-019's way); the phone's answer alone decides that part.
    if (ctx.phone?.listPhones().length) {
      if (!ctx.broker) return bad(reply, 503, "Your phone is paired but cannot be asked, so nothing was applied.")
      if (!confirming.has(p.id)) {
        confirming.add(p.id)
        void ctx.broker
          .request({
            kind: "permission",
            sessionId: "desktop",
            toolUseId: `rules-change-${randomBytes(8).toString("hex")}`,
            toolName: RULES_PROPOSAL_TOOL,
            input: { change: p.id, loosens: p.check.loosens.slice(0, 10), tightens: p.check.tightens.slice(0, 10), review: reviewLine(p.review) },
            cwd: "",
            project: "rules",
            verdict: { outcome: "escalate", ruleId: RULES_PROPOSAL_RULE, reason: `You approved a rules change on the desktop (${p.check.loosens.length} loosen, ${p.check.tightens.length} tighten). Confirm it here with your passkey.`, risk: 60, decidedBy: "rules", policyHash: ctx.store.current?.hash ?? "" },
            defaultToNo: true,
          })
          .then(async (r) => {
            if (r.outcome === "allow" && r.channel === "phone" && store.current()?.id === p.id) await apply(p, b.confirm, "human-phone")
          })
          .catch(() => undefined)
          .finally(() => confirming.delete(p.id))
      }
      return reply.code(202).send({ ...view(), waitingForPhone: true })
    }
    const r = await apply(p, b.confirm, "human-desktop")
    if ("error" in r) return bad(reply, r.status, r.error, r.extra)
    return { ...view(), applied: true, hash: r.hash }
  })
  app.post("/api/rules-proposal/reject", async (req, reply) => {
    const p = store.current()
    if (!p || p.id !== (req.body as { id?: unknown } | undefined)?.id) return bad(reply, 404, "That proposal is not waiting any more.")
    await store.put(undefined)
    await record("rules_proposal_rejected", { id: p.id, from: p.from }, `You said no to the rules change ${p.id}.`, "human-desktop")
    return view()
  })
  app.post("/api/rules-proposal/rollback", async (req, reply) => {
    const prev = store.previous()
    if (!prev) return bad(reply, 404, "There is no earlier rules file kept.")
    const confirm = (req.body as { confirm?: unknown } | undefined)?.confirm
    const r = await saveUserRules(ctx, prev.text.trim() ? parseYaml(prev.text) : { version: 1 }, confirm)
    if ("error" in r) return bad(reply, r.status, r.error, r.extra)
    await record("rules_proposal_rolled_back", { replacedBy: prev.replacedBy }, `You went back to the rules file from before change ${prev.replacedBy}.`, "human-desktop")
    return { ...view(), rolledBack: true, hash: r.hash }
  })
}

/** For tests and the window: the proposal as YAML text, normalised. */
export const normalised = (u: UserRules) => stringifyYaml(u)
