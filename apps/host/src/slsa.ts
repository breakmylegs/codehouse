/**
 * D-032, agent-aware build provenance (Frontier build, Wave 5). Each release gets a SLSA provenance v1 statement (an
 * in-toto Statement v1): the release files as its subject, each with its sha256; the commit and version it was built
 * from; and, as byproducts, what made it: each commit since the previous release that a Codehouse session made (from its
 * D-030 note: the session, the audit record and its hash, the evidence pack), and each such session's approvals from the
 * audit log (who decided, the record and its hash). It is published beside the release as provenance.intoto.json.
 */
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { AuditRecord } from "@gatehouse/shared/audit"

export const STATEMENT_TYPE = "https://in-toto.io/Statement/v1"
export const PREDICATE_TYPE = "https://slsa.dev/provenance/v1"
export const BUILD_TYPE = "https://github.com/breakmylegs/gatehouse/release@v1"

export interface CommitNote {
  commit: string
  session: string
  auditSeq: number
  auditHash: string
  evidence?: string
}

export const sha256File = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex")

export function provenance(o: {
  files: string[]
  version: string
  commit: string
  repository: string
  previous?: string
  notes: CommitNote[]
  records: AuditRecord[]
  startedOn: Date
  finishedOn: Date
}): Record<string, unknown> {
  const sessions = [...new Set(o.notes.map((n) => n.session))]
  const approvals = o.records
    .filter((r) => sessions.includes(r.session) && r.verdict.outcome === "allow" && /^human-|^extreme-mode$/.test(r.verdict.decidedBy) && r.toolUseId)
    .slice(0, 500)
    .map((r) => ({ name: `approval ${r.seq}`, digest: { sha256: r.hash }, annotations: { session: r.session, tool: r.tool, decidedBy: r.verdict.decidedBy, channel: r.channel } }))
  return {
    _type: STATEMENT_TYPE,
    subject: o.files.map((f) => ({ name: path.basename(f), digest: { sha256: sha256File(f) } })),
    predicateType: PREDICATE_TYPE,
    predicate: {
      buildDefinition: {
        buildType: BUILD_TYPE,
        externalParameters: { version: o.version, ...(o.previous ? { previous: o.previous } : {}) },
        internalParameters: { builtBy: "npm run release, on the owner's computer" },
        resolvedDependencies: [{ uri: `git+${o.repository}@refs/tags/v${o.version}`, digest: { gitCommit: o.commit } }],
      },
      runDetails: {
        builder: { id: `${BUILD_TYPE}#local` },
        metadata: { invocationId: `v${o.version}`, startedOn: o.startedOn.toISOString(), finishedOn: o.finishedOn.toISOString() },
        byproducts: [
          ...o.notes.map((n) => ({
            name: `commit ${n.commit.slice(0, 12)} by session ${n.session}`,
            digest: { sha256: n.auditHash, gitCommit: n.commit },
            annotations: { session: n.session, auditSeq: n.auditSeq, ...(n.evidence ? { evidencePack: n.evidence } : {}) },
          })),
          ...approvals,
        ],
      },
    },
  }
}

/** Each subject's hash against its file: the names of any that do not match. */
export function verifySubjects(statement: { subject: Array<{ name: string; digest: { sha256: string } }> }, dir: string): string[] {
  return statement.subject.filter((s) => !fs.existsSync(path.join(dir, s.name)) || sha256File(path.join(dir, s.name)) !== s.digest.sha256).map((s) => s.name)
}
