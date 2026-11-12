/**
 * D-081, why is this code like this (Frontier build, Wave 5): for a line of a file, the commit that last changed it
 * (git blame), the Codehouse note on that commit (D-030) naming the session behind it, the decisions that session made
 * (the questions you answered and the plans you approved, from the audit log), and the ADRs about the file or made in
 * that session (D-038). Each part of the answer cites where it came from; nothing is made up to fill a gap.
 */
import { execFile } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import type { AuditRecord } from "@gatehouse/shared/audit"
import { decisionsIn, readAdrs } from "./adr.js"
import { withoutCredentials } from "./codehouse-action.js"
import { readNote } from "./lineage.js"

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile("git", args, { cwd, windowsHide: true, timeout: 15_000, maxBuffer: 4 * 1024 * 1024, env: withoutCredentials(process.env) }, (e, out) =>
      e ? reject(e) : resolve(String(out)),
    ),
  )
}

export interface WhyAnswer {
  file: string
  line: number
  /** Not yet committed: the line is the session's own change, not in history. */
  uncommitted?: true
  commit?: { sha: string; author: string; date: string; subject: string; body: string }
  /** The D-030 note on the commit, if Codehouse made it. */
  note?: { session: string; auditSeq: number; auditHash: string; evidence?: string }
  decisions: Array<{ seq: number; kind: "question" | "plan"; title: string; chosen: string; why?: string }>
  adrs: Array<{ file: string; title: string; status: string; outcome?: string; because: "paths" | "session" | "mentions" }>
}

/** The project-relative path of a file inside the project, or undefined for one outside it. */
export function insideProject(cwd: string, file: string): string | undefined {
  const rel = path.relative(cwd, path.resolve(cwd, file)).replace(/\\/g, "/")
  return rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? rel : undefined
}

export async function whyCode(cwd: string, file: string, line: number, records: AuditRecord[]): Promise<WhyAnswer> {
  const rel = insideProject(cwd, file)
  if (!rel) throw new Error("That file is not in this project.")
  const out: WhyAnswer = { file: rel, line, decisions: [], adrs: [] }
  const blame = await git(cwd, ["blame", "--porcelain", "-L", `${line},${line}`, "--", rel]).catch(() => "")
  const sha = /^([0-9a-f]{40}) /.exec(blame)?.[1]
  if (!sha) throw new Error("Git has no history for that line.")
  if (/^0+$/.test(sha)) out.uncommitted = true
  else {
    const field = (k: string) => new RegExp(`^${k} (.*)$`, "m").exec(blame)?.[1] ?? ""
    const body = await git(cwd, ["log", "-1", "--format=%b", sha]).catch(() => "")
    out.commit = {
      sha,
      author: field("author"),
      date: new Date(Number(field("author-time")) * 1000).toISOString(),
      subject: field("summary"),
      body: body.trim().split(/\r?\n/).slice(0, 20).join("\n"),
    }
    const note = await readNote(cwd, sha)
    if (note) {
      out.note = { session: note.session, auditSeq: note.auditSeq, auditHash: note.auditHash, ...(note.evidence ? { evidence: note.evidence } : {}) }
      out.decisions = decisionsIn(records.filter((r) => r.session === note.session)).map((d) => ({
        seq: d.seq,
        kind: d.kind,
        title: d.title,
        chosen: d.chosen,
        ...(d.why ? { why: d.why } : {}),
      }))
    }
  }
  for (const a of readAdrs(cwd)) {
    let text = ""
    try {
      text = fs.readFileSync(path.join(cwd, a.file), "utf8")
    } catch {
      // gone
    }
    const because: WhyAnswer["adrs"][number]["because"] | undefined = a.paths?.(rel.toLowerCase())
      ? "paths"
      : out.note && new RegExp(`^session:\\s*${out.note.session.replace(/[^\w-]/g, "")}\\s*$`, "m").test(text)
        ? "session"
        : text.includes(rel)
          ? "mentions"
          : undefined
    if (because) out.adrs.push({ file: a.file, title: a.title, status: a.status, ...(a.outcome ? { outcome: a.outcome } : {}), because })
  }
  return out
}
