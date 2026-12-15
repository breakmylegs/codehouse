// ADR 0089 (owner, 15 Dec): moving Codehouse to another computer through Neighbourhood Watch. A one-time code; the move
// sealed end to end in parts; a fixed list of what may move; secrets only when ticked on both desktops; never the Claude
// sign-in; on the new computer, files staged and put in place at the next start; at the desktop only.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify from "fastify"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { allowedPath, claudeProjectName, moveKeys, newMoveCode, normaliseCode, openBundle, sealBundle, type MoveBundle } from "../src/move/move-core.js"
import { applyStagedMove, MoveService, STAGE_DIR, type MoveDirs } from "../src/move/move-service.js"
import { registerMoveRoutes } from "../src/move/move-routes.js"
import { VIA_HEADER } from "../src/remote-context.js"

let base: string
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), "codeh-move-"))
})
afterEach(() => fs.rmSync(base, { recursive: true, force: true }))

const dirsIn = (name: string): MoveDirs => {
  const d = { data: path.join(base, name, "data"), rules: path.join(base, name, "policy"), overlay: path.join(base, name, "policy", "projects"), packs: path.join(base, name, "data", "rule-packs"), claude: path.join(base, name, "claude", "projects"), ssh: path.join(base, name, "ssh") }
  for (const p of Object.values(d)) fs.mkdirSync(p, { recursive: true })
  return d
}
const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

/** A stand-in for CNW's move box: parts by id, as the real one keeps them. */
function fakeCnw() {
  const box = new Map<string, { of: number; parts: string[] }>()
  const calls: string[] = []
  return {
    box,
    calls,
    move: async (op: "put" | "get" | "delete", id: string, part: number, extra: { blob?: string; of?: number } = {}) => {
      calls.push(`${op}:${part}`)
      if (op === "put") {
        const m = part === 0 ? { of: extra.of!, parts: [] as string[] } : box.get(id)!
        m.parts[part] = extra.blob!
        box.set(id, m)
        return { status: 200, json: { ok: true } }
      }
      if (op === "delete") {
        box.delete(id)
        return { status: 200, json: { ok: true } }
      }
      const m = box.get(id)
      if (!m || m.parts[part] === undefined) return { status: 404, json: { error: "No such move." } }
      return { status: 200, json: { blob: m.parts[part], of: m.of } }
    },
  }
}

const records: Array<{ event: string; input: unknown }> = []
const service = (dirs: MoveDirs, cnw: ReturnType<typeof fakeCnw>, name: string, gh?: { token: () => Promise<string | undefined>; login: (t: string) => Promise<void> }) =>
  new MoveService({
    dirs,
    cnw,
    // Each computer "seals" its own way, so a secret sealed on one is visibly sealed again on the other.
    seal: async (b) => Buffer.concat([Buffer.from(`${name}:`), b]),
    open: async (b) => b.subarray(b.indexOf(":") + 1),
    ...(gh ? { gh } : {}),
    audit: { record: async (r: { event: string; input: unknown }) => void records.push(r) } as never,
    log: () => undefined,
    name,
  })

describe("the move code, the key and the sealed parts (ADR 0089)", () => {
  it("is 100 random bits in five groups, typed back in any case with or without dashes; anything else refused", () => {
    const code = newMoveCode()
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){4}$/)
    expect(newMoveCode()).not.toBe(code)
    expect(normaliseCode(code.toLowerCase().replace(/-/g, " "))).toBe(code.replace(/-/g, ""))
    for (const bad of ["", "ABCD", code + "A", code.replace(/^./, "0"), code.replace(/^./, "I")]) expect(normaliseCode(bad), bad).toBeUndefined()
    const a = moveKeys(normaliseCode(code)!)
    expect(moveKeys(normaliseCode(code)!)).toEqual(a)
    // The id CNW sees is not the key, nor any part of it.
    expect(Buffer.from(a.id).includes(a.key)).toBe(false)
    expect(a.key.toString("base64url")).not.toContain(a.id)
  })

  it("opens only with the right code, whole and in order", () => {
    const b: MoveBundle = { v: 1, from: "old", at: "2026-12-15T10:00:00Z", files: [{ area: "data", rel: "config.json", b64: Buffer.from("x".repeat(700_000)).toString("base64") }], sessions: [], secrets: [], skipped: [] }
    const { key, id } = moveKeys("ABCDEFGHJKLMNPQRSTUV")
    const parts = sealBundle(key, id, b)
    expect(parts.length).toBeGreaterThan(1)
    expect(openBundle(key, id, parts)?.files[0]?.rel).toBe("config.json")
    expect(openBundle(moveKeys("ABCDEFGHJKLMNPQRSTUW").key, id, parts)).toBeUndefined()
    expect(openBundle(key, id, [...parts].reverse())).toBeUndefined()
    expect(openBundle(key, id, parts.slice(0, -1))).toBeUndefined()
    expect(openBundle(key, "another-move-id-12345", parts)).toBeUndefined()
  })
})

describe("what may move, and where it may land (ADR 0089)", () => {
  it("takes only what is on the list, and never the Claude sign-in or this computer's identity", () => {
    for (const ok of [["data", "config.json"], ["data", "mcp-servers/ha/run.sh"], ["data", "memory/notes.md"], ["rules", "rules.user.yaml"], ["claude", "C--dev-shop/0123abcd-0123-4567-89ab-0123456789ab.jsonl"], ["claude", "C--dev-shop/memory/MEMORY.md"], ["ssh", "id_ed25519"]] as const)
      expect(allowedPath(ok[0], ok[1]), ok.join("/")).toBe(true)
    for (const no of [["data", "../config.json"], ["data", "/etc/passwd"], ["data", "C:/x"], ["data", "a\\b.json"], ["data", "audit/audit-2026-12.jsonl"], ["data", "host.log"], ["data", "slack.sealed"], ["data", "neighbourhood-watch.key"], ["data", "machine-id"], ["data", "anchor-key.sealed"], ["claude", ".credentials.json"], ["claude", "x/.credentials.json"], ["claude", "C--dev-shop/memory/../../.credentials.json"], ["ssh", "../.claude/.credentials.json"], ["ssh", "credentials.json"], ["data", "memory/oauth-token.json"]] as const)
      expect(allowedPath(no[0], no[1]), no.join("/")).toBe(false)
    expect(claudeProjectName("C:\\dev\\gatehouse")).toBe("C--dev-gatehouse")
  })
})

describe("moving from one computer to another (ADR 0089)", () => {
  function oldComputer() {
    const d = dirsIn("old")
    put(path.join(d.data, "config.json"), JSON.stringify({ expectedOrg: "Org" }))
    put(path.join(d.data, "open-sessions.json"), JSON.stringify({ version: 1, sessions: [{ id: "s1", cwd: path.join(base, "old", "shop"), sdkSessionId: "0123abcd-0123-4567-89ab-0123456789ab", running: false }] }))
    put(path.join(d.data, "sessions.json"), JSON.stringify({ version: 1, sessions: { "0123abcd-0123-4567-89ab-0123456789ab": { title: "Shop checkout" } } }))
    put(path.join(d.data, "handovers.json"), JSON.stringify({ folders: { [path.join(base, "old", "shop")]: [{ at: "2026-12-15T09:00:00Z", state: "The basket works; payment next.", next: ["Wire the payment"] }] } }))
    put(path.join(d.data, "mcp-servers.json"), JSON.stringify({ servers: [{ name: "ha" }] }))
    put(path.join(d.data, "mcp-servers", "ha", "run.cmd"), "ssh pve ha-mcp-stdio")
    put(path.join(d.data, "slack.sealed"), "old:xoxb-slack-token")
    put(path.join(d.data, "neighbourhood-watch.key"), "PAIRING KEY")
    put(path.join(d.data, "machine-id"), "OLD-MACHINE")
    put(path.join(d.data, "host.log"), "log lines")
    put(path.join(d.rules, "rules.user.yaml"), "allow: []\n")
    const project = claudeProjectName(path.join(base, "old", "shop"))
    put(path.join(d.claude, project, "0123abcd-0123-4567-89ab-0123456789ab.jsonl"), JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Payment is next." }] } }) + "\n")
    put(path.join(d.claude, project, "memory", "MEMORY.md"), "- a note")
    // The Claude sign-in, beside the projects folder as Claude Code keeps it: never taken.
    put(path.join(d.claude, "..", ".credentials.json"), '{"claudeAiOauth":{"accessToken":"sk-ant-oat-SECRET"}}')
    put(path.join(d.ssh, "config"), "Host pve\n  IdentityFile ~/.ssh/lab_key\n")
    put(path.join(d.ssh, "lab_key"), "PRIVATE KEY")
    return d
  }

  it("without secrets: settings, MCP servers and sessions with their conversation, memory and brief; no secret, no identity", async () => {
    const d = oldComputer()
    const b = await service(d, fakeCnw(), "old").collect({ secrets: false })
    const names = b.files.map((f) => `${f.area}/${f.rel}`)
    expect(names).toEqual(expect.arrayContaining(["data/config.json", "data/open-sessions.json", "data/mcp-servers.json", "data/mcp-servers/ha/run.cmd", "rules/rules.user.yaml"]))
    expect(names.some((n) => n.endsWith(".jsonl"))).toBe(true)
    expect(names.some((n) => n.endsWith("memory/MEMORY.md"))).toBe(true)
    for (const never of ["slack.sealed", "neighbourhood-watch.key", "machine-id", "host.log", "credentials"]) expect(names.some((n) => n.includes(never)), never).toBe(false)
    expect(b.secrets).toEqual([])
    expect(b.sessions[0]).toMatchObject({ title: "Shop checkout" })
    expect(b.sessions[0]!.brief).toContain("payment next")
    expect(b.sessions[0]!.brief).toContain("Payment is next.")
    expect(JSON.stringify(b)).not.toContain("sk-ant-oat-SECRET")
  })

  it("with secrets: Codehouse's own, the GitHub sign-in and the SSH keys a built MCP server uses; still never the Claude sign-in", async () => {
    const d = oldComputer()
    const b = await service(d, fakeCnw(), "old", { token: async () => "gho_github", login: async () => undefined }).collect({ secrets: true })
    expect(b.secrets.map((s) => s.name).sort()).toEqual(["GitHub command line sign-in", "SSH config", "SSH lab_key", "slack"].sort())
    expect(Buffer.from(b.secrets.find((s) => s.name === "slack")!.b64, "base64").toString()).toBe("xoxb-slack-token")
    expect(JSON.stringify(b)).not.toContain("sk-ant-oat-SECRET")
    expect(JSON.stringify(b)).not.toContain(Buffer.from("sk-ant-oat-SECRET").toString("base64"))
  })

  it("end to end: sent, collected with the code, applied with only the ticked secrets, put in place at the next start", async () => {
    const cnw = fakeCnw()
    const old = oldComputer()
    const sent = await service(old, cnw, "old", { token: async () => "gho_github", login: async () => undefined }).send({ secrets: true })
    expect(cnw.box.size).toBe(1)
    // What CNW keeps says nothing of what is in it.
    const kept = JSON.stringify([...cnw.box.values()])
    for (const plain of ["xoxb-slack-token", "Shop checkout", "PRIVATE KEY", "gho_github"]) expect(kept, plain).not.toContain(plain)

    const fresh = dirsIn("new")
    put(path.join(fresh.data, "config.json"), JSON.stringify({ expectedOrg: "Fresh" }))
    const logins: string[] = []
    const svc = service(fresh, cnw, "new", { token: async () => undefined, login: async (t) => void logins.push(t) })
    await expect(svc.receive("WRNG-WRNG-WRNG-WRNG-WRNG")).rejects.toThrow(/No move with that code/)
    const summary = await svc.receive(sent.code)
    expect(summary.sessions[0]).toMatchObject({ title: "Shop checkout", folderHere: false })
    expect(summary.mcpServers).toEqual(["ha"])
    expect(summary.secrets.map((s) => s.name)).toContain("slack")
    expect(JSON.stringify(summary)).not.toContain("xoxb-slack-token")

    const done = await svc.apply({ secrets: ["slack", "GitHub command line sign-in"] })
    expect(done.secrets.sort()).toEqual(["GitHub command line sign-in", "slack"])
    expect(done.sessionsWithoutFolder[0]).toContain("Shop checkout")
    expect(logins).toEqual(["gho_github"])
    // The SSH key was not ticked: not written.
    expect(fs.existsSync(path.join(fresh.ssh, "lab_key"))).toBe(false)
    // CNW's copy is deleted.
    expect(cnw.box.size).toBe(0)
    // The conversation is where Claude Code looks for it now; the rest waits for the next start.
    const project = claudeProjectName(path.join(base, "old", "shop"))
    expect(fs.existsSync(path.join(fresh.claude, project, "0123abcd-0123-4567-89ab-0123456789ab.jsonl"))).toBe(true)
    expect(JSON.parse(fs.readFileSync(path.join(fresh.data, "config.json"), "utf8")).expectedOrg).toBe("Fresh")
    expect(fs.existsSync(path.join(fresh.data, STAGE_DIR))).toBe(true)

    const n = applyStagedMove(fresh, () => undefined)
    expect(n).toBeGreaterThan(3)
    expect(JSON.parse(fs.readFileSync(path.join(fresh.data, "config.json"), "utf8")).expectedOrg).toBe("Org")
    expect(JSON.parse(fs.readFileSync(path.join(fresh.data, "config.json.before-move"), "utf8")).expectedOrg).toBe("Fresh")
    expect(fs.readFileSync(path.join(fresh.rules, "rules.user.yaml"), "utf8")).toBe("allow: []\n")
    expect(fs.existsSync(path.join(fresh.data, "mcp-servers", "ha", "run.cmd"))).toBe(true)
    // Sealed again by this computer, not copied as the other sealed it.
    expect(fs.readFileSync(path.join(fresh.data, "slack.sealed"), "utf8")).toBe("new:xoxb-slack-token")
    expect(fs.existsSync(path.join(fresh.data, STAGE_DIR))).toBe(false)
    // Audited by name, never by value.
    const said = JSON.stringify(records)
    expect(said).toContain("move_sent")
    expect(said).toContain("move_applied")
    for (const v of ["xoxb-slack-token", "gho_github", "PRIVATE KEY"]) expect(said, v).not.toContain(v)
  })

  it("puts nothing in place from a staged file that is not on the list", () => {
    const d = dirsIn("x")
    put(path.join(d.data, STAGE_DIR, "data", "audit", "audit-2026-12.jsonl"), "forged")
    put(path.join(d.data, STAGE_DIR, "secret", "neighbourhood-watch.key"), "forged")
    put(path.join(d.data, STAGE_DIR, "data", "config.json"), "{}")
    const logged: string[] = []
    expect(applyStagedMove(d, (l) => void logged.push(l))).toBe(1)
    expect(fs.existsSync(path.join(d.data, "audit"))).toBe(false)
    expect(fs.existsSync(path.join(d.data, "neighbourhood-watch.key"))).toBe(false)
    expect(logged.join("\n")).toContain("not a place a move may write")
  })

  it("is sent, received and applied at the computer only, never through Neighbourhood Watch", async () => {
    const app = Fastify()
    registerMoveRoutes(app, service(dirsIn("r"), fakeCnw(), "r"))
    const via = { [VIA_HEADER]: JSON.stringify({ user: "ana", signedIn: true }) }
    for (const [method, url, payload] of [["POST", "/api/move/send", { secrets: true }], ["POST", "/api/move/receive", { code: "ABCD" }], ["POST", "/api/move/apply", { secrets: [] }], ["GET", "/api/move", undefined]] as const) {
      const r = await app.inject({ method, url, headers: via, ...(payload ? { payload } : {}) })
      expect(r.statusCode, url).toBe(403)
    }
    expect((await app.inject({ method: "GET", url: "/api/move" })).statusCode).toBe(200)
    await app.close()
  })
})
