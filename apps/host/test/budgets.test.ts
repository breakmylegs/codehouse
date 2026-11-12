// D-049: a seeded slowdown fails its budget; only the benchmarks the change reaches run, through the given exec (the
// job object in the Host); BenchmarkDotNet's report is read too; a budget whose benchmark did not run is not a pass.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import type { ArchGraph } from "../src/architecture.js"
import { bdnResults, checkBudgets, detectBench, runBudgets, type BenchExec } from "../src/budgets.js"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-budget-"))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const write = (rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
  fs.writeFileSync(path.join(root, rel), text)
}
write("package.json", JSON.stringify({ devDependencies: { vitest: "3.2.4" } }))
write(".codehouse/budgets.yml", "budgets:\n  total of 1000 lines: 2\n  parse > large file: { meanMs: 50 }\n  search index: 10\n")
const files = ["package.json", "src/total.ts", "src/search.ts", "bench/total.bench.ts", "bench/search.bench.ts"]
const node = (internal: string[]) => ({ size: 1, mtimeMs: 1, imports: [], internal })
const graph: ArchGraph = {
  v: 1,
  files: { "src/total.ts": node([]), "src/search.ts": node([]), "bench/total.bench.ts": node(["src/total.ts"]), "bench/search.bench.ts": node(["src/search.ts"]) },
}

/** Writes Vitest bench's JSON as a run would, with total taking `totalMs`. */
const fakeVitest = (totalMs: number, calls: string[]): BenchExec => async (command) => {
  calls.push(command)
  const out = /--outputJson "([^"]+)"/.exec(command)![1]!
  fs.writeFileSync(
    out,
    JSON.stringify({
      files: [
        { filepath: "bench/total.bench.ts", groups: [{ fullName: "bench/total.bench.ts", benchmarks: [{ name: "total of 1000 lines", mean: totalMs }] }] },
        { filepath: "bench/total.bench.ts", groups: [{ fullName: "bench/total.bench.ts > parse", benchmarks: [{ name: "large file", mean: 12 }] }] },
      ],
    }),
  )
  return { exitCode: 0, output: "", timedOut: false }
}

describe("NFR budgets (D-049)", () => {
  it("finds Vitest bench and BenchmarkDotNet", () => {
    write("bench/Shop.Bench.csproj", '<Project><ItemGroup><PackageReference Include="BenchmarkDotNet" Version="0.14.0" /></ItemGroup></Project>')
    expect(detectBench(root, [...files, "bench/Shop.Bench.csproj"])).toEqual([{ kind: "vitest-bench" }, { kind: "benchmarkdotnet", project: "bench/Shop.Bench.csproj" }])
    fs.rmSync(path.join(root, "bench", "Shop.Bench.csproj"))
  })

  it("fails the budget of a seeded slowdown, and passes it at normal speed", async () => {
    const calls: string[] = []
    const fast = await runBudgets({ root, files, graph, changed: ["src/total.ts"], exec: fakeVitest(0.8, calls) })
    expect(fast.failed).toBe(0)
    expect(fast.rows.find((r) => r.name === "total of 1000 lines")).toMatchObject({ meanMs: 0.8, over: false })
    const slow = await runBudgets({ root, files, graph, changed: ["src/total.ts"], exec: fakeVitest(9.5, calls) })
    expect(slow.failed).toBe(1)
    expect(slow.rows.find((r) => r.name === "total of 1000 lines")).toMatchObject({ meanMs: 9.5, budgetMs: 2, over: true })
    expect(slow.rows.find((r) => r.name === "parse > large file")).toMatchObject({ over: false })
    // A budget whose benchmark did not run is said, not passed.
    expect(slow.rows.find((r) => r.name === "search index")).toMatchObject({ notRun: true, over: false })
    // Only the benchmark the change reaches ran.
    expect(calls[0]).toContain('"bench/total.bench.ts"')
    expect(calls[0]).not.toContain("search.bench")
  })

  it("runs nothing when no benchmark reaches the change, unless asked for all", async () => {
    const calls: string[] = []
    expect((await runBudgets({ root, files, graph, changed: ["README.md"], exec: fakeVitest(1, calls) })).ran).toEqual([])
    expect(calls).toEqual([])
    await runBudgets({ root, files, graph, changed: [], all: true, exec: fakeVitest(1, calls) })
    expect(calls[0]).toContain("search.bench")
  })

  it("reads BenchmarkDotNet's report, in nanoseconds", () => {
    const r = bdnResults({ Benchmarks: [{ FullName: "Shop.Bench.TotalBench.Sum", Type: "TotalBench", Method: "Sum", Statistics: { Mean: 3_500_000 } }] })
    expect(checkBudgets(r, [{ name: "TotalBench.Sum", meanMs: 2 }]).rows[0]).toMatchObject({ meanMs: 3.5, over: true })
  })
})
