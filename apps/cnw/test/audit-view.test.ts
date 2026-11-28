// O56, feature 6 (owner, 25 Nov; ADR 0027): CNW's audit log filtered by who, words and dates, and taken away as CSV
// with the same filters. No cell runs as a formula in a spreadsheet; taking it is recorded; only an owner or admin may.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { auditCsv, csvCell, filterAudit, filterOf } from "../src/audit-view.js"
import { createCnw } from "../src/server.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-auditv-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const entries = [
  { at: "2026-11-28T10:00:00.000Z", user: "ana@example.com", action: "channel-added", detail: "ntfy, every request" },
  { at: "2026-11-27T09:00:00.000Z", user: "bo@example.com", action: "push-on", detail: "a device (fcm.googleapis.com)" },
  { at: "2026-11-20T08:00:00.000Z", user: "ana@example.com", action: "computer-paired", detail: "Laptop" },
]

describe("filtering and CSV (O56)", () => {
  it("filters by words in who, what and detail, by person, and by days with both ends in", () => {
    expect(filterAudit(entries, filterOf({ q: "CHANNEL added" })).map((e) => e.action)).toEqual(["channel-added"])
    expect(filterAudit(entries, filterOf({ user: "ana@example.com" }))).toHaveLength(2)
    expect(filterAudit(entries, filterOf({ from: "2026-11-27", to: "2026-11-28" })).map((e) => e.user)).toEqual(["ana@example.com", "bo@example.com"])
    expect(filterAudit(entries, filterOf({ to: "2026-11-20" })).map((e) => e.detail)).toEqual(["Laptop"])
    // Not of the right form: left out, so it filters nothing.
    expect(filterOf({ from: "last week", to: 5, q: "   " })).toEqual({})
  })

  it("writes CSV that no spreadsheet runs as a formula, with quotes doubled", () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    for (const bad of ["=HYPERLINK(1)", "+1", "-2", "@SUM(A1)", "\tx"]) expect(csvCell(bad).startsWith(`"'`)).toBe(true)
    const csv = auditCsv([{ at: "2026-11-28T10:00:00.000Z", user: "=evil", action: "x", detail: "a, b" }])
    expect(csv).toBe('"When (UTC)","Who","What","Detail"\r\n"2026-11-28T10:00:00.000Z","\'=evil","x","a, b"\r\n')
  })
})

describe("the audit endpoints (O56)", () => {
  it("serves the filtered log and its CSV to an owner, records the export, and refuses anyone signed out", async () => {
    const lines: string[] = []
    const { app } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none") })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const headers = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    await app.inject({ method: "POST", url: "/api/channels", headers, payload: { kind: "ntfy", url: "https://ntfy.sh/ana", rule: { minRisk: 0 } } })
    const all = (await app.inject({ method: "GET", url: "/api/audit", headers: { cookie: headers.cookie } })).json().entries as Array<{ action: string }>
    expect(all.map((e) => e.action)).toEqual(["channel-added"])
    expect((await app.inject({ method: "GET", url: "/api/audit?q=nothing-like-this", headers: { cookie: headers.cookie } })).json().entries).toEqual([])
    const some = (await app.inject({ method: "GET", url: "/api/audit?q=channel", headers: { cookie: headers.cookie } })).json().entries as Array<{ action: string }>
    expect(some.map((e) => e.action)).toEqual(["channel-added"])
    const csv = await app.inject({ method: "GET", url: "/api/audit.csv?q=channel", headers: { cookie: headers.cookie } })
    expect(csv.statusCode).toBe(200)
    expect(csv.headers["content-type"]).toMatch(/^text\/csv/)
    expect(csv.headers["content-disposition"]).toMatch(/^attachment; filename="cnw-audit-\d{4}-\d{2}-\d{2}\.csv"$/)
    expect(csv.body.split("\r\n").filter(Boolean)).toHaveLength(2)
    const after = (await app.inject({ method: "GET", url: "/api/audit", headers: { cookie: headers.cookie } })).json().entries as Array<{ action: string; detail: string }>
    expect(after[0]).toMatchObject({ action: "audit-exported", detail: "1 entries as CSV, filtered" })
    expect((await app.inject({ method: "GET", url: "/api/audit.csv" })).statusCode).toBe(401)
    await app.close()
  })
})
