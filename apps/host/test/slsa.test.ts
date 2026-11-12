// D-032, agent-aware build provenance: the release's SLSA provenance v1 statement validates against the schema, lists
// the sessions, approvals and evidence packs behind it, and its hashes verify against the files.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { Ajv } from "ajv"
import addFormats from "ajv-formats"
import { afterAll, describe, expect, it } from "vitest"
import type { AuditRecord } from "@gatehouse/shared/audit"
import { provenance, verifySubjects } from "../src/slsa.js"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-slsa-"))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const schema = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "fixtures", "slsa", "provenance-v1.schema.json"), "utf8")) as object

describe("agent-aware build provenance (D-032)", () => {
  it("validates against the schema, names what made the release, and its hashes verify", () => {
    fs.writeFileSync(path.join(root, "Codehouse-Setup.exe"), "setup bytes")
    fs.writeFileSync(path.join(root, "update.json"), "{}")
    const h = "a".repeat(64)
    const st = provenance({
      files: [path.join(root, "Codehouse-Setup.exe"), path.join(root, "update.json")],
      version: "2.0.216",
      commit: "c".repeat(40),
      repository: "https://github.com/breakmylegs/gatehouse",
      previous: "v2.0.214",
      notes: [{ commit: "d".repeat(40), session: "s1", auditSeq: 41, auditHash: h, evidence: "e".repeat(64) }],
      records: [
        { seq: 40, hash: "b".repeat(64), session: "s1", tool: "Bash", toolUseId: "t1", channel: "desktop", verdict: { outcome: "allow", decidedBy: "human-desktop" } },
        { seq: 39, hash: "f".repeat(64), session: "other", tool: "Bash", toolUseId: "t2", channel: "desktop", verdict: { outcome: "allow", decidedBy: "human-desktop" } },
      ] as unknown as AuditRecord[],
      startedOn: new Date("2026-11-12T05:00:00Z"),
      finishedOn: new Date("2026-11-12T06:00:00Z"),
    }) as { subject: Array<{ name: string; digest: { sha256: string } }>; predicate: { runDetails: { byproducts: Array<{ name: string; annotations?: Record<string, unknown> }> } } }
    const ajv = new Ajv({ strict: false, allErrors: true })
    ;(addFormats as unknown as (a: Ajv) => void)(ajv)
    const validate = ajv.compile(schema)
    expect(validate(st), JSON.stringify(validate.errors)).toBe(true)
    expect(st.predicate.runDetails.byproducts.map((b) => b.name)).toEqual([`commit ${"d".repeat(12)} by session s1`, "approval 40"])
    expect(st.predicate.runDetails.byproducts[0]!.annotations).toMatchObject({ session: "s1", evidencePack: "e".repeat(64) })
    expect(verifySubjects(st, root)).toEqual([])
    fs.writeFileSync(path.join(root, "update.json"), "{ }")
    expect(verifySubjects(st, root)).toEqual(["update.json"])
  })
})
