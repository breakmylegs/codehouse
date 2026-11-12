/**
 * D-099, the evidence-backed stakeholder summary (Frontier build, Wave 5): a short account of a change for someone who
 * will not read the diff, made only from its evidence pack (D-003) and the capabilities it touches (D-047). Every
 * sentence carries the evidence it rests on (the pack, and the audit records by sequence number and hash). What has no
 * evidence (a claim Claude made that was never checked, an assumption nobody verified) is not said as fact: it is
 * withheld and listed apart. The whole summary is redacted before it leaves the Host.
 */
import { redact } from "@gatehouse/policy"
import type { AuditLink, EvidencePack } from "./evidence.js"

export interface Evidence {
  /** The pack's sha256, and the records within it, when the sentence rests on them. */
  pack: string
  records?: AuditLink[]
  /** Other files the sentence rests on (capabilities.yml, the SBOM). */
  files?: string[]
}

export interface Sentence {
  text: string
  evidence?: Evidence
}

export interface Summary {
  sentences: Array<Sentence & { evidence: Evidence }>
  withheld: Array<{ text: string; why: string }>
}

const CLAIM_WORDS: Record<string, string> = {
  tests: "the tests pass",
  build: "the build succeeds",
  lint: "the linter is clean",
  typecheck: "the types check",
  fixed: "the problem is fixed",
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Keeps the sentences with evidence and lists the rest, then redacts it all. */
export function assemble(candidates: Sentence[], withheld: Summary["withheld"] = []): Summary {
  const out: Summary = { sentences: [], withheld: [...withheld] }
  for (const c of candidates) {
    const e = c.evidence
    if (e && e.pack && (e.records?.length || e.files?.length || e.records === undefined)) out.sentences.push({ text: c.text, evidence: e })
    else out.withheld.push({ text: c.text, why: "Nothing in the evidence shows it." })
  }
  return redact(out)
}

/** The summary of one change, from its pack. */
export function stakeholderSummary(sha: string, pack: EvidencePack, capabilities: Array<{ capability: string; files: string[] }> = []): Summary {
  const s: Sentence[] = []
  const withheld: Summary["withheld"] = []
  const added = pack.files.reduce((n, f) => n + f.added, 0)
  const removed = pack.files.reduce((n, f) => n + f.removed, 0)
  s.push({
    text: `The change ${pack.range.commit ? `in commit ${pack.range.commit.slice(0, 10)} ` : ""}touches ${plural(pack.files.length, "file")}, adding ${plural(added, "line")} and removing ${removed}, since the checkpoint "${pack.range.from.label}".`,
    evidence: { pack: sha },
  })
  for (const c of capabilities)
    s.push({ text: `It affects ${c.capability} (${plural(c.files.length, "file")}).`, evidence: { pack: sha, files: [".codehouse/capabilities.yml", ...c.files] } })
  for (const c of pack.claims) {
    const claim = (c.claim ?? {}) as { kind?: string; outcome?: string; command?: string; quote?: string }
    const what = CLAIM_WORDS[claim.kind ?? ""] ?? "it works"
    if (claim.outcome === "verified")
      s.push({ text: `Codehouse checked that ${what}${claim.command ? ` by running ${claim.command}` : ""}, and it did.`, evidence: { pack: sha, records: [{ seq: c.seq, hash: c.hash }] } })
    else if (claim.outcome === "contradicted")
      s.push({ text: `Claude said ${what}, but Codehouse's check showed otherwise.`, evidence: { pack: sha, records: [{ seq: c.seq, hash: c.hash }] } })
    else withheld.push({ text: `Claude said ${what}.`, why: "It was not checked, so it is not stated as fact." })
  }
  const people = pack.decisions.filter((d) => d.decidedBy.startsWith("human"))
  if (people.length) {
    const refused = people.filter((d) => d.outcome === "deny")
    s.push({
      text: `A person decided ${plural(people.length, "request")} along the way${refused.length ? `, refusing ${refused.length}` : ""}.`,
      evidence: { pack: sha, records: people.map((d) => ({ seq: d.seq, hash: d.hash })) },
    })
  }
  const failed = pack.commands.filter((c) => c.result === "failed")
  if (pack.commands.length)
    s.push({
      text: `${plural(pack.commands.length, "command")} ran${failed.length ? `, ${failed.length} of them failing at some point` : ", none failing"}.`,
      evidence: { pack: sha, records: pack.commands.map((c) => ({ seq: c.seq, hash: c.hash })) },
    })
  const deps = pack.dependencies
  if (deps.added + deps.changed + deps.removed)
    s.push({
      text: `Dependencies changed: ${deps.added} added, ${deps.changed} updated, ${deps.removed} removed.`,
      evidence: { pack: sha, ...(deps.sbom ? { files: [deps.sbom] } : {}) },
    })
  if (pack.findings.length) s.push({ text: `Local analysis found ${plural(pack.findings.length, "issue")} in the new lines to look at.`, evidence: { pack: sha } })
  if (pack.fitness?.checks.length)
    s.push({
      text: pack.fitness.failed ? `${plural(pack.fitness.failed, "of the project's fitness checks fails", "of the project's fitness checks fail")}.` : "The project's fitness checks pass.",
      evidence: { pack: sha },
    })
  for (const a of pack.assumptions ?? []) withheld.push({ text: `Claude assumed: ${a.text}`, why: "Nobody has verified it yet." })
  return assemble(s, withheld)
}

/** The summary as plain text: each sentence with its evidence in brackets, then what was withheld. */
export function summaryText(sum: Summary): string {
  const cite = (e: Evidence) =>
    [`pack ${e.pack.slice(0, 12)}`, ...(e.records?.length ? [`records ${e.records.map((r) => r.seq).join(", ")}`] : []), ...(e.files ?? [])].join("; ")
  return [
    ...sum.sentences.map((x) => `${x.text} [${cite(x.evidence)}]`),
    ...(sum.withheld.length ? ["", "Withheld, for want of evidence:", ...sum.withheld.map((w) => `- ${w.text} (${w.why})`)] : []),
  ].join("\n")
}
