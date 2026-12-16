// ADR 0090 (owner, 15 Dec): Bring in from another computer, without toggles. Sealed to the receiving computer's key with
// a 6-character check; the source serves by itself; secrets only after an Allow on the source's desktop or passkey
// phone; what could add what Claude can do (MCP servers, skills, settings that loosen, rules that allow more) waits as a
// proposal on the receiving desktop; serving and collecting come only through CNW; never the Claude sign-in.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify from "fastify"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { claudeProjectName, type MoveBundle } from "../src/move/move-core.js"
import { applyStagedMove, MoveService, type MoveDirs } from "../src/move/move-service.js"
import { matchCheck, newEncKey, openFrom, sealTo, settingsLoosen } from "../src/move/transfer-core.js"
import { registerTransferRoutes } from "../src/move/transfer-routes.js"
import { TransferService } from "../src/move/transfer-service.js"
import { fingerprint, InStepService } from "../src/move/instep-service.js"
import { VIA_HEADER } from "../src/remote-context.js"

let base: string
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "codeh-transfer-"))
})
afterEach(() => fs.rmSync(base, { recursive: true, force: true }))

const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}
const dirsIn = (name: string): MoveDirs => {
  const d = { data: path.join(base, name, "data"), rules: path.join(base, name, "policy"), overlay: path.join(base, name, "policy", "projects"), packs: path.join(base, name, "data", "rule-packs"), claude: path.join(base, name, "claude", "projects"), ssh: path.join(base, name, "ssh"), skills: path.join(base, name, "claude", "skills") }
  for (const p of Object.values(d)) fs.mkdirSync(p, { recursive: true })
  return d
}

/** A stand-in for CNW: the move box, encryption keys, peers, and the transfer routes asking the computers. */
function fakeCnw() {
  const box = new Map<string, { of: number; parts: string[] }>()
  const keys = new Map<string, string>()
  const computers = new Map<string, TransferService>()
  const kept: string[] = []
  const transfers = new Map<string, { from: string; to: string; check: string; pushed?: boolean }>()
  const pairs = new Set<string>()
  let pushes = 0
  const forComputer = (me: string) => ({
    computerId: () => me,
    move: async (op: "put" | "get" | "delete", id: string, part: number, extra: { blob?: string; of?: number } = {}) => {
      if (op === "put") {
        kept.push(extra.blob!)
        const m = part === 0 ? { of: extra.of!, parts: [] as string[] } : box.get(id)!
        m.parts[part] = extra.blob!
        box.set(id, m)
        return { status: 200, json: { ok: true } }
      }
      if (op === "delete") return box.delete(id), { status: 200, json: { ok: true } }
      const m = box.get(id)
      return m ? { status: 200, json: { blob: m.parts[part], of: m.of } } : { status: 404, json: {} }
    },
    agent: async (route: string, p: Record<string, unknown>) => {
      if (route === "/agent/enc-key") return keys.set(me, String(p.publicKey)), { status: 200, json: { ok: true } }
      if (route === "/agent/peers") return { status: 200, json: { computers: [...computers.keys()].filter((c) => c !== me).map((id) => ({ id, label: id, online: true, hasKey: keys.has(id) })) } }
      if (route === "/agent/transfer") {
        const id = "transfer-0123456789abcdef"
        const toKey = keys.get(me)!
        const check = matchCheck(toKey, id)
        transfers.set(id, { from: String(p.from), to: me, check })
        await computers.get(String(p.from))!.serve({ id, to: me, toLabel: me, toKey, kinds: p.kinds as never, secrets: p.secrets === true, check })
        return { status: 200, json: { id, check, fromLabel: p.from } }
      }
      if (route === "/agent/transfer-push") {
        const to = String(p.to)
        if (!pairs.has([me, to].sort().join("|"))) return { status: 403, json: { error: "These two computers are not kept in step." } }
        const id = `push-${String(++pushes).padStart(20, "0")}`
        const toKey = keys.get(to)!
        transfers.set(id, { from: me, to, check: matchCheck(toKey, id), pushed: true })
        return { status: 200, json: { id, toKey, toLabel: to, check: matchCheck(toKey, id) } }
      }
      if (route === "/agent/transfer-ready") {
        const t = transfers.get(String(p.id))!
        if (p.refused) return { status: 200, json: { ok: true } }
        await computers.get(t.to)!.collect({ id: String(p.id), set: p.set as "a" | "s", eph: String(p.eph), parts: Number(p.parts), fromLabel: t.from, check: t.check, ...(t.pushed ? { from: t.from } : {}) })
        return { status: 200, json: { ok: true } }
      }
      return { status: 404, json: {} }
    },
  })
  return { box, kept, computers, forComputer, pairs, pushed: () => pushes }
}

const records: Array<{ event: string; input: unknown }> = []
function computer(cnw: ReturnType<typeof fakeCnw>, name: string, dirs: MoveDirs, ask?: (channel: string) => string, inStep?: { s?: InStepService }) {
  const seal = async (b: Buffer) => Buffer.concat([Buffer.from(`${name}:`), b])
  const open = async (b: Buffer) => b.subarray(b.indexOf(":") + 1)
  const c = cnw.forComputer(name) as never as ConstructorParameters<typeof TransferService>[0]["cnw"]
  const audit = { record: async (r: { event: string; input: unknown }) => void records.push(r) } as never
  const move = new MoveService({ dirs, cnw: c as never, seal, open, audit, log: () => undefined, name, gh: { token: async () => "gho_token", login: async () => undefined } })
  const t = new TransferService({
    dataDir: dirs.data,
    move,
    cnw: c,
    seal,
    open,
    ...(ask ? { ask: async () => ({ outcome: "allow", channel: ask("") }) } : {}),
    audit,
    log: () => undefined,
    name,
    ...(inStep ? { received: (peer: string, files: Array<{ area: string; rel: string }>) => inStep.s!.received(peer, files as never, (x) => move.readHere(x)) } : {}),
    readRules: () => {
      try {
        return fs.readFileSync(path.join(dirs.rules, "rules.user.yaml"), "utf8")
      } catch {
        return undefined
      }
    },
  })
  cnw.computers.set(name, t)
  if (inStep)
    inStep.s = new InStepService({
      dataDir: dirs.data,
      move,
      pairs: async () => [...cnw.pairs].filter((p) => p.split("|").includes(name)).map((p) => ({ peer: p.split("|").find((x) => x !== name)!, label: "the other", kinds: ["settings", "prompts", "memory", "sessions"] })),
      push: (peer, b) => t.push(peer, b),
      log: () => undefined,
    })
  return t
}

function oldLaptop(): MoveDirs {
  const d = dirsIn("old")
  put(path.join(d.data, "config.json"), JSON.stringify({ digestTime: "08:00", projectsFolder: "C:\\old\\projects" }))
  put(path.join(d.data, "prompts.json"), JSON.stringify([{ id: "p1", title: "Review", text: "Review this" }]))
  put(path.join(d.data, "open-sessions.json"), JSON.stringify({ version: 1, sessions: [{ id: "s1", cwd: path.join(base, "old", "shop"), sdkSessionId: "0123abcd-0123-4567-89ab-0123456789ab" }] }))
  put(path.join(d.claude, claudeProjectName(path.join(base, "old", "shop")), "0123abcd-0123-4567-89ab-0123456789ab.jsonl"), "{}\n")
  put(path.join(d.data, "mcp-servers.json"), JSON.stringify({ servers: [{ name: "ha" }] }))
  put(path.join(d.data, "mcp-servers", "ha", "run.cmd"), "ssh pve ha")
  put(path.join(d.skills!, "deploy", "SKILL.md"), "# Deploy")
  put(path.join(d.data, "slack.sealed"), "old:xoxb-slack")
  put(path.join(d.claude, "..", ".credentials.json"), '{"claudeAiOauth":{"accessToken":"sk-ant-oat-SECRET"}}')
  return d
}

describe("sealed to the receiving computer's key (ADR 0090)", () => {
  it("opens only with that computer's private key, and both show the same check", () => {
    const to = newEncKey()
    const other = newEncKey()
    const b: MoveBundle = { v: 1, from: "a", at: "x", files: [{ area: "data", rel: "prompts.json", b64: "e30=" }], sessions: [], secrets: [], skipped: [] }
    const s = sealTo(to.publicKey, "transfer-0123456789abcdef-a", b)
    expect(openFrom(to.privateDer, s.eph, "transfer-0123456789abcdef-a", s.parts)?.files[0]?.rel).toBe("prompts.json")
    expect(openFrom(other.privateDer, s.eph, "transfer-0123456789abcdef-a", s.parts)).toBeUndefined()
    expect(openFrom(to.privateDer, s.eph, "transfer-other-id-0000000-a", s.parts)).toBeUndefined()
    expect(matchCheck(to.publicKey, "t1")).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
    expect(matchCheck(to.publicKey, "t1")).toBe(matchCheck(to.publicKey, "t1"))
    expect(matchCheck(other.publicKey, "t1")).not.toBe(matchCheck(to.publicKey, "t1"))
  })

  it("lets only settings that cannot loosen safety apply by themselves; this computer's own keys stay", () => {
    expect(settingsLoosen({ digestTime: "08:00" }, { digestTime: "09:00" })).toEqual([])
    expect(settingsLoosen({ remoteStart: false }, { remoteStart: true })).toEqual(["remoteStart"])
    expect(settingsLoosen({ push: {} }, { push: { ntfy: { topic: "x" } } })).toEqual(["push"])
    expect(settingsLoosen({ projectsFolder: "C:\\a" }, { projectsFolder: "C:\\b" })).toEqual([])
  })
})

describe("bringing in from another computer (ADR 0090)", () => {
  it("brings in what was asked: what cannot add capability applies, MCP servers and skills wait, no secret without asking", async () => {
    const cnw = fakeCnw()
    computer(cnw, "old", oldLaptop())
    const nd = dirsIn("new")
    put(path.join(nd.data, "config.json"), JSON.stringify({ digestTime: "07:00", projectsFolder: "D:\\new\\projects" }))
    const fresh = computer(cnw, "new", nd)
    const { check } = await fresh.request({ from: "old", kinds: ["settings", "prompts", "sessions", "mcp", "skills"], secrets: false })
    expect(check).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
    await new Promise((r) => setTimeout(r, 50))
    // What CNW kept is ciphertext.
    for (const plain of ["Review this", "xoxb-slack", "ssh pve ha", "# Deploy"]) expect(cnw.kept.join(""), plain).not.toContain(plain)
    // Prompts and the conversation are here; settings and the session list wait for the next start, merged.
    expect(fs.readFileSync(path.join(nd.data, "prompts.json"), "utf8")).toContain("Review this")
    expect(fs.existsSync(path.join(nd.claude, claudeProjectName(path.join(base, "old", "shop")), "0123abcd-0123-4567-89ab-0123456789ab.jsonl"))).toBe(true)
    applyStagedMove(nd, () => undefined)
    const cfg = JSON.parse(fs.readFileSync(path.join(nd.data, "config.json"), "utf8"))
    expect(cfg).toMatchObject({ digestTime: "08:00", projectsFolder: "D:\\new\\projects" })
    // MCP servers and skills wait for you.
    expect(fs.existsSync(path.join(nd.data, "mcp-servers.json"))).toBe(false)
    expect(fs.existsSync(path.join(nd.skills!, "deploy", "SKILL.md"))).toBe(false)
    const waiting = await fresh.proposals()
    expect(waiting[0]!.items.map((i) => i.kind).sort()).toEqual(["mcp", "skills"])
    await fresh.accept(waiting[0]!.id)
    expect(fs.existsSync(path.join(nd.skills!, "deploy", "SKILL.md"))).toBe(true)
    applyStagedMove(nd, () => undefined)
    expect(fs.existsSync(path.join(nd.data, "mcp-servers", "ha", "run.cmd"))).toBe(true)
    expect(await fresh.proposals()).toEqual([])
    // No secret was asked for, so none came.
    expect(fs.existsSync(path.join(nd.data, "slack.sealed"))).toBe(false)
  })

  it("holds settings that could loosen safety, or rules that could allow more, for you; safe ones and tightening rules apply", () => {
    const cnw = fakeCnw()
    const nd = dirsIn("new")
    put(path.join(nd.data, "config.json"), JSON.stringify({ remoteStart: false, digestTime: "07:00" }))
    put(path.join(nd.rules, "rules.user.yaml"), "version: 1\n")
    const t = computer(cnw, "new", nd)
    const file = (area: "data" | "rules", rel: string, text: string) => ({ area, rel, b64: Buffer.from(text).toString("base64") })
    const b = (files: ReturnType<typeof file>[]): MoveBundle => ({ v: 1, from: "old", at: "x", files, sessions: [], secrets: [], skipped: [] })
    const loosening = t.split(b([file("data", "config.json", JSON.stringify({ remoteStart: true, digestTime: "07:00" }))]))
    expect(loosening.auto).toEqual([])
    expect(loosening.proposal[0]).toMatchObject({ kind: "settings" })
    expect(loosening.proposal[0]!.what).toContain("remoteStart")
    const safe = t.split(b([file("data", "config.json", JSON.stringify({ remoteStart: false, digestTime: "09:00" }))]))
    expect(safe.auto).toHaveLength(1)
    expect(safe.proposal).toEqual([])
    const tighter = t.split(b([file("rules", "rules.user.yaml", 'version: 1\ndeny:\n  - id: no-curl\n    match: { tool: Bash, command: "curl *" }\n    reason: no\n')]))
    const allowing = t.split(b([file("rules", "rules.user.yaml", 'version: 1\nallow:\n  - id: any-curl\n    match: { tool: Bash, command: "curl *" }\n    reason: yes\n')]))
    expect(allowing.proposal[0]).toMatchObject({ kind: "rules" })
    expect(allowing.auto).toEqual([])
    // A rules file that only adds a deny applies by itself, when it is a valid rules file here.
    expect(tighter.auto.length + tighter.proposal.length).toBe(1)
  })

  it("sends secrets only after an Allow on the source's desktop or passkey phone, never from a code; never the Claude sign-in", async () => {
    for (const [channel, comes] of [["desktop", true], ["phone", true], ["ntfy", false], ["slack", false]] as const) {
      fs.rmSync(path.join(base, "old"), { recursive: true, force: true })
      fs.rmSync(path.join(base, "new"), { recursive: true, force: true })
      const cnw = fakeCnw()
      computer(cnw, "old", oldLaptop(), () => channel)
      const nd = dirsIn("new")
      const fresh = computer(cnw, "new", nd)
      await fresh.request({ from: "old", kinds: [], secrets: true })
      await new Promise((r) => setTimeout(r, 80))
      applyStagedMove(nd, () => undefined)
      const here = fs.existsSync(path.join(nd.data, "slack.sealed")) ? fs.readFileSync(path.join(nd.data, "slack.sealed"), "utf8") : undefined
      expect(here, channel).toBe(comes ? "new:xoxb-slack" : undefined)
      expect(cnw.kept.join(""), channel).not.toContain("sk-ant-oat-SECRET")
    }
    // No ask at all (no approval card possible): never sent.
    fs.rmSync(path.join(base, "old"), { recursive: true, force: true })
    fs.rmSync(path.join(base, "new"), { recursive: true, force: true })
    const cnw = fakeCnw()
    computer(cnw, "old", oldLaptop())
    const nd = dirsIn("new")
    await computer(cnw, "new", nd).request({ from: "old", kinds: [], secrets: true })
    await new Promise((r) => setTimeout(r, 50))
    applyStagedMove(nd, () => undefined)
    expect(fs.existsSync(path.join(nd.data, "slack.sealed"))).toBe(false)
  })

  it("serves and collects only when Neighbourhood Watch asks; asks, lists and accepts only at the desk", async () => {
    const cnw = fakeCnw()
    const t = computer(cnw, "x", dirsIn("x"))
    const app = Fastify()
    registerTransferRoutes(app, t, () => undefined)
    const via = { [VIA_HEADER]: JSON.stringify({ user: "Neighbourhood Watch transfer", signedIn: true }) }
    const serve = { id: "transfer-0123456789abcdef", to: "y", toLabel: "y", toKey: newEncKey().publicKey, kinds: [], secrets: false, check: "ABCDEF" }
    expect((await app.inject({ method: "POST", url: "/api/transfer/serve", payload: serve })).statusCode).toBe(403)
    expect((await app.inject({ method: "POST", url: "/api/transfer/collect", payload: { id: serve.id, set: "a", eph: "x", parts: 1, fromLabel: "y", check: "ABCDEF" } })).statusCode).toBe(403)
    for (const [method, url, payload] of [["POST", "/api/transfer/request", { from: "y", kinds: ["prompts"], secrets: true }], ["GET", "/api/transfer", undefined], ["POST", "/api/transfer/proposals/a/accept", {}]] as const)
      expect((await app.inject({ method, url, headers: via, ...(payload ? { payload } : {}) })).statusCode, url).toBe(403)
    await app.close()
  })
})

describe("keeping two in step (ADR 0090, second step)", () => {
  it("sends only what changed, never the open-session list or secrets, and does not send back what it took in", async () => {
    const cnw = fakeCnw()
    const od = oldLaptop()
    const nd = dirsIn("new")
    put(path.join(nd.data, "config.json"), JSON.stringify({ digestTime: "07:00", projectsFolder: "D:\new\projects" }))
    const a: { s?: InStepService } = {}
    const b: { s?: InStepService } = {}
    const oldT = computer(cnw, "old", od, undefined, a)
    const newT = computer(cnw, "new", nd, undefined, b)
    await oldT.ensureKey()
    await newT.ensureKey()
    // Not a pair yet: nothing goes.
    await a.s!.tick()
    expect(cnw.pushed()).toBe(0)
    cnw.pairs.add("new|old")
    await a.s!.tick()
    await new Promise((r) => setTimeout(r, 50))
    expect(cnw.pushed()).toBe(1)
    expect(fs.readFileSync(path.join(nd.data, "prompts.json"), "utf8")).toContain("Review this")
    // Never which sessions are open (a session is never run on both), never a secret, never the Claude sign-in.
    expect(fs.existsSync(path.join(nd.data, "open-sessions.json"))).toBe(false)
    expect(fs.existsSync(path.join(nd.data, "move-incoming", "data", "open-sessions.json"))).toBe(false)
    expect(fs.existsSync(path.join(nd.data, "slack.sealed"))).toBe(false)
    expect(fs.existsSync(path.join(nd.claude, "..", ".credentials.json"))).toBe(false)
    // Nothing changed: nothing more goes either way; what the new one took in is not sent back.
    await a.s!.tick()
    await b.s!.tick()
    await new Promise((r) => setTimeout(r, 50))
    const afterQuiet = cnw.pushed()
    // The new one may send only its own settings (it had different ones); never the prompts it took in.
    expect(afterQuiet).toBeLessThanOrEqual(2)
    await a.s!.tick()
    await b.s!.tick()
    expect(cnw.pushed()).toBe(afterQuiet)
    // A change on the new one goes to the old one, that file only.
    put(path.join(nd.data, "prompts.json"), JSON.stringify([{ id: "p2", title: "Ship", text: "Ship it" }]))
    await b.s!.tick()
    await new Promise((r) => setTimeout(r, 50))
    expect(cnw.pushed()).toBe(afterQuiet + 1)
    expect(fs.readFileSync(path.join(od.data, "prompts.json"), "utf8")).toContain("Ship it")
    await a.s!.tick()
    expect(cnw.pushed()).toBe(afterQuiet + 1)
  })

  it("does not count this computer's own settings (its folders) as a change", () => {
    const f = (c: object) => fingerprint({ area: "data", rel: "config.json", b64: Buffer.from(JSON.stringify(c)).toString("base64") })
    expect(f({ digestTime: "08:00", projectsFolder: "C:\a" })).toBe(f({ projectsFolder: "D:\b", digestTime: "08:00" }))
    expect(f({ digestTime: "08:00" })).not.toBe(f({ digestTime: "09:00" }))
  })
})
