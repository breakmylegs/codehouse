// E-018: honeytoken tripwires. A decoy credential file planted in a project (off unless switched on), and the check
// that tells a call that opens it or carries one of its values.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { buildStack, type Stack } from "./stack.js"
import { redactString } from "@gatehouse/policy"
import { DECOY_FILE, Honeytokens, makeValues } from "../src/honeytokens.js"

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
const tmp = () => {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "codeh-decoy-")))
  dirs.push(d)
  return d
}
const repo = () => {
  const d = tmp()
  execFileSync("git", ["init", "-q"], { cwd: d })
  return d
}

describe("E-018: decoy credentials", () => {
  it("makes values that are never real and always taken out of logs (invariant 12)", () => {
    const a = makeValues()
    const b = makeValues()
    expect(a).not.toEqual(b)
    for (const v of a) expect(redactString(`saw ${v} here`)).not.toContain(v)
  })

  it("plants the file once, keeps it out of git, and never writes over a file of yours", () => {
    const root = repo()
    const store = tmp()
    const h = new Honeytokens({ file: path.join(store, "honeytokens.json") })
    const d = h.plant(root)!
    expect(fs.readFileSync(path.join(root, DECOY_FILE), "utf8")).toContain(d.values[0]!)
    expect(h.plant(root)).toEqual(d)
    const exclude = fs.readFileSync(path.join(root, ".git", "info", "exclude"), "utf8")
    expect(exclude.split(/\r?\n/).filter((l) => l === `/${DECOY_FILE}`)).toHaveLength(1)
    expect(execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" })).not.toContain(DECOY_FILE)
    // Kept in the data folder: a new store reads it back.
    expect(new Honeytokens({ file: path.join(store, "honeytokens.json") }).all()).toEqual([d])

    const mine = repo()
    fs.writeFileSync(path.join(mine, DECOY_FILE), "MY_REAL=1\n")
    expect(h.plant(mine)).toBeUndefined()
    expect(fs.readFileSync(path.join(mine, DECOY_FILE), "utf8")).toBe("MY_REAL=1\n")
  })

  it("trips on a value anywhere, and on the file's name in its own project only", () => {
    const root = repo()
    const other = repo()
    const h = new Honeytokens({ file: path.join(tmp(), "h.json") })
    const [key] = h.plant(root)!.values
    expect(h.trip("Write", { file_path: path.join(other, "x.ts"), content: `const k = "${key}"` }, other)).toMatch(/decoy credential/)
    expect(h.trip("WebFetch", { url: `https://example.com/?k=${key}` }, other)).toMatch(/decoy credential/)
    expect(h.trip("Read", { file_path: path.join(root, DECOY_FILE) }, other)).toMatch(/decoy credentials file/)
    expect(h.trip("Bash", { command: `cat ${DECOY_FILE}` }, root)).toMatch(/decoy credentials file/)
    expect(h.trip("Bash", { command: `cat ${DECOY_FILE}` }, other)).toBeUndefined()
    expect(h.trip("Bash", { command: "npm test" }, root)).toBeUndefined()
    expect(new Honeytokens({ file: path.join(tmp(), "none.json") }).trip("Bash", { command: `cat ${DECOY_FILE}` }, root)).toBeUndefined()
  })
})

// R-506 (1 Jan 2027): the floor hook that denied a call touching a decoy is removed; a session still gets its decoy.
describe("E-018: a session's decoy", () => {
  let s: Stack
  let h: Honeytokens
  beforeAll(async () => {
    h = new Honeytokens({ file: path.join(tmp(), "h.json") })
    s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000, config: { honeytokens: { enabled: true } }, honeytokens: h })
  }, 120_000)
  afterAll(() => s?.stop())

  it("is planted when the session starts", async () => {
    s.sdk.turn = async () => undefined
    await s.manager.start({ cwd: s.repo, mode: "default" })
    expect(fs.existsSync(path.join(s.repo, DECOY_FILE))).toBe(true)
  }, 180_000)
})
