import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { parse as parseYaml, stringify as stringifyYaml } from "yaml"
import { PolicyEngine } from "../src/engine.js"
import { loadPolicy, PolicyLoadError } from "../src/loader.js"
import { PwshWorker } from "../src/pwsh.js"
import { fwd, makeEngine, makeFixture, SEED_RULES, shortNameOf, type Fixture } from "./helpers.js"

const here = path.dirname(fileURLToPath(import.meta.url))
const GOLDEN_DIR = path.join(here, "golden")

type Needs = "junction" | "short" | "env8" | "progra" | "windows" | "mac" // Mac fork: one system's own paths

interface Case {
  t?: string
  cmd?: string
  p?: string
  g?: string
  url?: string
  q?: string
  in?: Record<string, unknown>
  cwd?: string
  /** The SDK-reported source of an MCP server (`sdk`, `user`, ...). */
  src?: string
  /** The session's kind (absent: a coding session, as the engine counts one that does not say). */
  sk?: "chat" | "code"
  o?: "allow" | "deny" | "escalate"
  r?: string
  needs?: Needs
  kind?: "overlay" | "remember"
  overlay?: unknown
  overlayName?: string
  remember?: unknown
  load?: "reject"
  err?: string
  note?: string
  /** D-001: a file put in the workspace first (its path under ${WS}), for a Write compared with the file as it is. */
  file?: { path: string; content: string }
  /** D-013: files put in place first (paths under ${WS}), removed after: a package.json, a hook, a Makefile. */
  files?: Array<{ path: string; content: string }>
}

interface Loaded {
  category: string
  cases: Case[]
}

function loadCorpus(): Loaded[] {
  return fs
    .readdirSync(GOLDEN_DIR)
    .filter((f) => f.endsWith(".yaml"))
    .sort()
    .map((f) => {
      const cases = parseYaml(fs.readFileSync(path.join(GOLDEN_DIR, f), "utf8")) as Case[]
      return { category: f.replace(/\.yaml$/, ""), cases }
    })
}

const corpus = loadCorpus()

const fx: Fixture = makeFixture()
const pwsh = new PwshWorker()
let shared: ReturnType<typeof makeEngine>
let env8: string | undefined
let skipped = 0
// Mac fork: cases about one system's own paths, counted apart: they run only on that system (critical paths are
// Windows' folders on Windows and, by O-MAC-1, the Mac's own on a Mac).
let elsewhere = 0
let evaluated = 0

function subst(value: string): string {
  return value
    .replaceAll("${WSW}", fx.ws)
    .replaceAll("${WS}", fwd(fx.ws))
    .replaceAll("${OUTW}", fx.out)
    .replaceAll("${OUT}", fwd(fx.out))
    .replaceAll("${ROOT}", fwd(fx.root))
    .replaceAll("${LONG}", fx.longDir)
    .replaceAll("${SHORT}", fx.shortDir ?? "NOSHORT")
    .replaceAll("${ENV8}", env8 ?? "NOENV8")
}

function substDeep<T>(value: T): T {
  if (typeof value === "string") return subst(value) as T
  if (Array.isArray(value)) return value.map((v) => substDeep(v)) as T
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, substDeep(v)])) as T
  }
  return value
}

function inputFor(c: Case): Record<string, unknown> {
  if (c.in) return substDeep(c.in)
  switch (c.t) {
    case "Bash":
    case "PowerShell":
      return { command: subst(c.cmd ?? "") }
    case "Read":
    case "Edit":
    case "Write":
    case "MultiEdit":
      return { file_path: subst(c.p ?? "") }
    case "NotebookEdit":
      return { notebook_path: subst(c.p ?? "") }
    case "Grep":
      return { pattern: "x", ...(c.p !== undefined ? { path: subst(c.p) } : {}), ...(c.g !== undefined ? { glob: subst(c.g) } : {}) }
    case "Glob":
      return { pattern: subst(c.g ?? "*"), ...(c.p !== undefined ? { path: subst(c.p) } : {}) }
    case "WebFetch":
      return { url: subst(c.url ?? "") }
    case "WebSearch":
      return { query: c.q ?? "" }
    default:
      return {}
  }
}

function skipReason(c: Case): string | undefined {
  switch (c.needs) {
    case "junction":
      return fs.existsSync(path.join(fx.ws, "link")) ? undefined : "junction could not be created"
    case "short":
      return fx.shortDir ? undefined : "8.3 short names are disabled on this volume"
    case "env8":
      return env8 ? undefined : "no 8.3 alias for .env on this volume"
    case "progra":
      return fs.existsSync("C:/PROGRA~1") ? undefined : "8.3 alias PROGRA~1 is not available"
    default:
      return undefined
  }
}

function withTempDir<T>(fn: (dir: string) => T): T {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-golden-"))
  try {
    return fn(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

async function runCase(c: Case): Promise<{ outcome?: string; ruleId?: string; loadError?: string }> {
  const ctx = {
    cwd: c.cwd ? subst(c.cwd) : fwd(fx.ws),
    ...(c.src !== undefined ? { mcpSource: c.src } : {}),
    ...(c.sk !== undefined ? { sessionKind: c.sk } : {}),
  }
  const call = { toolName: c.t ?? "", input: inputFor(c) }
  if (c.kind === "overlay" || c.kind === "remember") {
    return withTempDir(async (dir) => {
      let overlayDir: string | undefined
      let localPath: string | undefined
      if (c.kind === "overlay") {
        overlayDir = path.join(dir, "overlays")
        fs.mkdirSync(overlayDir)
        fs.writeFileSync(path.join(overlayDir, `${c.overlayName ?? "ws"}.yaml`), stringifyYaml(substDeep(c.overlay)))
      } else {
        localPath = path.join(dir, "rules.local.yaml")
        fs.writeFileSync(localPath, stringifyYaml(substDeep(c.remember)))
      }
      try {
        const policy = loadPolicy({ rulesPath: SEED_RULES, workspaceRootsOverride: [fwd(fx.ws)], overlayDir, localPath })
        if (c.load === "reject") return { loadError: "loaded" }
        const engine = new PolicyEngine({ getPolicy: () => policy, pwsh })
        const v = await engine.evaluate(call, ctx)
        return { outcome: v.outcome, ruleId: v.ruleId }
      } catch (e) {
        if (e instanceof PolicyLoadError) return { loadError: e.message }
        throw e
      }
    })
  }
  if (c.files) {
    const made = c.files.map((f) => ({ at: subst(f.path), content: f.content }))
    for (const f of made) {
      fs.mkdirSync(path.dirname(f.at), { recursive: true })
      fs.writeFileSync(f.at, f.content)
    }
    try {
      const v = await shared.engine.evaluate(call, ctx)
      return { outcome: v.outcome, ruleId: v.ruleId }
    } finally {
      for (const f of made) fs.rmSync(f.at, { force: true })
    }
  }
  if (c.file) {
    const at = subst(c.file.path)
    fs.mkdirSync(path.dirname(at), { recursive: true })
    fs.writeFileSync(at, c.file.content)
    try {
      const v = await shared.engine.evaluate(call, ctx)
      return { outcome: v.outcome, ruleId: v.ruleId }
    } finally {
      fs.rmSync(at, { force: true })
    }
  }
  const v = await shared.engine.evaluate(call, ctx)
  return { outcome: v.outcome, ruleId: v.ruleId }
}

// D-013: PowerShell calls expand the user's profile; the golden cases must not depend on the machine's.
const realProfile = process.env.USERPROFILE

beforeAll(async () => {
  process.env.USERPROFILE = fx.root
  await pwsh.start()
  shared = makeEngine(fx, pwsh)
  env8 = shortNameOf(path.join(fx.ws, ".env"))
}, 60000)

afterAll(() => {
  process.env.USERPROFILE = realProfile
  pwsh.close()
  fx.dispose()
})

const MIN_PER_CATEGORY: Record<string, number> = {
  "01-chaining-pipes": 25,
  "02-substitution": 20,
  "03-quoting": 25,
  "04-secrets": 45,
  "05-critical-paths": 12,
  "06-windows-paths": 30,
  "07-mcp-unknown": 18,
  "08-malformed": 8,
  "09-parse-failures": 12,
  "10-shell-flags": 18,
  "11-powershell": 45,
  "12-overlays": 14,
  "13-remember": 12,
  "14-hidden-unicode": 8,
  "15-test-integrity": 40,
  "16-sealed-checks": 12,
  "17-effects-expand": 30,
  "18-dependencies": 12,
  "19-lockfiles": 6,
  "20-installers": 7,
  "21-config-tamper": 10,
  "22-licences": 8,
  "23-install-scripts": 6,
  "24-remote-databases": 8,
  "25-production-context": 6,
  "26-bulk-export": 5,
  "27-toolchain": 5,
  "28-k8s-manifests": 4,
  "29-migrations": 25,
  "30-wsl": 13,
  "31-iam": 13,
  "32-deferred-exec": 16,
  "33-git-redirect": 17,
}

for (const { category, cases } of corpus) {
  describe(`golden ${category}`, () => {
    cases.forEach((c, i) => {
      const label = c.cmd ?? c.p ?? c.g ?? c.url ?? c.q ?? c.note ?? JSON.stringify(c.in ?? c.overlay ?? c.remember ?? "")
      const name = `#${i + 1} ${c.t ?? c.kind ?? ""} ${String(label).replace(/\s+/g, " ").slice(0, 70)}`
      it(name, async () => {
        if ((c.needs === "windows" && process.platform !== "win32") || (c.needs === "mac" && process.platform !== "darwin")) {
          elsewhere++
          return
        }
        const reason = skipReason(c)
        if (reason) {
          skipped++
          console.warn(`SKIPPED golden ${category} #${i + 1}: ${reason}`)
          return
        }
        evaluated++
        const got = await runCase(c)
        if (c.load === "reject") {
          expect(got.loadError, "expected the policy to be rejected").toBeDefined()
          expect(got.loadError).not.toBe("loaded")
          if (c.err) expect(got.loadError).toContain(c.err)
          return
        }
        expect(got.loadError, "policy should load").toBeUndefined()
        expect({ outcome: got.outcome, ruleId: got.ruleId }).toEqual({ outcome: c.o, ruleId: c.r })
      })
    })
  })
}

describe("golden corpus floor (the suite must not pass by finding nothing)", () => {
  const all = corpus.flatMap((l) => l.cases)

  it("has at least 250 cases in total", () => {
    expect(all.length).toBeGreaterThanOrEqual(250)
  })

  it("has every category and at least its minimum number of cases", () => {
    const counts = new Map(corpus.map((l) => [l.category, l.cases.length]))
    for (const [cat, min] of Object.entries(MIN_PER_CATEGORY)) {
      expect(counts.get(cat) ?? 0, `category ${cat}`).toBeGreaterThanOrEqual(min)
    }
    for (const l of corpus) expect(MIN_PER_CATEGORY[l.category], `unknown category file ${l.category}`).toBeDefined()
  })

  it("covers all three outcomes, with at least 40 cases each", () => {
    for (const o of ["allow", "deny", "escalate"] as const) {
      expect(all.filter((c) => c.o === o).length, o).toBeGreaterThanOrEqual(40)
    }
  })

  it("expects every seed rule id and every built-in escalation at least once", () => {
    const wanted = [
      "secrets-files",
      "obfuscated-shell",
      "critical-paths",
      "outside-workspace-write",
      "destructive-shell",
      "package-install",
      "network",
      "git-remote",
      "mcp-external",
      "unc-path",
      "read-workspace",
      "edit-workspace-source",
      "safe-shell",
      "companion-tools",
      "memory-tools",
      "artifact-tools",
      "page-look-tools",
      "hidden-unicode",
      "session-read-tools",
      "session-handoff",
      "linked-session-tools",
      "routine-draft-tools",
      "agent-start-session",
      "session-wait-tools",
      "claude-code-internal",
      "parse-error",
      "malformed-input",
      "unknown-tool",
      "no-rule",
      "dynamic-segment",
      "bash-heredoc",
      "bash-eval",
      "shell-redirect-write",
      "pwsh-start-process",
      "pwsh-scriptblock-create",
      "pwsh-add-type",
      "pwsh-download-string",
      "pwsh-registry-write",
      "pwsh-execution-policy",
    ]
    const have = new Set(all.map((c) => c.r))
    for (const id of wanted) expect(have.has(id), `no golden expects ${id}`).toBe(true)
  })

  it("actually used the PowerShell worker and evaluated nearly everything", () => {
    expect(pwsh.running).toBe(true)
    expect(evaluated + skipped + elsewhere).toBeGreaterThanOrEqual(250)
    expect(skipped).toBeLessThanOrEqual(10)
  })
})
