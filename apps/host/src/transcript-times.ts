import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import readline from "node:readline"
import { claudeProjectSlug } from "./memory-dir.js"

/**
 * Owner, 22 Dec: "On CNW the time stamps of all the messages don't match ... They come back as the current time the
 * session was viewed." The SDK's getSessionMessages leaves out when each message was written, so a conversation read
 * back showed every message at the time it was read. Claude Code's own transcript keeps it, one line per entry with its
 * uuid and timestamp; this reads those, nothing else, and is only ever used to add the time to a message read back.
 */

/** Claude Code's transcript of a session: its project folder first, then any project folder (a name cut short). */
export function transcriptFile(
  sessionId: string,
  cwd?: string,
  configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"),
): string | undefined {
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return undefined
  const projects = path.join(configDir, "projects")
  const name = `${sessionId}.jsonl`
  if (cwd) {
    const f = path.join(projects, claudeProjectSlug(cwd), name)
    if (fs.existsSync(f)) return f
  }
  try {
    for (const d of fs.readdirSync(projects)) {
      const f = path.join(projects, d, name)
      if (fs.existsSync(f)) return f
    }
  } catch {
    // no projects folder: no times
  }
  return undefined
}

/**
 * Owner, 27 Dec (CNW took 1 to 2 minutes to show a long conversation): each file's times are kept, and a later read
 * takes only what was added since (Claude Code only adds to the end). A file that got shorter is read again from the
 * start. At most a few files are kept.
 */
const kept = new Map<string, { size: number; times: Map<string, string> }>()
const KEEP_FILES = 8
// Claude Code writes an entry's uuid and its timestamp next to each other, at its top level; a line where they are not
// is read as JSON, unless it is very long (a large tool result), where no entry of ours is lost by passing it over.
const PAIR = /"uuid":"([0-9a-f-]{36})","timestamp":"([^"]{10,40})"/
const MAX_PARSE = 256 * 1024
/** A string that does not keep the one it was cut from alive. */
const own = (s: string): string => Buffer.from(s, "utf8").toString("utf8")

/** Each entry's uuid and when it was written, read a line at a time. A line that is not JSON is passed over. */
export async function messageTimes(file: string | undefined): Promise<Map<string, string>> {
  if (!file) return new Map()
  let size: number
  try {
    size = fs.statSync(file).size
  } catch {
    return new Map()
  }
  const had = kept.get(file)
  const times = had && had.size <= size ? had.times : new Map<string, string>()
  // From a little before where the last read ended, so a line that was still being written then is read whole now.
  const start = had && had.size <= size ? Math.max(0, had.size - 64 * 1024) : 0
  if (start < size && !(had && had.size === size)) {
    try {
      const lines = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8", start }), crlfDelay: Infinity })
      for await (const line of lines) {
        if (!line.includes('"timestamp"')) continue
        const m = PAIR.exec(line)
        if (m && !Number.isNaN(Date.parse(m[2]!))) {
          // Copies of their own (owner, 27 Dec: Codehouse ran out of memory three times after 2.0.980). A match is a
          // slice of its line, and V8 keeps the whole line, tool output and all, alive behind a slice; kept, the times
          // of one 354 MB conversation held 719 MB.
          times.set(own(m[1]!), own(m[2]!))
          continue
        }
        if (line.length > MAX_PARSE) continue
        try {
          const o = JSON.parse(line) as { uuid?: unknown; timestamp?: unknown }
          if (typeof o.uuid === "string" && typeof o.timestamp === "string" && !Number.isNaN(Date.parse(o.timestamp)))
            times.set(o.uuid, o.timestamp)
        } catch {
          // a line being written, or not an entry
        }
      }
    } catch {
      // unreadable: the messages go without their times
      return times
    }
  }
  kept.delete(file)
  kept.set(file, { size, times })
  while (kept.size > KEEP_FILES) kept.delete(kept.keys().next().value!)
  return times
}
