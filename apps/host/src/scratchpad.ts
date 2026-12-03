/**
 * E-034 (enhancements rank 34, 3 Dec; ADR 0070): a shared scratchpad per project. Sessions working in the same project
 * read and add short notes through the Companion (a decision, a gotcha, "do not touch X, session B is on it"), and you
 * see, add and remove them in the session's menu, Project notes.
 *
 *  - Per project, never shared across projects: keyed by the project's real folder, so two projects of the same name
 *    never share notes. Kept in Codehouse's data folder, never the repository; at most 200 notes, each redacted.
 *  - A note carries its writer's taint (D-016, D-017): what a session writes after reading untrusted content is marked
 *    so, and a session that reads such a note is tainted in turn, so the notes cannot launder an injection into a
 *    session that never read it.
 */
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { writeFileAtomic } from "@gatehouse/shared/node"

export type Taint = "none" | "untrusted" | "injection"

export interface Note {
  id: string
  at: string
  /** The session that wrote it, or "you". */
  by: string
  text: string
  taint: Taint
}

export const MAX_NOTES = 200
export const MAX_NOTE = 1000

/**
 * The project a folder belongs to: the top of its repository, and for a worktree the main repository it came from,
 * so sessions in different worktrees of one project share its notes. A folder outside any repository is its own.
 */
export function projectRootOf(cwd: string): string {
  let dir = path.resolve(cwd)
  for (;;) {
    const git = path.join(dir, ".git")
    try {
      const st = fs.statSync(git)
      if (st.isDirectory()) return dir
      // A worktree: ".git" is a file naming <main>/.git/worktrees/<name>.
      const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(git, "utf8"))
      const gd = m?.[1]?.trim().replace(/\\/g, "/")
      const at = gd ? gd.toLowerCase().lastIndexOf("/.git/worktrees/") : -1
      return gd && at > 0 ? path.resolve(gd.slice(0, at)) : dir
    } catch {
      const up = path.dirname(dir)
      if (up === dir) return path.resolve(cwd)
      dir = up
    }
  }
}

/** The file a project's notes are kept in, by its real folder. */
export function notesFile(dataDir: string, projectRoot: string): string {
  let real = projectRoot
  try {
    real = fs.realpathSync(projectRoot)
  } catch {
    // keep the path as given
  }
  const key = crypto.createHash("sha256").update(path.resolve(real).toLowerCase()).digest("hex").slice(0, 24)
  return path.join(dataDir, "scratchpads", `${key}.json`)
}

export class Scratchpad {
  constructor(private readonly o: { dataDir: string; redact: (s: string) => string; now?: () => Date }) {}

  read(projectRoot: string): Note[] {
    try {
      const j = JSON.parse(fs.readFileSync(notesFile(this.o.dataDir, projectRoot), "utf8")) as { notes?: unknown }
      return (Array.isArray(j.notes) ? j.notes : []).filter(
        (n): n is Note => !!n && typeof (n as Note).id === "string" && typeof (n as Note).text === "string" && ["none", "untrusted", "injection"].includes((n as Note).taint),
      )
    } catch {
      return []
    }
  }

  /** Each project's writes, one after another, so two sessions adding at once never lose a note. */
  readonly #queue = new Map<string, Promise<unknown>>()

  #serial<T>(projectRoot: string, work: () => Promise<T>): Promise<T> {
    const key = notesFile(this.o.dataDir, projectRoot)
    const next = (this.#queue.get(key) ?? Promise.resolve()).then(work, work)
    this.#queue.set(key, next.catch(() => undefined))
    return next
  }

  async #save(projectRoot: string, notes: Note[]): Promise<void> {
    const file = notesFile(this.o.dataDir, projectRoot)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    // Retries the rename Windows refuses while a scanner or a reader holds the file.
    await writeFileAtomic(file, JSON.stringify({ version: 1, notes: notes.slice(-MAX_NOTES) }, null, 2))
  }

  /** Adds a note, redacted and cut to length; returns it, or nothing when it is empty. */
  add(projectRoot: string, by: string, text: string, taint: Taint): Promise<Note | undefined> {
    const clean = this.o.redact(text.trim()).slice(0, MAX_NOTE)
    if (!clean) return Promise.resolve(undefined)
    const note: Note = { id: crypto.randomUUID(), at: (this.o.now?.() ?? new Date()).toISOString(), by: by.slice(0, 100), text: clean, taint }
    return this.#serial(projectRoot, async () => {
      await this.#save(projectRoot, [...this.read(projectRoot), note])
      return note
    })
  }

  remove(projectRoot: string, id: string): Promise<boolean> {
    return this.#serial(projectRoot, async () => {
      const notes = this.read(projectRoot)
      const left = notes.filter((n) => n.id !== id)
      if (left.length === notes.length) return false
      await this.#save(projectRoot, left)
      return true
    })
  }
}

/** The notes as a session reads them, newest last, each marked with who wrote it and whether it is tainted. */
export function notesText(notes: Note[], self: string): string {
  if (!notes.length) return "The project's notes are empty."
  return notes
    .slice(-50)
    .map((n) => `- [${n.at.slice(0, 16).replace("T", " ")}] ${n.by === self ? "you (this session)" : n.by === "you" ? "the person" : `session ${n.by}`}${n.taint === "none" ? "" : ", written after reading untrusted content"}: ${n.text}`)
    .join("\n")
}

/** Whether reading these notes taints the reader: any note another session wrote while tainted. */
export const taints = (notes: Note[], self: string): boolean => notes.some((n) => n.by !== self && n.taint !== "none")
