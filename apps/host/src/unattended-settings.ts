/**
 * R-506 (1 Jan 2027): a session no one watches (a routine) gets its folder's own `.claude/settings.json` as the SDK's
 * inline settings. Claude Code applies a project's allow rules only in a folder someone has trusted, and an SDK session
 * never shows that question, so without this a routine's allows never applied (tested on Fury, 1 Jan: every allow asked,
 * every deny held; passed inline, the allows held). Read once, as the session starts: nothing the session does later
 * changes what it was given. A file that is missing, unreadable or not a JSON object gives nothing, so the session has
 * only what Claude Code itself loads, which for a routine means it refuses whatever would ask.
 */
import fs from "node:fs"
import path from "node:path"

/** Larger than any real settings file; a bigger one is not read. */
const MAX_BYTES = 1024 * 1024

export function unattendedSettings(cwd: string, log?: (line: string) => void): Record<string, unknown> | undefined {
  const file = path.join(cwd, ".claude", "settings.json")
  try {
    const st = fs.statSync(file)
    if (!st.isFile() || st.size > MAX_BYTES) return undefined
    const v = JSON.parse(fs.readFileSync(file, "utf8")) as unknown
    if (!v || typeof v !== "object" || Array.isArray(v)) {
      log?.(`unattended settings: ${file} is not a JSON object, so none were passed`)
      return undefined
    }
    return v as Record<string, unknown>
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") log?.(`unattended settings: ${file} could not be read (${(e as Error).message})`)
    return undefined
  }
}
