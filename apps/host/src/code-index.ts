/**
 * C-036, the local codebase index (Frontier build, Wave 5 prerequisite): each project's symbols (from C-031's
 * Tree-sitter outline) and text, kept in a SQLite file under %LOCALAPPDATA%\Gatehouse\code-index\ (Node's own
 * node:sqlite, no addon) and brought up to date incrementally: only files whose size or time changed are read again,
 * and files gone are dropped. Text is searched with SQLite's FTS5 where this SQLite has it (checked when the index is
 * opened), and with a plain inverted index of words where it does not.
 *
 * Files the floor guards as secrets (the floor rules that cover Read) are never indexed, and with no policy loaded
 * nothing is (they could not be told apart). Only what git lists (tracked and not ignored) is read, so dependency and
 * build folders stay out; a file over 1 MB, or one that looks binary, keeps its name but not its text.
 */
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { compileGlobs } from "@gatehouse/policy"
import { listFiles } from "./mutation.js"
import { flatten, languageOf, outline } from "./outline.js"

const MAX_TEXT = 1024 * 1024
const WORD = /[A-Za-z_$][\w$]{1,63}/g

export interface IndexStats {
  files: number
  indexed: number
  removed: number
  ms: number
  fts: boolean
}

export interface SymbolHit {
  path: string
  name: string
  kind: string
  line: number
  endLine: number
  container: string
}

export interface TextHit {
  path: string
  line: number
  text: string
}

export class IndexRefused extends Error {}

export class CodeIndex {
  readonly #dir: string
  readonly #excludes: () => string[] | undefined
  readonly #fallback: boolean
  readonly #open = new Map<string, { db: DatabaseSync; fts: boolean }>()
  readonly #list: (root: string) => Promise<string[]>

  constructor(o: { dir: string; excludes: () => string[] | undefined; forceFallback?: boolean; list?: (root: string) => Promise<string[]> }) {
    this.#dir = o.dir
    this.#excludes = o.excludes
    this.#fallback = o.forceFallback === true
    this.#list = o.list ?? listFiles
  }

  #db(root: string): { db: DatabaseSync; fts: boolean } {
    const key = path.resolve(root).toLowerCase()
    const hit = this.#open.get(key)
    if (hit) return hit
    fs.mkdirSync(this.#dir, { recursive: true })
    const db = new DatabaseSync(path.join(this.#dir, `${createHash("sha256").update(key).digest("hex").slice(0, 24)}.sqlite`))
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;")
    db.exec(
      "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);" +
        "CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, size INTEGER, mtime REAL);" +
        "CREATE TABLE IF NOT EXISTS symbols (path TEXT, name TEXT, kind TEXT, line INTEGER, end_line INTEGER, container TEXT);" +
        "CREATE INDEX IF NOT EXISTS symbols_name ON symbols (name COLLATE NOCASE);" +
        "CREATE INDEX IF NOT EXISTS symbols_path ON symbols (path);" +
        "CREATE TABLE IF NOT EXISTS bodies (path TEXT PRIMARY KEY, body TEXT);",
    )
    let fts = false
    if (!this.#fallback)
      try {
        db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS text_fts USING fts5(path UNINDEXED, body, tokenize = 'unicode61')")
        fts = true
      } catch {
        fts = false
      }
    if (!fts) db.exec("CREATE TABLE IF NOT EXISTS postings (word TEXT, path TEXT, PRIMARY KEY (word, path)) WITHOUT ROWID")
    const opened = { db, fts }
    this.#open.set(key, opened)
    return opened
  }

  /** Brings the project's index up to date. Refused with no policy loaded, since secrets could not be left out. */
  async update(root: string): Promise<IndexStats> {
    const started = Date.now()
    const globs = this.#excludes()
    if (!globs) throw new IndexRefused("No policy is loaded, so secret files could not be left out; nothing was indexed.")
    const secret = compileGlobs(globs)
    const top = path.resolve(root).replace(/\\/g, "/")
    const listed = (await this.#list(root)).map((f) => f.replace(/\\/g, "/")).filter((f) => !secret(f) && !secret(`${top}/${f}`))
    const { db, fts } = this.#db(root)
    const known = new Map((db.prepare("SELECT path, size, mtime FROM files").all() as Array<{ path: string; size: number; mtime: number }>).map((r) => [r.path, r]))
    const del = {
      file: db.prepare("DELETE FROM files WHERE path = ?"),
      symbols: db.prepare("DELETE FROM symbols WHERE path = ?"),
      body: db.prepare("DELETE FROM bodies WHERE path = ?"),
      text: fts ? db.prepare("DELETE FROM text_fts WHERE path = ?") : db.prepare("DELETE FROM postings WHERE path = ?"),
    }
    const ins = {
      file: db.prepare("INSERT OR REPLACE INTO files (path, size, mtime) VALUES (?, ?, ?)"),
      symbol: db.prepare("INSERT INTO symbols (path, name, kind, line, end_line, container) VALUES (?, ?, ?, ?, ?, ?)"),
      body: db.prepare("INSERT OR REPLACE INTO bodies (path, body) VALUES (?, ?)"),
      text: fts ? db.prepare("INSERT INTO text_fts (path, body) VALUES (?, ?)") : db.prepare("INSERT OR IGNORE INTO postings (word, path) VALUES (?, ?)"),
    }
    const drop = (p: string) => {
      del.file.run(p)
      del.symbols.run(p)
      del.body.run(p)
      del.text.run(p)
    }
    let indexed = 0
    let removed = 0
    const here = new Set(listed)
    db.exec("BEGIN")
    try {
      for (const p of known.keys())
        if (!here.has(p)) {
          drop(p)
          removed++
        }
      for (const p of listed) {
        let st: fs.Stats
        try {
          st = fs.statSync(path.join(root, p))
        } catch {
          if (known.has(p)) {
            drop(p)
            removed++
          }
          continue
        }
        if (!st.isFile()) continue
        const was = known.get(p)
        if (was && was.size === st.size && was.mtime === st.mtimeMs) continue
        drop(p)
        ins.file.run(p, st.size, st.mtimeMs)
        indexed++
        if (st.size > MAX_TEXT) continue
        let text: string
        try {
          const buf = fs.readFileSync(path.join(root, p))
          if (buf.subarray(0, 4096).includes(0)) continue
          text = buf.toString("utf8")
        } catch {
          continue
        }
        ins.body.run(p, text)
        if (fts) ins.text.run(p, text)
        else for (const w of new Set((text.match(WORD) ?? []).map((x) => x.toLowerCase()))) ins.text.run(w, p)
        const lang = languageOf(p)
        if (lang)
          try {
            for (const s of flatten(await outline(text, lang))) ins.symbol.run(p, s.name, s.kind, s.line, s.endLine, s.path.split(" > ").slice(0, -1).join(" > "))
          } catch {
            // a file the grammar cannot read keeps its text
          }
      }
      db.exec("COMMIT")
    } catch (e) {
      db.exec("ROLLBACK")
      throw e
    }
    return { files: listed.length, indexed, removed, ms: Date.now() - started, fts }
  }

  /** Symbols by name (case-insensitive), optionally in one file. */
  symbols(root: string, name: string, file?: string): SymbolHit[] {
    const { db } = this.#db(root)
    const rows = (
      file
        ? db.prepare("SELECT path, name, kind, line, end_line AS endLine, container FROM symbols WHERE name = ? COLLATE NOCASE AND path = ? LIMIT 50").all(name, file.replace(/\\/g, "/"))
        : db.prepare("SELECT path, name, kind, line, end_line AS endLine, container FROM symbols WHERE name = ? COLLATE NOCASE LIMIT 50").all(name)
    ) as unknown as SymbolHit[]
    return rows.map((r) => ({ ...r }))
  }

  /** The top-level symbols of a file, in order. */
  fileSymbols(root: string, file: string): SymbolHit[] {
    const { db } = this.#db(root)
    return (db.prepare("SELECT path, name, kind, line, end_line AS endLine, container FROM symbols WHERE path = ? ORDER BY line").all(file.replace(/\\/g, "/")) as unknown as SymbolHit[]).map((r) => ({ ...r }))
  }

  /** Files holding every word of the query, with the first line that holds the first word. */
  search(root: string, query: string, limit = 50): TextHit[] {
    const { db, fts } = this.#db(root)
    const words = (query.match(WORD) ?? []).map((w) => w.toLowerCase()).slice(0, 8)
    if (!words.length) return []
    let paths: string[]
    if (fts) {
      const q = words.map((w) => `"${w}"`).join(" AND ")
      paths = (db.prepare("SELECT path FROM text_fts WHERE text_fts MATCH ? ORDER BY rank LIMIT ?").all(q, limit) as Array<{ path: string }>).map((r) => r.path)
    } else {
      const sets = words.map((w) => new Set((db.prepare("SELECT path FROM postings WHERE word = ?").all(w) as Array<{ path: string }>).map((r) => r.path)))
      paths = [...sets[0]!].filter((p) => sets.every((s) => s.has(p))).sort().slice(0, limit)
    }
    const body = db.prepare("SELECT body FROM bodies WHERE path = ?")
    return paths.map((p) => {
      const text = (body.get(p) as { body?: string } | undefined)?.body ?? ""
      const lines = text.split(/\r?\n/)
      const at = Math.max(0, lines.findIndex((l) => l.toLowerCase().includes(words[0]!)))
      return { path: p, line: at + 1, text: (lines[at] ?? "").trim().slice(0, 200) }
    })
  }

  close(): void {
    for (const { db } of this.#open.values()) db.close()
    this.#open.clear()
  }
}
