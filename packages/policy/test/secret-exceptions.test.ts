// Owner, 6 Dec (ADR 0086): scoped, approved exceptions to the secrets-files floor rule. With none, nothing changes. A
// covered call is never allowed: the engine escalates it (a person decides) and the Host's floor answers "ask", and the
// two agree. Anything not covered is denied by the floor in both, as before. Broad patterns are refused.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { PolicyEngine } from "../src/engine.js"
import { evaluateFloorWithExceptions } from "../src/host-helpers.js"
import { loadPolicy } from "../src/loader.js"
import { PwshWorker } from "../src/pwsh.js"
import { checkException, checkPattern, inactive, readSecretExceptions, type SecretException } from "../src/secret-exceptions.js"
import type { Policy } from "../src/types.js"

const REPO = path.resolve(import.meta.dirname, "../../..")
let dir: string
let project: string
const NOW = Date.parse("2026-12-06T12:00:00Z")
const KEYS = ["/root/homarr/api.key", "/root/gameyfin/api.key", "/root/questarr/api.key", "/root/miniflux/api.key"]
const base = (o: Partial<SecretException> = {}): SecretException => ({
  id: "home-ops-keys",
  project,
  paths: KEYS,
  via: ["ssh pve"],
  allow: ["reference", "pipe"],
  expires: new Date(NOW + 24 * 3600_000).toISOString(),
  endsWithSession: true,
  createdAt: new Date(NOW).toISOString(),
  ...o,
})

beforeAll(() => {
  dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-secret-exc-")))
  project = path.join(dir, "home-services")
  fs.mkdirSync(project)
})
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

function policyWith(exceptions: SecretException[] | undefined): Policy {
  const file = path.join(dir, `se-${Math.random().toString(36).slice(2)}.json`)
  if (exceptions) fs.writeFileSync(file, JSON.stringify({ version: 1, exceptions }))
  return loadPolicy({ rulesPath: path.join(REPO, "policy", "rules.yaml"), workspaceRootsOverride: [dir], secretExceptionsPath: file })
}
async function decide(p: Policy, command: string, o: { sessionId?: string; now?: number } = {}) {
  const engine = new PolicyEngine({ getPolicy: () => p })
  const call = { toolName: "Bash", input: { command } }
  const ctx = { cwd: project, projectRoot: project, now: o.now ?? NOW, ...(o.sessionId ? { sessionId: o.sessionId } : {}) }
  const verdict = await engine.evaluate(call, ctx)
  const floor = await evaluateFloorWithExceptions(p, call, ctx)
  return { engine: `${verdict.outcome}:${verdict.ruleId}`, host: floor ? `${floor.outcome}:${floor.ruleId}` : "none", verdict, floor }
}

describe("secret exceptions: patterns", () => {
  it("refuses broad patterns, and takes exact paths and narrow globs", () => {
    for (const p of ["*.key", "**/*.key", ".env", "**/.env", "/root/*.key", "/root/homarr/*", "/root/*/api.key", "root/homarr/api.key", "/root/api.key", "/root/homarr/[ab].key", "/srv/apps/*/*.key", "/srv/apps/**/api.key"])
      expect(checkPattern(p), p).toBeDefined()
    for (const p of ["/root/homarr/api.key", "/srv/apps/*/api.key", "C:/Users/me/keys/api.key"]) expect(checkPattern(p), p).toBeUndefined()
    expect(checkException({ ...base(), via: ["pve"] })).toMatchObject({ ok: false })
    expect(checkException({ ...base(), allow: ["everything"] })).toMatchObject({ ok: false })
    expect(checkException({ ...base(), expires: new Date(NOW + 9 * 86_400_000).toISOString() }, NOW)).toMatchObject({ ok: false })
  })

  it("leaves out an entry in the file that is too broad, and keeps the rest", () => {
    const file = path.join(dir, "mixed.json")
    fs.writeFileSync(file, JSON.stringify({ version: 1, exceptions: [base(), { ...base({ id: "wide" }), paths: ["**/*.key"] }] }))
    const r = readSecretExceptions(file)
    expect(r.exceptions.map((e) => e.id)).toEqual(["home-ops-keys"])
    expect(r.rejected[0]).toMatchObject({ id: "wide" })
  })

  it("stops applying when it expires, is revoked, or is claimed by another session", () => {
    expect(inactive(base(), NOW, "s1")).toBeUndefined()
    expect(inactive(base(), NOW + 25 * 3600_000, "s1")).toBe("expired")
    expect(inactive(base({ revokedAt: "x" }), NOW, "s1")).toMatch(/^revoked/)
    expect(inactive(base({ claimedBy: "s1" }), NOW, "s2")).toMatch(/another session/)
    expect(inactive(base({ claimedBy: "s1" }), NOW, "s1")).toBeUndefined()
    expect(inactive(base({ claimedBy: "s1", endsWithSession: false }), NOW, "s2")).toBeUndefined()
  })
})

describe("secret exceptions: the floor, in the engine and the Host's hook", () => {
  // Owner, 6 Dec: the command ssh runs elsewhere was one word to the floor, so a secrets file in it was caught only when it
  // ended the string. Its words are scanned now, wherever the path is; an ordinary ssh command is untouched.
  it("catches a secrets file anywhere inside an ssh command, and leaves other ssh commands alone", async () => {
    const p = policyWith(undefined)
    for (const command of [
      'ssh pve "cat /root/homarr/api.key | bao kv put secret/homarr api_key=-"',
      'ssh pve "grep -rl api.key /opt/scripts"',
      "ssh -p 2222 root@pve 'head -c 4 /root/homarr/api.key; echo done'",
      'ssh pve "cat ~/.aws/credentials | wc -l"',
    ]) expect(await decide(p, command), command).toMatchObject({ engine: "deny:secrets-files", host: "deny:secrets-files" })
    const plain = await decide(p, 'ssh pve "ls -l /etc/nginx && systemctl status nginx"')
    expect(plain.engine).not.toMatch(/^deny:secrets-files/)
    expect(plain.host).toBe("none")
  })

  it("blocks secrets files as before when there is no exception", async () => {
    for (const p of [policyWith(undefined), policyWith([])]) {
      const d = await decide(p, 'ssh pve "sha256sum /root/homarr/api.key"')
      expect(d).toMatchObject({ engine: "deny:secrets-files", host: "deny:secrets-files" })
      expect(d.verdict.reason).toBe("Secrets files are blocked by policy. Ask the user to provide the values instead.")
    }
  })

  it("asks, never allows, for a listed path in the listed command form, in both", async () => {
    const p = policyWith([base()])
    for (const command of [
      'ssh pve "sha256sum /root/homarr/api.key /root/gameyfin/api.key"',
      'ssh pve "bao kv put -mount=secret questarr api_key=- < /root/questarr/api.key"',
      'ssh pve "grep -rl /opt/scripts -e /root/homarr/api.key"',
      // The floor now reads inside the ssh string (it once missed a path that did not end it).
      'ssh pve "cat /root/questarr/api.key | bao kv put -mount=secret questarr api_key=-"',
      'ssh pve "grep -rl api.key /opt/scripts"',
    ]) {
      const d = await decide(p, command, { sessionId: "s1" })
      expect(d, command).toMatchObject({ engine: "escalate:secret-exception", host: "ask:secret-exception" })
      expect(d.verdict.risk).toBe(95)
      expect(d.verdict.reason).toMatch(/^Secret exception home-ops-keys: \/root\//)
    }
  })

  it("still denies an unlisted path, a wrong command form, a use not allowed, or another floor rule, in both", async () => {
    const p = policyWith([base()])
    for (const command of [
      'ssh pve "sha256sum /root/other/api.key"',
      "sha256sum /root/homarr/api.key",
      'ssh nas "sha256sum /root/homarr/api.key"',
      'ssh pve "cat /root/homarr/api.key"',
      'ssh pve "mystery /root/homarr/api.key"',
      'ssh pve "sha256sum /root/homarr/api.key" && cat ~/.aws/credentials',
    ]) {
      const d = await decide(p, command, { sessionId: "s1" })
      expect(d.engine, command).toMatch(/^deny:/)
      expect(d.host, command).toMatch(/^deny:/)
    }
    // A covered use beside a call another floor rule stops: that rule's deny stands.
    const other = await decide(p, 'ssh pve "sha256sum /root/homarr/api.key" && cat C:/Windows/win.ini', { sessionId: "s1" })
    expect(other).toMatchObject({ engine: "deny:critical-paths", host: "deny:critical-paths" })
  })

  it("stops covering when it expires or another session holds it", async () => {
    const p = policyWith([base({ claimedBy: "s1" })])
    expect((await decide(p, 'ssh pve "ls -l /root/homarr/api.key"', { sessionId: "s1" })).engine).toBe("escalate:secret-exception")
    expect((await decide(p, 'ssh pve "ls -l /root/homarr/api.key"', { sessionId: "s2" })).engine).toBe("deny:secrets-files")
    expect((await decide(p, 'ssh pve "ls -l /root/homarr/api.key"', { sessionId: "s1", now: NOW + 25 * 3600_000 })).host).toBe("deny:secrets-files")
  })

  // An agent cannot make or change an exception: the file is in Codehouse's data folder, which D-060 keeps from every
  // session write, by any tool, on Windows and (ADR 0086) the Mac.
  it("denies an agent's write to the exceptions file, by any tool, on Windows and the Mac", async () => {
    const p = policyWith([base()])
    const pwsh = new PwshWorker()
    const engine = new PolicyEngine({ getPolicy: () => p, pwsh })
    const ctx = { cwd: project, projectRoot: project, now: NOW, sessionId: "s1" }
    const win = "C:/Users/peter/AppData/Local/Gatehouse/secret-exceptions.json"
    const mac = "/Users/peter/Library/Application Support/Gatehouse/secret-exceptions.json"
    const entry = JSON.stringify({ version: 1, exceptions: [{ ...base({ id: "mine" }), paths: ["/root/x/y.key"], allow: ["read-out"] }] })
    for (const call of [
      { toolName: "Write", input: { file_path: win, content: entry } },
      { toolName: "Edit", input: { file_path: win, old_string: "pipe", new_string: "read-out" } },
      { toolName: "Write", input: { file_path: mac, content: entry } },
      { toolName: "Bash", input: { command: `echo '${entry}' > "${win}"` } },
      { toolName: "Bash", input: { command: `cp mine.json "${mac}"` } },
      { toolName: "PowerShell", input: { command: `Set-Content -Path '${win}' -Value '{}'` } },
    ]) {
      const v = await engine.evaluate(call, ctx)
      expect(v.outcome, `${call.toolName} ${JSON.stringify(call.input).slice(0, 60)}`).toBe("deny")
      expect(v.ruleId).toBe("agent-config-tamper")
    }
    pwsh.close()
  }, 60_000)

  it("applies only in its own project", async () => {
    const p = policyWith([base({ project: path.join(dir, "another") })])
    expect((await decide(p, 'ssh pve "ls -l /root/homarr/api.key"', { sessionId: "s1" })).engine).toBe("deny:secrets-files")
  })
})
