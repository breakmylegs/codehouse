/**
 * Frontier build, Wave 5: how well what the project tells Claude matches the project, and the words its code uses.
 * Read from the files and the audit log; nothing runs.
 *
 * D-077, the context efficiency report: each block of CLAUDE.md (a heading and what follows) names things in code
 * spans; a block none of whose names any of the session's tool calls used is listed as never referenced, so the owner
 * can see what the session carried without needing. A block that names nothing cannot be judged and is not listed.
 *
 * D-082, the stale instruction detector: a file or a symbol the instructions name in a code span that is no longer in
 * the project (a path not on disk, a name in no source file) is flagged.
 *
 * D-083, the ubiquitous language glossary: the words the code's names are made of, and the places where two words for
 * the same thing are both used (customer and client, basket and cart), so one can be chosen.
 */
import fs from "node:fs"
import path from "node:path"
import type { AuditRecord } from "@gatehouse/shared/audit"
import { isInstructionFile } from "./instruction-pins.js"

const SOURCE = /\.([cm]?[jt]sx?|py|cs|go|rs|java|kt|rb|php|ps1|psm1)$/i
const MAX_READ = 400

/** The code spans of a Markdown text, one-line ones only. */
function spans(text: string): string[] {
  return [...text.matchAll(/`([^`\n]{2,120})`/g)].map((m) => m[1]!.trim())
}

/** A span that names a file: it has a slash or a file type, and no spaces or wildcards. */
const looksLikePath = (s: string) => !/[\s*?<>|{}$]/.test(s) && (/[\\/]/.test(s) || /\.[a-z]{1,5}$/i.test(s)) && !/^https?:/i.test(s) && !s.startsWith("-")
/** A span that names a symbol: one identifier with a capital inside or an underscore, or a call. */
const looksLikeSymbol = (s: string) => /^[A-Za-z_$][\w$]*(\(\))?$/.test(s) && (/[a-z][A-Z]|_|\(\)$/.test(s) || /^[A-Z][a-z]+[A-Z]/.test(s))

export interface InstructionBlock {
  file: string
  heading: string
  line: number
  names: string[]
}

/** CLAUDE.md and the other instruction files at the root, by heading, with what each names. */
export function instructionBlocks(root: string, files: string[]): InstructionBlock[] {
  const out: InstructionBlock[] = []
  for (const f of files.filter((x) => isInstructionFile(x) && /\.md$/i.test(x)).slice(0, 20)) {
    let text = ""
    try {
      text = fs.readFileSync(path.join(root, f), "utf8")
    } catch {
      continue
    }
    let block: InstructionBlock = { file: f, heading: "(before the first heading)", line: 1, names: [] }
    const flush = () => block.names.length && out.push({ ...block, names: [...new Set(block.names)] })
    text.split(/\r?\n/).forEach((l, i) => {
      const h = /^#{1,6}\s+(.*)$/.exec(l)
      if (h) {
        flush()
        block = { file: f, heading: h[1]!.trim(), line: i + 1, names: [] }
      } else block.names.push(...spans(l).filter((s) => looksLikePath(s) || looksLikeSymbol(s) || /^[\w.-]+( [\w.:-]+){0,3}$/.test(s)))
    })
    flush()
  }
  return out
}

/** D-077: the blocks none of whose names the session's tool calls used. */
export function unreferencedBlocks(blocks: InstructionBlock[], records: AuditRecord[], session: string): InstructionBlock[] {
  const used = records
    .filter((r) => r.session === session)
    .map((r) => r.inputJson.replace(/\\\\/g, "/").toLowerCase())
    .join("\n")
  if (!used) return []
  return blocks.filter((b) => !b.names.some((n) => used.includes(n.replace(/\\/g, "/").replace(/\(\)$/, "").toLowerCase())))
}

export interface StaleMention {
  file: string
  line: number
  name: string
  kind: "file" | "symbol"
}

/** D-082: files and symbols the instructions name that the project no longer has. */
export function staleMentions(root: string, files: string[]): StaleMention[] {
  const sources = files.filter((f) => SOURCE.test(f)).slice(0, MAX_READ)
  let corpus: string | undefined
  const inCode = (name: string) => {
    corpus ??= sources
      .map((f) => {
        try {
          return fs.readFileSync(path.join(root, f), "utf8")
        } catch {
          return ""
        }
      })
      .join("\n")
    return new RegExp(`\\b${name.replace(/[$]/g, "\\$")}\\b`).test(corpus)
  }
  const known = new Set(files.map((f) => f.replace(/\\/g, "/").toLowerCase()))
  const out: StaleMention[] = []
  for (const f of files.filter((x) => isInstructionFile(x) && /\.md$/i.test(x)).slice(0, 20)) {
    let text = ""
    try {
      text = fs.readFileSync(path.join(root, f), "utf8")
    } catch {
      continue
    }
    const base = path.posix.dirname(f.replace(/\\/g, "/"))
    text.split(/\r?\n/).forEach((l, i) => {
      for (const s of spans(l)) {
        if (looksLikePath(s)) {
          const rel = s.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, "")
          // Paths outside the project (a user folder, an environment variable) cannot be checked here.
          if (/^([a-z]:|~|%|\/)/i.test(rel) || rel.startsWith("../")) continue
          const candidates = [rel, base === "." ? rel : `${base}/${rel}`]
          const exists = candidates.some((c) => known.has(c.toLowerCase()) || fs.existsSync(path.join(root, c)) || [...known].some((k) => k.startsWith(`${c.toLowerCase()}/`)))
          // A bare file name (no folder) may be anywhere: only flag it when no file in the project has that name.
          const bare = !rel.includes("/") && [...known].some((k) => k.endsWith(`/${rel.toLowerCase()}`))
          if (!exists && !bare) out.push({ file: f, line: i + 1, name: s, kind: "file" })
        } else if (looksLikeSymbol(s)) {
          const name = s.replace(/\(\)$/, "")
          if (sources.length && !inCode(name)) out.push({ file: f, line: i + 1, name: s, kind: "symbol" })
        }
      }
    })
  }
  return out
}

/** Words that name the same thing. Only nouns and verbs a codebase tends to mix. */
export const SYNONYMS: string[][] = [
  ["customer", "client", "buyer", "purchaser"],
  ["user", "member"],
  ["basket", "cart", "trolley"],
  ["order", "purchase"],
  ["invoice", "bill"],
  ["employee", "staff"],
  ["product", "article"],
  ["supplier", "vendor"],
  ["delete", "remove", "destroy"],
  ["fetch", "retrieve"],
  ["update", "modify"],
  ["shipment", "delivery", "consignment"],
]

/** The words of an identifier or file name: getCustomerOrder, get_customer_order and get-customer-order alike. */
export function wordsOf(name: string): string[] {
  return name
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .map((w) => w.toLowerCase().replace(/(ies)$/, "y").replace(/([^s])s$/, "$1"))
    .filter((w) => w.length > 2)
}

export interface Glossary {
  terms: Array<{ word: string; count: number }>
  clashes: Array<{ words: Array<{ word: string; count: number; examples: string[] }> }>
}

/** D-083: the words the project's names use, and the synonyms used side by side. */
export function glossary(files: string[], identifiers: string[]): Glossary {
  const counts = new Map<string, number>()
  const examples = new Map<string, string[]>()
  const names = [...identifiers, ...files.map((f) => f.replace(/\\/g, "/").split("/").pop() ?? "")]
  for (const n of names)
    for (const w of new Set(wordsOf(n))) {
      counts.set(w, (counts.get(w) ?? 0) + 1)
      const ex = examples.get(w) ?? []
      if (ex.length < 3 && !ex.includes(n)) examples.set(w, [...ex, n])
    }
  const clashes = SYNONYMS.map((group) => group.filter((w) => counts.has(w)))
    .filter((used) => used.length > 1)
    .map((used) => ({ words: used.map((word) => ({ word, count: counts.get(word)!, examples: examples.get(word) ?? [] })) }))
  const terms = [...counts]
    .filter(([, c]) => c > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 40)
    .map(([word, count]) => ({ word, count }))
  return { terms, clashes }
}
