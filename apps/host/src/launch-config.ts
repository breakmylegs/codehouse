import fs from "node:fs"
import path from "node:path"

/**
 * Dev servers a project names in .claude/launch.json, as Claude Code's desktop reads them: each configuration's name,
 * the command it runs (runtimeExecutable and runtimeArgs, or command) and the port it serves. Read tolerantly: comments
 * and trailing commas are allowed, and what is not understood is left out. Nothing here runs: the browser panel shows
 * each with its command, and Start sends that command to the session's terminal as yours, where you see it run.
 */
export interface LaunchConfig {
  name: string
  command: string
  port?: number
}

const MAX_FILE = 64 * 1024

/** A word for the command line: quoted when it has spaces or quotes in it. */
const word = (w: string) => (/^[\w@%+=:,./-]+$/.test(w) ? w : `"${w.replace(/(["\\$`])/g, "\\$1")}"`)

/** JSON with comments and trailing commas, as launch files are often written. */
function looseJson(text: string): unknown {
  let out = ""
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (inString) {
      out += c
      if (c === "\\") out += text[++i] ?? ""
      else if (c === '"') inString = false
    } else if (c === '"') {
      inString = true
      out += c
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++
      out += "\n"
    } else if (c === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2)
      if (i < 0) break
      i++
    } else out += c
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"))
}

export function parseLaunch(text: string): LaunchConfig[] {
  let doc: unknown
  try {
    doc = looseJson(text)
  } catch {
    return []
  }
  const list = (doc as { configurations?: unknown })?.configurations
  if (!Array.isArray(list)) return []
  const out: LaunchConfig[] = []
  for (const c of list.slice(0, 20)) {
    if (!c || typeof c !== "object") continue
    const o = c as Record<string, unknown>
    const exe = typeof o.runtimeExecutable === "string" ? o.runtimeExecutable : undefined
    const args = Array.isArray(o.runtimeArgs) ? o.runtimeArgs.filter((a): a is string => typeof a === "string") : []
    const command = exe ? [exe, ...args].map(word).join(" ") : typeof o.command === "string" ? o.command : ""
    if (!command.trim() || command.length > 1000 || /[\r\n]/.test(command)) continue
    const port = typeof o.port === "number" && Number.isInteger(o.port) && o.port > 0 && o.port < 65536 ? o.port : undefined
    const name = typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 80) : command.slice(0, 40)
    out.push({ name, command, ...(port ? { port } : {}) })
  }
  return out
}

/** The project's .claude/launch.json, at the session's folder, or nothing. */
export function readLaunch(cwd: string): LaunchConfig[] {
  const file = path.join(cwd, ".claude", "launch.json")
  try {
    const st = fs.statSync(file)
    if (!st.isFile() || st.size > MAX_FILE) return []
    return parseLaunch(fs.readFileSync(file, "utf8"))
  } catch {
    return []
  }
}
