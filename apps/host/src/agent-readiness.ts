/**
 * E-042: how ready a project is for agents to work in, as one score out of 100 with a fix for each gap. Read only:
 * it looks at the project's files and Codehouse's own records, and changes nothing.
 *
 * - Instructions: a CLAUDE.md or AGENTS.md at the root (20), naming nothing the project no longer has (D-082, 10).
 * - A test command (20), a linter (10) and a type check (10) that a session can run.
 * - Locked tests (D-007, 10), so a session cannot pass by changing what it is tested against.
 * - Architecture written down: fitness checks (D-045), ADRs or an architecture file (10).
 * - An autonomy cap for the project (D-019, 10).
 */
import fs from "node:fs"
import path from "node:path"
import { LEVEL_NAMES, type Level } from "./autonomy.js"

export interface ReadinessCheck {
  id: "instructions" | "fresh" | "tests" | "lint" | "types" | "locked" | "architecture" | "cap"
  label: string
  weight: number
  ok: boolean
  /** What was found, or what to do. */
  detail: string
}

export interface Readiness {
  project: string
  score: number
  checks: ReadinessCheck[]
}

export interface ReadinessInputs {
  /** D-082: what the instructions name that the project no longer has. */
  stale: number
  /** D-007: how many test files are locked. */
  locked: number
  /** D-019: the project's autonomy cap, when one is recorded (one at Max approval is no cap). */
  cap?: Level
}

const has = (root: string, ...names: string[]) => names.find((n) => fs.existsSync(path.join(root, n)))

const readText = (p: string): string => {
  try {
    return fs.readFileSync(p, "utf8")
  } catch {
    return ""
  }
}

function scripts(root: string): Record<string, string> {
  try {
    const s = (JSON.parse(readText(path.join(root, "package.json"))) as { scripts?: Record<string, unknown> }).scripts ?? {}
    return Object.fromEntries(Object.entries(s).filter((e): e is [string, string] => typeof e[1] === "string"))
  } catch {
    return {}
  }
}

/** The npm default "no test specified" is not a test command. */
const realScript = (s: string | undefined) => !!s && !/no test specified/i.test(s)

function testCommand(root: string, files: string[], npm: Record<string, string>): string | undefined {
  if (realScript(npm.test)) return "npm test"
  if (has(root, "pytest.ini", "tox.ini") || /\[tool\.pytest/.test(readText(path.join(root, "pyproject.toml")))) return "pytest"
  if (has(root, "go.mod")) return "go test ./..."
  if (has(root, "Cargo.toml")) return "cargo test"
  if (files.some((f) => /\.(Tests?|UnitTests?)\.csproj$/i.test(f))) return "dotnet test"
  if (has(root, "Makefile") && /^test:/m.test(readText(path.join(root, "Makefile")))) return "make test"
  return undefined
}

function linter(root: string, npm: Record<string, string>): string | undefined {
  if (npm.lint) return "npm run lint"
  const eslint = has(root, "eslint.config.js", "eslint.config.mjs", "eslint.config.cjs", "eslint.config.ts", ".eslintrc", ".eslintrc.json", ".eslintrc.js", ".eslintrc.cjs", "biome.json", "biome.jsonc")
  if (eslint) return eslint
  if (has(root, "ruff.toml", ".ruff.toml") || /\[tool\.ruff/.test(readText(path.join(root, "pyproject.toml")))) return "ruff"
  return has(root, ".golangci.yml", ".golangci.yaml", "clippy.toml")
}

function typeCheck(root: string, npm: Record<string, string>, files: string[]): string | undefined {
  if (npm.typecheck) return "npm run typecheck"
  if (has(root, "tsconfig.json")) return "tsconfig.json"
  if (has(root, "mypy.ini", "pyrightconfig.json") || /\[tool\.(mypy|pyright)/.test(readText(path.join(root, "pyproject.toml")))) return "mypy or pyright"
  if (has(root, "go.mod", "Cargo.toml")) return "the compiler"
  if (files.some((f) => /\.csproj$/i.test(f))) return "the compiler"
  return undefined
}

function architecture(root: string, files: string[]): string | undefined {
  const own = has(root, path.join(".codehouse", "fitness.yml"), "ARCHITECTURE.md", path.join("docs", "architecture.md"))
  if (own) return own.replace(/\\/g, "/")
  const adr = files.find((f) => /(^|\/)(adr|decisions)\/\d{3,4}[-_].+\.md$/i.test(f.replace(/\\/g, "/")))
  return adr ? path.dirname(adr).replace(/\\/g, "/") : undefined
}

/** The score and its checks, for a project's root and the files git lists in it. */
export function agentReadiness(root: string, files: string[], inputs: ReadinessInputs): Readiness {
  const npm = scripts(root)
  const instructions = has(root, "CLAUDE.md", "AGENTS.md", path.join(".claude", "CLAUDE.md"))
  const tests = testCommand(root, files, npm)
  const lint = linter(root, npm)
  const types = typeCheck(root, npm, files)
  const arch = architecture(root, files)
  const cap = inputs.cap && inputs.cap !== "extreme" ? LEVEL_NAMES[inputs.cap] : undefined
  const checks: ReadinessCheck[] = [
    {
      id: "instructions",
      label: "Instructions for agents",
      weight: 20,
      ok: !!instructions,
      detail: instructions ? `${instructions.replace(/\\/g, "/")} is there.` : "No CLAUDE.md or AGENTS.md. Run /init in a session to have Claude write one, then read it through.",
    },
    {
      id: "fresh",
      label: "Instructions up to date",
      weight: 10,
      ok: !!instructions && inputs.stale === 0,
      detail: !instructions
        ? "Nothing to check until there are instructions."
        : inputs.stale === 0
          ? "Everything they name is still in the project."
          : `They name ${inputs.stale === 1 ? "1 thing" : `${inputs.stale} things`} the project no longer has. Insights, Instructions a session did not use, lists them.`,
    },
    {
      id: "tests",
      label: "A test command",
      weight: 20,
      ok: !!tests,
      detail: tests ? `${tests}.` : "No test command found. Add a test script (npm test, pytest, go test) so a session can check its work.",
    },
    {
      id: "lint",
      label: "A linter",
      weight: 10,
      ok: !!lint,
      detail: lint ? `${lint.replace(/\\/g, "/")}.` : "No linter found. Add one (ESLint, Biome, Ruff) and a lint script.",
    },
    {
      id: "types",
      label: "A type check",
      weight: 10,
      ok: !!types,
      detail: types ? `${types}.` : "No type check found. Add one (TypeScript, mypy, Pyright) so mistakes show before tests.",
    },
    {
      id: "locked",
      label: "Locked tests",
      weight: 10,
      ok: inputs.locked > 0,
      detail:
        inputs.locked > 0
          ? `${inputs.locked === 1 ? "1 test file is" : `${inputs.locked} test files are`} locked.`
          : "No test is locked. Lock the tests that say what done means (in the Changes pane), so a session cannot pass by changing them.",
    },
    {
      id: "architecture",
      label: "Architecture written down",
      weight: 10,
      ok: !!arch,
      detail: arch ? `${arch}.` : "No fitness checks, ADRs or architecture file. Add .codehouse/fitness.yml or record decisions in docs/decisions.",
    },
    {
      id: "cap",
      label: "An autonomy cap",
      weight: 10,
      ok: !!cap,
      detail: cap ? `Capped at ${cap}.` : "No cap: any mode is allowed here. Set one in Settings, Autonomy, so a session cannot go further than you chose.",
    },
  ]
  return { project: path.basename(root), score: checks.reduce((n, c) => n + (c.ok ? c.weight : 0), 0), checks }
}
