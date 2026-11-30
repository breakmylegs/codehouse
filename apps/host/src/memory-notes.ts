import fs from "node:fs"
import path from "node:path"
import { redactString } from "@gatehouse/policy"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { HostAudit } from "./hostaudit.js"
import { INSTRUCTIONS_RULE, type InstructionPins } from "./instruction-pins.js"
import { TestLocks } from "./test-locks.js"

/**
 * Memory for a coding session, as Claude Code's # and /memory: a note you type with # goes into the project's CLAUDE.md
 * under "Notes from you", through D-059 like a lesson (refused while what the project tells Claude has a change from
 * outside Codehouse you have not reviewed, recorded before it is written, and CLAUDE.md pinned again as written). /memory
 * shows CLAUDE.md and what Claude Code keeps in its own memory for this project and account, read only and redacted.
 */
export const NOTE_HEADING = "## Notes from you"
const MAX_NOTE = 500
const MAX_FILE = 64 * 1024

const claudeMdOf = (cwd: string) => path.join(TestLocks.rootOf(cwd), "CLAUDE.md")
const read = (file: string) => {
  try {
    return fs.readFileSync(file, "utf8")
  } catch {
    return ""
  }
}

/** CLAUDE.md with one more note under its heading, made when there is none. */
export function withNote(claudeMd: string, note: string): string {
  const item = `- ${note}`
  const eol = claudeMd.includes("\r\n") ? "\r\n" : "\n"
  const lines = claudeMd ? claudeMd.replace(/(\r?\n)+$/, "").split(/\r?\n/) : []
  const at = lines.indexOf(NOTE_HEADING)
  if (at < 0) return [...lines, ...(lines.length ? [""] : []), NOTE_HEADING, "", item, ""].join(eol)
  let end = at + 1
  while (end < lines.length && !/^#{1,2} /.test(lines[end]!)) end++
  while (end > at + 1 && !lines[end - 1]!.trim()) end--
  return [...lines.slice(0, end), item, ...lines.slice(end), ""].join(eol)
}

/** Why a note cannot go into CLAUDE.md as typed, or nothing. */
export function noteProblem(note: string, terms: string[] = []): string | undefined {
  if (!note || note.length > MAX_NOTE || /[\r\n]/.test(note)) return `A note is one line of up to ${MAX_NOTE} characters.`
  // CLAUDE.md is read by every session here and is often committed, so nothing that looks like a secret goes in.
  if (redactString(note, { terms }) !== note) return "That looks like it holds a secret or a term you redact, so it was not added to CLAUDE.md."
  return undefined
}

export async function addNote(o: {
  pins: InstructionPins
  audit: Pick<HostAudit, "record">
  cwd: string
  session: string
  note: string
  terms?: string[]
}): Promise<{ file: string } | string> {
  const note = o.note.replace(/^#+\s*/, "").trim()
  const why = noteProblem(note, o.terms)
  if (why) return why
  const outside = await o.pins.changedOutside(o.cwd)
  if (outside.length) return `What this project tells Claude changed outside Codehouse (${outside.slice(0, 3).join(", ")}). Review and approve that first.`
  const file = claudeMdOf(o.cwd)
  const written = await o.audit.record({
    session: o.session,
    event: "instruction_noted",
    channel: "desktop",
    tool: "instructions",
    cwd: o.cwd,
    input: { file: "CLAUDE.md", note },
    verdict: { outcome: "allow", ruleId: INSTRUCTIONS_RULE, reason: "You added a note to CLAUDE.md with #.", risk: 0, decidedBy: "human-desktop", policyHash: "" },
    latencyMs: 0,
  })
  if (!written) return "It could not be recorded, so CLAUDE.md was not changed."
  await writeFileAtomic(file, withNote(read(file), note))
  await o.pins.repin(o.cwd, ["CLAUDE.md"])
  return { file: "CLAUDE.md" }
}

/** Claude Code's name for a project's folder under projects/: every character but letters and digits as a hyphen. */
export const projectSlug = (cwd: string) => path.resolve(cwd).replace(/[^A-Za-z0-9]/g, "-")

export interface MemoryView {
  claudeMd?: string
  /** Claude Code's own memory for this project and account: each file's name and words, redacted. */
  auto: Array<{ name: string; text: string }>
}

/** What /memory shows: the project's CLAUDE.md and the files in Claude Code's memory folder for it, redacted. */
export function readMemory(cwd: string, configDir: string, redact: (t: string) => string): MemoryView {
  const md = read(claudeMdOf(cwd))
  const auto: MemoryView["auto"] = []
  const slugs = new Set([projectSlug(cwd)])
  try {
    slugs.add(projectSlug(fs.realpathSync(cwd)))
  } catch {
    // a folder that is gone has no memory either
  }
  for (const slug of slugs) {
    const dir = path.join(configDir, "projects", slug, "memory")
    let names: string[] = []
    try {
      names = fs.readdirSync(dir).filter((n) => n.endsWith(".md")).sort()
    } catch {
      continue
    }
    for (const name of names.slice(0, 50)) {
      try {
        const file = path.join(dir, name)
        const st = fs.lstatSync(file)
        if (!st.isFile() || st.size > MAX_FILE) continue
        auto.push({ name, text: redact(fs.readFileSync(file, "utf8")) })
      } catch {
        // unreadable: left out
      }
    }
  }
  return { ...(md ? { claudeMd: redact(md) } : {}), auto }
}
