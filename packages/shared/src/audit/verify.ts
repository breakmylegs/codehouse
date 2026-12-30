import fs from "node:fs"
import path from "node:path"
import { AuditRecord, GENESIS_HASH, hashRecord, type AuditHead } from "./record.js"
import { headPath, listAuditFiles } from "./writer.js"
import { forEachLine } from "./lines.js"
import { verifyAnchors } from "./anchors.js"

export interface AuditProblem {
  file: string
  /** 1-based line number, or 0 for a problem with the file or the log as a whole. */
  line: number
  seq?: number
  reason: string
}

export interface AuditVerifyResult {
  ok: boolean
  files: number
  records: number
  head?: { seq: number; hash: string }
  /** D-029: how many anchors were checked, when a folder of them was given. */
  anchors?: number
  problems: AuditProblem[]
}

/**
 * Checks the whole chain: every record parses, seq counts up by one, prevHash links to the record
 * before (across month files), the hash matches the content, each record sits in the file for its
 * month, and head.json agrees with the end of the log. Reports every problem, then keeps going from
 * the record's own values so one bad record does not hide the rest.
 */
export function verifyAudit(dir: string, o: { anchorsDir?: string } = {}): AuditVerifyResult {
  const c = chainChecker()
  const files = listAuditFiles(dir)
  for (const file of files) {
    // A line at a time (7 Dec: a month of the log is hundreds of megabytes; read whole, it ran the Host out of memory).
    const p = path.join(dir, file)
    let size = 0
    try {
      size = fs.statSync(p).size
    } catch {
      // unreadable: no lines
    }
    let lineNo = 0
    const end = forEachLine(
      p,
      (raw) => {
        lineNo++
        c.line(file, raw, lineNo)
      },
      { blank: true },
    )
    if (end < size) c.torn(file, lineNo)
  }
  return c.finish(dir, files.length, o)
}

/**
 * N36 (Everworld R-443, 30 Dec): the same check, read as a stream so the Host's event loop is never held by it. On this
 * laptop the whole log (246 MB) took 3 s on its own and, inside the busy Host, held everything else for 8 to 20 s at a
 * time (the health score ran it every minute a window asked). Nothing it checks is left out.
 */
export async function verifyAuditAsync(dir: string, o: { anchorsDir?: string } = {}): Promise<AuditVerifyResult> {
  const c = chainChecker()
  const files = listAuditFiles(dir)
  for (const file of files) {
    const p = path.join(dir, file)
    let lineNo = 0
    let pending = ""
    let lines = 0
    try {
      for await (const chunk of fs.createReadStream(p, { encoding: "utf8", highWaterMark: 1024 * 1024 })) {
        pending += chunk as string
        let nl: number
        while ((nl = pending.indexOf("\n")) >= 0) {
          lineNo++
          c.line(file, pending.slice(0, nl).replace(/\r$/, ""), lineNo)
          pending = pending.slice(nl + 1)
          // Let the rest of the Host run between stretches of lines.
          if (++lines % 2000 === 0) await new Promise<void>((r) => setImmediate(r))
        }
      }
    } catch {
      // unreadable: what was read is checked, as the synchronous check does
    }
    // As the synchronous walk: a last line with no newline is still checked, then reported as torn.
    if (pending.length) {
      lineNo++
      c.line(file, pending.replace(/\r$/, ""), lineNo)
      c.torn(file, lineNo)
    }
  }
  return c.finish(dir, files.length, o)
}

/** The chain's rules, line by line, shared by the synchronous and the streamed check. */
function chainChecker() {
  const problems: AuditProblem[] = []
  const hashes = new Map<number, string>()
  let prev: { seq: number; hash: string } = { seq: 0, hash: GENESIS_HASH }
  let records = 0
  return {
    torn(file: string, lineNo: number): void {
      problems.push({ file, line: lineNo, reason: "the file does not end with a newline (a torn final line)" })
    },
    line(file: string, raw: string, lineNo: number): void {
      check(file, raw, lineNo)
    },
    finish(dir: string, fileCount: number, o: { anchorsDir?: string }): AuditVerifyResult {
      return finishChain(dir, { problems, hashes, prev, records, fileCount }, o)
    },
  }

    function check(file: string, raw: string, lineNo: number): void {
      if (raw === "") {
        problems.push({ file, line: lineNo, reason: "blank line" })
        return
      }
      let json: unknown
      try {
        json = JSON.parse(raw)
      } catch {
        problems.push({ file, line: lineNo, reason: "not valid JSON" })
        return
      }
      const parsed = AuditRecord.safeParse(json)
      if (!parsed.success) {
        problems.push({
          file,
          line: lineNo,
          reason: `not a valid audit record (${parsed.error.issues[0]?.path.join(".") ?? "shape"})`,
        })
        return
      }
      const rec = parsed.data
      records++
      if (rec.seq !== prev.seq + 1) {
        problems.push({
          file,
          line: lineNo,
          seq: rec.seq,
          reason: `seq ${rec.seq} does not follow ${prev.seq}`,
        })
      }
      if (rec.prevHash !== prev.hash) {
        problems.push({
          file,
          line: lineNo,
          seq: rec.seq,
          reason: "prevHash does not match the record before it",
        })
      }
      const { hash: _hash, ...body } = rec
      if (hashRecord(body) !== rec.hash) {
        problems.push({
          file,
          line: lineNo,
          seq: rec.seq,
          reason: "hash does not match the record content",
        })
      }
      if (`audit-${rec.ts.slice(0, 7)}.jsonl` !== file) {
        problems.push({
          file,
          line: lineNo,
          seq: rec.seq,
          reason: `timestamp ${rec.ts} belongs in a different month file`,
        })
      }
      prev = { seq: rec.seq, hash: rec.hash }
      hashes.set(rec.seq, rec.hash)
    }
}

function finishChain(
  dir: string,
  s: { problems: AuditProblem[]; hashes: Map<number, string>; prev: { seq: number; hash: string }; records: number; fileCount: number },
  o: { anchorsDir?: string },
): AuditVerifyResult {
  const { problems, hashes, prev, records } = s
  const files = { length: s.fileCount }
  const headFile = headPath(dir)
  let head: AuditHead | undefined
  if (fs.existsSync(headFile)) {
    try {
      head = JSON.parse(fs.readFileSync(headFile, "utf8")) as AuditHead
    } catch {
      problems.push({ file: "head.json", line: 0, reason: "head.json is not valid JSON" })
    }
  } else if (records > 0) {
    problems.push({ file: "head.json", line: 0, reason: "head.json is missing" })
  }
  if (head) {
    if (head.seq > prev.seq) {
      problems.push({
        file: "head.json",
        line: 0,
        reason: `the log ends at seq ${prev.seq} but head.json says ${head.seq}: records were removed from the end`,
      })
    } else if (head.seq < prev.seq) {
      problems.push({
        file: "head.json",
        line: 0,
        reason: `head.json is behind the log (${head.seq} against ${prev.seq})`,
      })
    } else if (head.hash !== prev.hash) {
      problems.push({
        file: "head.json",
        line: 0,
        reason: "head.json hash does not match the last record",
      })
    }
  }

  // D-029: each anchor still matches the record it names.
  const anchored = o.anchorsDir ? verifyAnchors(o.anchorsDir, hashes) : undefined
  if (anchored) problems.push(...anchored.problems)
  return {
    ...(anchored ? { anchors: anchored.anchors } : {}),
    ok: problems.length === 0,
    files: files.length,
    records,
    head: records > 0 ? { seq: prev.seq, hash: prev.hash } : undefined,
    problems,
  }
}
