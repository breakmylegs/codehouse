// N39 (Everworld FI-207 and FI-208, 2 Jan 2027): the CEO's messages from HQ reach an HQ-managed session once each,
// marked as his, recorded first with HQ's id, and never any other session.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { HQ_INPUT_PREFIX, HqInbox, readHqInput } from "../src/hq-input.js"
import { hqRelay } from "../src/hq-relay-file.js"
import { seedHqManaged, readHqManaged } from "../src/hq-managed.js"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-hqin-"))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
let n = 0
const fresh = () => {
  const d = path.join(dir, String(++n))
  fs.mkdirSync(d)
  return d
}

function setup(dataDir = fresh()) {
  const got: Array<[string, string]> = []
  const audits: string[] = []
  const state = { killed: false, paused: false, auditOk: true, throwOnPrompt: false }
  const session = (id: string, cwd: string) => ({
    info: () => ({ state: "idle", cwd, ...(state.paused ? { paused: { percent: 95 } } : {}) }),
    prompt: (t: string) => {
      if (state.throwOnPrompt) throw new Error("the kill switch is engaged")
      got.push([id, t])
    },
  })
  const sessions: Record<string, ReturnType<typeof session>> = { p1: session("p1", "C:/ew"), m1: session("m1", "C:/mine") }
  const mk = () =>
    new HqInbox({
      dataDir,
      get: (id) => sessions[id],
      scope: (s) => (s.cwd.startsWith("C:/ew") ? "programme" : undefined),
      killed: () => state.killed,
      audit: async (m) => (audits.push(m.inputId), state.auditOk),
    })
  return { inbox: mk(), again: mk, got, audits, state, dataDir }
}

const msg = (inputId: string, sessionId = "p1", text = "Ship it") => ({ inputId, sessionId, text, from: "ceo", at: "2027-01-02T12:00:00Z" })

describe("the CEO's messages from HQ (N39)", () => {
  it("delivers each once, marked as his, recorded first, even after a restart", async () => {
    const s = setup()
    expect(await s.inbox.take(msg("i1"))).toEqual({ inputId: "i1", delivered: true })
    expect(s.got).toEqual([["p1", `${HQ_INPUT_PREFIX}\n\nShip it`]])
    expect(s.audits).toEqual(["i1"])
    // The relay sends it again, twice at once: the same answer, and never a second delivery.
    const [a, b] = await Promise.all([s.inbox.take(msg("i1")), s.inbox.take(msg("i1"))])
    expect([a, b]).toEqual([
      { inputId: "i1", delivered: true, duplicate: true },
      { inputId: "i1", delivered: true, duplicate: true },
    ])
    // After a restart too.
    expect(await s.again().take(msg("i1"))).toEqual({ inputId: "i1", delivered: true, duplicate: true })
    expect(s.got).toHaveLength(1)
    expect(s.audits).toEqual(["i1"])
  })

  it("refuses, without delivering or keeping the id, a session HQ does not manage, a paused one, the kill switch, and one it could not record", async () => {
    const s = setup()
    expect(await s.inbox.take(msg("x1", "m1"))).toMatchObject({ delivered: false, reason: "no session HQ manages has that id" })
    expect(await s.inbox.take(msg("x2", "nope"))).toMatchObject({ delivered: false })
    s.state.paused = true
    expect(await s.inbox.take(msg("x3"))).toMatchObject({ delivered: false, reason: "the session is paused" })
    s.state.paused = false
    s.state.killed = true
    expect(await s.inbox.take(msg("x4"))).toMatchObject({ delivered: false, reason: "the kill switch is engaged" })
    s.state.killed = false
    s.state.auditOk = false
    expect(await s.inbox.take(msg("x5"))).toMatchObject({ delivered: false, reason: "it could not be recorded, so it was not delivered" })
    s.state.auditOk = true
    s.state.throwOnPrompt = true
    expect(await s.inbox.take(msg("x6"))).toMatchObject({ delivered: false })
    s.state.throwOnPrompt = false
    expect(s.got).toEqual([])
    // None of them was kept as taken: sent again once things allow, each goes in.
    expect(await s.inbox.take(msg("x6"))).toEqual({ inputId: "x6", delivered: true })
    expect(s.got).toHaveLength(1)
  })

  it("takes only a well-formed message from the CEO", () => {
    expect(readHqInput({ ...msg("i"), from: "someone" })).toBe("only messages from the CEO are taken")
    expect(readHqInput({ ...msg("i"), text: "  " })).toBe("there is no text")
    expect(readHqInput({ ...msg("../x") })).toBe("inputId is missing or not an id")
    expect(readHqInput({ ...msg("i"), text: "x".repeat(100_001) })).toMatch(/longer than/)
    expect(readHqInput(msg("i"))).toMatchObject({ inputId: "i", sessionId: "p1", from: "ceo" })
  })
})

describe("where the relay finds the Host (N38)", () => {
  it("is written only on a node Everworld manages, with a new token each start, and removed only by its own Host", () => {
    const none = fresh()
    expect(hqRelay(none, "e")).toBeUndefined()
    const d = fresh()
    fs.writeFileSync(path.join(d, "hq-managed.json"), "{}")
    const a = hqRelay(d, "e1")!
    const b = hqRelay(d, "e2")!
    expect(a.token).toMatch(/^[0-9a-f]{64}$/)
    expect(a.token).not.toBe(b.token)
    a.write(4000)
    expect(JSON.parse(fs.readFileSync(path.join(d, "hq-relay.json"), "utf8"))).toMatchObject({ version: 1, url: "http://127.0.0.1:4000", token: a.token, epoch: "e1" })
    b.write(4001)
    a.remove()
    expect(fs.existsSync(path.join(d, "hq-relay.json"))).toBe(true)
    b.remove()
    expect(fs.existsSync(path.join(d, "hq-relay.json"))).toBe(false)
  })

  it("adds Home Services once to the file this node's default wrote, and keeps everything else in it", () => {
    const d = fresh()
    fs.writeFileSync(path.join(d, "hq-managed.json"), JSON.stringify({ version: 1, hqFolder: "C:\\ClaudeDev\\EverworldGames", acquired: ["C:\\ClaudeDev\\Codehouse"], extra: 1 }))
    seedHqManaged(d, () => true)
    seedHqManaged(d, () => true)
    const raw = JSON.parse(fs.readFileSync(path.join(d, "hq-managed.json"), "utf8")) as Record<string, unknown>
    expect(raw).toMatchObject({ version: 2, extra: 1, acquired: ["C:\\ClaudeDev\\Codehouse", "C:\\ClaudeDev\\HomeServices"] })
    // A file Everworld set otherwise is left alone.
    const e = fresh()
    fs.writeFileSync(path.join(e, "hq-managed.json"), JSON.stringify({ version: 1, hqFolder: "D:\\Other", acquired: [] }))
    seedHqManaged(e, () => true)
    expect(readHqManaged(e).acquired).toEqual([])
  })
})
