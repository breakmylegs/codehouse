/**
 * Frontier build, Wave 5: four readings of the project's code, from the files and D-041's import graph; nothing runs.
 *
 * D-047, the capability map: .codehouse/capabilities.yml names the business capabilities and the files that make each
 * (globs); a change report names the capabilities it touches.
 *
 * D-051, the personal data flow map (a draft): fields that look like personal data by their names (email, phone, date of
 * birth, address, national id, card number, IP address, full name) traced, within the same function, to a log, to
 * storage or to a network call. Marked as a draft: names are a hint, not proof, and the scope is for legal to set.
 *
 * D-068, dead code with evidence: exported names nothing in the project imports (static evidence), with the coverage
 * report's hit counts where there is one (coverage evidence), proposed for removal a few at a time.
 *
 * D-065, test impact analysis: the tests a change reaches through the import graph, for a quick inner loop. Releases
 * still run everything: the gate's own choice is not changed by this.
 */
import fs from "node:fs"
import path from "node:path"
import { parse as parseYaml } from "yaml"
import { compileGlobs } from "@gatehouse/policy"
import type { Node } from "web-tree-sitter"
import { exportsOf } from "./api-surface.js"
import type { ArchGraph } from "./architecture.js"
import { TEST_FILE } from "./mutation.js"
import { languageOf, parserFor } from "./outline.js"

// ---- D-047 ----

export interface Capability {
  name: string
  match: (file: string) => boolean
}

export function readCapabilities(root: string): Capability[] {
  try {
    const y = parseYaml(fs.readFileSync(path.join(root, ".codehouse", "capabilities.yml"), "utf8")) as unknown
    const o = (y && typeof y === "object" ? (y as { capabilities?: unknown }).capabilities ?? y : {}) as Record<string, unknown>
    return Object.entries(o)
      .map(([name, v]) => ({ name, globs: (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).filter((g): g is string => typeof g === "string") }))
      .filter((c) => c.globs.length)
      .map((c) => ({ name: c.name, match: compileGlobs(c.globs.map((g) => g.toLowerCase())) }))
  } catch {
    return []
  }
}

/** The capabilities a change touches, with the files in each. */
export function capabilitiesTouched(caps: Capability[], changed: string[]): Array<{ capability: string; files: string[] }> {
  return caps
    .map((c) => ({ capability: c.name, files: changed.filter((f) => c.match(f.replace(/\\/g, "/").toLowerCase())) }))
    .filter((c) => c.files.length)
}

// ---- D-051 ----

const PERSONAL = /^(e?mail(address)?|email_address|phone(number)?|phone_number|mobile|dob|date_?of_?birth|birth_?date|(home_?|postal_?|street_?)?address|postcode|zip(code)?|ssn|social_?security|national_?(id|insurance)|ni_?number|passport(_?number)?|card_?number|cc_?number|iban|ip_?address|ip|full_?name|first_?name|last_?name|surname)$/i
const SINKS: Array<{ kind: "log" | "storage" | "network"; re: RegExp }> = [
  { kind: "log", re: /^(console\.(log|info|warn|error|debug)|logger\.\w+|log\.\w+|winston\.\w+|pino\.\w+|print|logging\.\w+)$/ },
  { kind: "storage", re: /(\.(insert|insertOne|insertMany|save|create|update|upsert|set|put|write|writeFile|writeFileSync|appendFile|execute|query)|^(fs\.\w+|localStorage\.setItem|sessionStorage\.setItem))$/ },
  { kind: "network", re: /^(fetch|axios(\.\w+)?|http\.request|https\.request|requests\.\w+|got(\.\w+)?|superagent\.\w+)$/ },
]

export interface PersonalFlow {
  field: string
  file: string
  line: number
  sink: "log" | "storage" | "network"
  call: string
}

/** Where fields that look personal reach a log, storage or the network, in one file. A draft. */
export async function personalFlows(file: string, text: string): Promise<PersonalFlow[]> {
  const lang = languageOf(file)
  if (!lang || !["typescript", "tsx", "javascript", "python"].includes(lang)) return []
  const tree = (await parserFor(lang as "typescript")).parse(text)
  if (!tree) return []
  const out: PersonalFlow[] = []
  const nameOf = (n: Node): string | undefined => {
    if (n.type === "identifier" || n.type === "property_identifier" || n.type === "shorthand_property_identifier") return n.text
    if (n.type === "member_expression" || n.type === "attribute") return (n.childForFieldName("property") ?? n.childForFieldName("attribute"))?.text
    return undefined
  }
  const walk = (n: Node) => {
    if (n.type === "call_expression" || n.type === "call") {
      const callee = (n.childForFieldName("function") ?? null)?.text ?? ""
      const sink = SINKS.find((s) => s.re.test(callee))
      if (sink) {
        const seen = new Set<string>()
        const visit = (a: Node) => {
          const name = nameOf(a)
          if (name && PERSONAL.test(name) && !seen.has(name)) {
            seen.add(name)
            out.push({ field: name, file, line: n.startPosition.row + 1, sink: sink.kind, call: callee })
          }
          for (const c of a.namedChildren) if (c) visit(c)
        }
        const args = n.childForFieldName("arguments")
        if (args) visit(args)
      }
    }
    for (const c of n.namedChildren) if (c) walk(c)
  }
  try {
    walk(tree.rootNode)
  } finally {
    tree.delete()
  }
  return out
}

// ---- D-068 ----

export interface DeadExport {
  file: string
  name: string
  declaration: string
  /** Coverage evidence: the statements of the file the coverage report counted as never run, when there is one. */
  coverage?: string
}

/** Exported names nothing in the project imports or names, with coverage evidence where a report exists. */
export async function deadExports(root: string, files: string[]): Promise<DeadExport[]> {
  const sources = files.filter((f) => ["typescript", "tsx", "javascript"].includes(languageOf(f) ?? ""))
  const texts = new Map<string, string>()
  for (const f of sources)
    try {
      texts.set(f, fs.readFileSync(path.join(root, f), "utf8"))
    } catch {
      // gone
    }
  let coverage: Record<string, { s?: Record<string, number> }> = {}
  try {
    coverage = JSON.parse(fs.readFileSync(path.join(root, "coverage", "coverage-final.json"), "utf8")) as typeof coverage
  } catch {
    // no coverage report
  }
  const out: DeadExport[] = []
  for (const f of sources) {
    // Entry points and tests export for others outside the project.
    if (TEST_FILE.test(f) || /(^|\/)(index|main|cli|server)\.[cm]?[jt]sx?$/.test(f)) continue
    const ex = await exportsOf(f, texts.get(f) ?? "")
    for (const [name, declaration] of ex) {
      if (name === "default") continue
      const re = new RegExp(`\\b${name.replace(/[$]/g, "\\$")}\\b`)
      const used = [...texts].some(([g, t]) => g !== f && re.test(t))
      if (used) continue
      const cov = Object.entries(coverage).find(([k]) => k.replace(/\\/g, "/").endsWith(f))?.[1]
      const zero = cov?.s ? Object.values(cov.s).filter((n) => n === 0).length : undefined
      out.push({ file: f, name, declaration, ...(zero !== undefined ? { coverage: `${zero} of ${Object.keys(cov!.s!).length} statements in the file never ran in the coverage report` } : {}) })
    }
  }
  return out
}

/** Dead code in slices small enough to review: a few names a slice, one file at a time. */
export function removalSlices(dead: DeadExport[], perSlice = 5): DeadExport[][] {
  const byFile = new Map<string, DeadExport[]>()
  for (const d of dead) byFile.set(d.file, [...(byFile.get(d.file) ?? []), d])
  const out: DeadExport[][] = []
  for (const list of byFile.values()) for (let i = 0; i < list.length; i += perSlice) out.push(list.slice(i, i + perSlice))
  return out
}

// ---- D-065 ----

/** The test files a change reaches through the import graph: those importing a changed file, directly or not. */
export function affectedTests(graph: ArchGraph, changed: string[]): string[] {
  const importers = new Map<string, Set<string>>()
  for (const [file, f] of Object.entries(graph.files))
    for (const to of f.internal) importers.set(to, (importers.get(to) ?? new Set()).add(file))
  const seen = new Set<string>()
  const queue = changed.map((c) => c.replace(/\\/g, "/"))
  while (queue.length) {
    const f = queue.shift()!
    if (seen.has(f)) continue
    seen.add(f)
    for (const i of importers.get(f) ?? []) queue.push(i)
  }
  return [...seen].filter((f) => TEST_FILE.test(f)).sort()
}
