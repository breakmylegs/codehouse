/**
 * D-049, NFR budgets (Frontier build, Wave 5): the project's performance budgets, in .codehouse/budgets.yml (a
 * benchmark's name and the most time, in milliseconds, its mean may take), checked by running the project's own
 * benchmarks: Vitest bench (tinybench underneath) for JavaScript and TypeScript, BenchmarkDotNet for .NET.
 *
 * Only the benchmarks that reach the files changed since the checkpoint run, found through D-041's import graph (the
 * agent-changed hot paths), unless you ask for all. They run as Codehouse's own action: judged like any command, with
 * no credential, in a job object at the session's resource level, and stopped by the kill switch. A benchmark slower
 * than its budget fails it; one in the budgets that did not run is said, not counted as a pass.
 */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { parse as parseYaml } from "yaml"
import type { ArchGraph } from "./architecture.js"

export const BENCH_FILE = /\.bench\.[cm]?[jt]sx?$/i

export interface Budget {
  name: string
  meanMs: number
}

/** The budgets file, read tolerantly: a name and a number, or a name and { meanMs }. */
export function readBudgets(root: string): Budget[] {
  try {
    const y = parseYaml(fs.readFileSync(path.join(root, ".codehouse", "budgets.yml"), "utf8")) as unknown
    const o = (y && typeof y === "object" ? ((y as { budgets?: unknown }).budgets ?? y) : {}) as Record<string, unknown>
    const out: Budget[] = []
    for (const [name, v] of Object.entries(o)) {
      const ms = typeof v === "number" ? v : v && typeof v === "object" ? (v as { meanMs?: unknown }).meanMs : undefined
      if (typeof ms === "number" && Number.isFinite(ms) && ms > 0) out.push({ name, meanMs: ms })
    }
    return out
  } catch {
    return []
  }
}

export type BenchKind = "vitest-bench" | "benchmarkdotnet"

/** Which benchmark tools the project has: Vitest bench files, or a project referencing BenchmarkDotNet. */
export function detectBench(root: string, files: string[]): Array<{ kind: BenchKind; project?: string }> {
  const out: Array<{ kind: BenchKind; project?: string }> = []
  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> } = {}
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as typeof pkg
  } catch {
    // none
  }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  if ((deps.vitest || deps.tinybench) && files.some((f) => BENCH_FILE.test(f))) out.push({ kind: "vitest-bench" })
  for (const f of files.filter((x) => /\.(cs|fs)proj$/i.test(x)).slice(0, 50))
    try {
      if (/<PackageReference\s+Include="BenchmarkDotNet"/i.test(fs.readFileSync(path.join(root, f), "utf8"))) out.push({ kind: "benchmarkdotnet", project: f })
    } catch {
      // gone
    }
  return out
}

/** The benchmark files that import a changed file, directly or not: the hot paths the change reaches. */
export function affectedBenches(graph: ArchGraph, changed: string[]): string[] {
  const importers = new Map<string, Set<string>>()
  for (const [file, f] of Object.entries(graph.files)) for (const to of f.internal) importers.set(to, (importers.get(to) ?? new Set()).add(file))
  const seen = new Set<string>()
  const queue = changed.map((c) => c.replace(/\\/g, "/"))
  while (queue.length) {
    const f = queue.shift()!
    if (seen.has(f)) continue
    seen.add(f)
    for (const i of importers.get(f) ?? []) queue.push(i)
  }
  return [...seen].filter((f) => BENCH_FILE.test(f)).sort()
}

export interface BenchResult {
  name: string
  meanMs: number
}

/** Vitest bench's --outputJson: files, groups, benchmarks; mean is in milliseconds. */
export function vitestResults(json: unknown): BenchResult[] {
  const out: BenchResult[] = []
  for (const file of ((json as { files?: unknown[] })?.files ?? []) as Array<{ groups?: Array<{ fullName?: string; benchmarks?: Array<{ name?: string; mean?: number }> }> }>)
    for (const g of file.groups ?? [])
      for (const b of g.benchmarks ?? [])
        if (typeof b.name === "string" && typeof b.mean === "number") {
          const group = (g.fullName ?? "").split(" > ").slice(1).join(" > ")
          out.push({ name: b.name, meanMs: b.mean }, ...(group ? [{ name: `${group} > ${b.name}`, meanMs: b.mean }] : []))
        }
  return out
}

/** BenchmarkDotNet's full JSON report: Benchmarks with FullName, Type, Method and Statistics.Mean in nanoseconds. */
export function bdnResults(json: unknown): BenchResult[] {
  const out: BenchResult[] = []
  for (const b of ((json as { Benchmarks?: unknown[] })?.Benchmarks ?? []) as Array<{ FullName?: string; Type?: string; Method?: string; Statistics?: { Mean?: number } }>) {
    const mean = b.Statistics?.Mean
    if (typeof mean !== "number") continue
    const ms = mean / 1e6
    for (const n of new Set([b.FullName, b.Type && b.Method ? `${b.Type}.${b.Method}` : undefined, b.Method].filter((x): x is string => !!x))) out.push({ name: n, meanMs: ms })
  }
  return out
}

export interface BudgetRow {
  name: string
  budgetMs: number
  meanMs?: number
  /** Slower than its budget. */
  over: boolean
  /** In the budgets, but no benchmark of that name ran. */
  notRun?: true
}

export function checkBudgets(results: BenchResult[], budgets: Budget[]): { rows: BudgetRow[]; failed: number } {
  const rows = budgets.map((b): BudgetRow => {
    const r = results.find((x) => x.name === b.name)
    if (!r) return { name: b.name, budgetMs: b.meanMs, over: false, notRun: true }
    return { name: b.name, budgetMs: b.meanMs, meanMs: Math.round(r.meanMs * 10000) / 10000, over: r.meanMs > b.meanMs }
  })
  return { rows, failed: rows.filter((r) => r.over).length }
}

export type BenchExec = (command: string, cwd: string, timeoutMs: number) => Promise<{ exitCode: number | null; output: string; timedOut: boolean; refused?: string; killed?: boolean }>

export interface BudgetReport {
  budgets: number
  tools: BenchKind[]
  ran: string[]
  rows: BudgetRow[]
  failed: number
  problems: string[]
}

const quote = (s: string) => `"${s.replace(/"/g, "")}"`

/** Runs the benchmarks the change reaches (or all) and checks them against the budgets. */
export async function runBudgets(o: { root: string; files: string[]; graph: ArchGraph; changed: string[]; all?: boolean; exec: BenchExec; timeoutMs?: number }): Promise<BudgetReport> {
  const budgets = readBudgets(o.root)
  const tools = detectBench(o.root, o.files)
  const report: BudgetReport = { budgets: budgets.length, tools: tools.map((t) => t.kind), ran: [], rows: [], failed: 0, problems: [] }
  if (!budgets.length) return report
  const results: BenchResult[] = []
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-bench-"))
  try {
    for (const t of tools) {
      if (t.kind === "vitest-bench") {
        const benches = o.all ? o.files.filter((f) => BENCH_FILE.test(f)) : affectedBenches(o.graph, o.changed)
        if (!benches.length) continue
        const out = path.join(tmp, "vitest.json")
        const r = await o.exec(`npx vitest bench --run --outputJson ${quote(out)} ${benches.slice(0, 20).map(quote).join(" ")}`, o.root, o.timeoutMs ?? 600_000)
        report.ran.push(...benches.slice(0, 20))
        if (r.refused || r.killed || r.timedOut) report.problems.push(`Vitest bench ${r.refused ? `was not run: ${r.refused}` : r.killed ? "was stopped" : "did not finish in time"}.`)
        try {
          results.push(...vitestResults(JSON.parse(fs.readFileSync(out, "utf8"))))
        } catch {
          if (!r.refused) report.problems.push("Vitest bench wrote no results.")
        }
      } else if (t.project) {
        // .NET has no import graph here: the benchmarks run when the change touches .NET code.
        if (!o.all && !o.changed.some((c) => /\.(cs|fs)$/i.test(c))) continue
        const art = path.join(tmp, "bdn")
        const filter = budgets.map((b) => `*${b.name.split(".").pop()}*`).join(" ")
        const r = await o.exec(`dotnet run -c Release --project ${quote(t.project)} -- --filter ${filter} --exporters json --artifacts ${quote(art)}`, o.root, o.timeoutMs ?? 600_000)
        report.ran.push(t.project)
        if (r.refused || r.killed || r.timedOut) report.problems.push(`BenchmarkDotNet ${r.refused ? `was not run: ${r.refused}` : r.killed ? "was stopped" : "did not finish in time"}.`)
        const dir = path.join(art, "results")
        const reports = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith("-report-full.json")) : []
        if (!reports.length && !r.refused) report.problems.push("BenchmarkDotNet wrote no results.")
        for (const n of reports)
          try {
            results.push(...bdnResults(JSON.parse(fs.readFileSync(path.join(dir, n), "utf8"))))
          } catch {
            report.problems.push(`A BenchmarkDotNet report could not be read (${n}).`)
          }
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  const checked = checkBudgets(results, budgets)
  return { ...report, rows: checked.rows, failed: checked.failed }
}
