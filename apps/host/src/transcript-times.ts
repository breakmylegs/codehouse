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

/** Each entry's uuid and when it was written, read a line at a time. A line that is not JSON is passed over. */
export async function messageTimes(file: string | undefined): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!file) return out
  try {
    const lines = readline.createInterface({ input: fs.createReadStream(file, "utf8"), crlfDelay: Infinity })
    for await (const line of lines) {
      if (!line.includes('"timestamp"')) continue
      try {
        const o = JSON.parse(line) as { uuid?: unknown; timestamp?: unknown }
        if (typeof o.uuid === "string" && typeof o.timestamp === "string" && !Number.isNaN(Date.parse(o.timestamp)))
          out.set(o.uuid, o.timestamp)
      } catch {
        // a line being written, or not an entry
      }
    }
  } catch {
    // unreadable: the messages go without their times
  }
  return out
}
