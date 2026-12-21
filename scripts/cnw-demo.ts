// A local Neighbourhood Watch with sample data, for the documentation's pictures: two stand-in computers that sign
// their challenge and answer /api/state with sessions and waiting requests, an owner alex@example.com, and an
// invited approver. 127.0.0.1:47932 only, its own data folder. Prints READY when it is up.
// Usage: node node_modules/tsx/dist/cli.mjs scripts/cnw-demo.ts (sign in as alex@example.com, "a long password for
// the pictures"). The documentation's CNW pictures (docs/images/cnw-*.png) were taken from it.
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createCnw } from "../apps/cnw/src/server.js"

const port = 47932
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-demo-"))
process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }))
const lines: string[] = []
const { app, hub } = await createCnw({ dataDir: dir, publicUrl: `http://127.0.0.1:${port}`, log: (l) => void lines.push(l), webDir: path.join(dir, "none") })
await app.listen({ host: "127.0.0.1", port })
const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
const PW = "a long password for the pictures"
const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "alex@example.com", password: PW } })
const headers = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
const pending = (id: string, session: string, project: string, tool: string, input: unknown, risk: number, rule: string, reason: string, min: number) => ({
  request: { id, kind: "permission", sessionId: session, toolName: tool, input, project, verdict: { risk, ruleId: rule, reason }, createdAt: ago(min) },
  hardDeadline: new Date(Date.now() + 25 * 60_000).toISOString(),
})
const machine = { commitPercent: 41, memoryPoint: 90, physAvailMb: 18_400, physTotalMb: 32_768, power: "mains", diskFreeMb: 212_000, approverP90Ms: 180, at: new Date().toISOString() }
const COMPUTERS = [
  {
    label: "Studio desktop",
    state: {
      sessions: [
        { id: "s1", title: "Checkout page", project: "shop-web", state: "waiting", activeAt: ago(3), createdAt: ago(80), contextPct: 46, prs: [{ number: 128, url: "https://github.com/example/shop-web/pull/128" }] },
        { id: "s2", title: "Payment retries", project: "payments-api", state: "running", activeAt: ago(1), createdAt: ago(50), contextPct: 22 },
        { id: "s3", title: "Docs pass", project: "shop-web", state: "idle", activeAt: ago(30), createdAt: ago(120) },
      ],
      pending: [
        pending("r1", "s1", "shop-web", "Bash", { command: "git push origin feature/checkout" }, 62, "git-push", "Sends your commits to GitHub.", 3),
        pending("r2", "s2", "payments-api", "Bash", { command: "npm install stripe@18.2.0" }, 72, "dependency-new", "Adds stripe, which this project does not use yet.", 1),
      ],
      health: { killSwitch: { engaged: false }, machine },
    },
  },
  {
    label: "Laptop",
    state: {
      sessions: [{ id: "t1", title: "Migration rehearsal", project: "warehouse-db", state: "waiting", activeAt: ago(6), createdAt: ago(40), contextPct: 63 }],
      pending: [pending("r3", "t1", "warehouse-db", "Bash", { command: "psql -f migrations/0042_drop_legacy.sql" }, 88, "db-destructive", "Drops tables in a database.", 6)],
      health: { killSwitch: { engaged: false }, machine: { ...machine, power: "battery" } },
    },
  },
]
for (const c of COMPUTERS) {
  const made = await app.inject({ method: "POST", url: "/api/computers/code", headers, payload: { label: c.label } })
  const keys = crypto.generateKeyPairSync("ed25519")
  const paired = await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label: c.label } })
  const id = paired.json().computer as string
  const sock = {
    send: (d: string) => {
      const m = JSON.parse(d) as Record<string, unknown>
      if (m.type === "challenge")
        queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: id, protocol: 2, version: "2.0.939", signature: crypto.sign(null, Buffer.from(m.challenge as string), keys.privateKey).toString("base64url") })))
      if (m.type === "http") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "http_reply", id: m.id, status: 200, contentType: "application/json", body: Buffer.from(JSON.stringify(c.state)).toString("base64") })))
    },
    close: () => undefined,
  }
  hub.agentOpened(sock)
}
// An approver who has joined, and an invite not yet used.
for (const [email, role, join] of [["sam@example.com", "approver", true], ["jo@example.com", "viewer", false]] as const) {
  const inv = await app.inject({ method: "POST", url: "/api/people/invite", headers, payload: { email, role } })
  if (join) await app.inject({ method: "POST", url: "/api/invite/accept", payload: { token: new URL(inv.json().link as string).hash.replace("#invite=", ""), password: PW } })
}
process.stdout.write(`READY http://127.0.0.1:${port} alex@example.com\n`)
