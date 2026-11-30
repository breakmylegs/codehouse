import fs from "node:fs"
import path from "node:path"
import { parse as parseYaml } from "yaml"
import { writeFileAtomic } from "@gatehouse/shared/node"
import { isAllowedMode } from "./safety.js"

/**
 * /agents: Claude Code's subagents, as files: the project's in .claude/agents and yours in the account's Claude Code
 * folder. Codehouse lists them, makes a new one for the project from the desktop, and stops a session that would load
 * one asking for a permission mode Codehouse never allows (invariant 3): a file's own `permissionMode` was not checked
 * before, only agents passed in the options. A new agent never carries a permission mode, and what it may do is still
 * decided for each call by the Approver.
 */
export interface AgentEntry {
  name: string
  description: string
  source: "project" | "user"
  /** From the project's folder, or the file's name in yours. */
  file: string
  model?: string
  tools?: string[]
  permissionMode?: string
  /** Why Codehouse will not run with it, or what could not be read. */
  problem?: string
}

const MAX_FILE = 256 * 1024
const NAME = /^[a-z][a-z0-9-]{0,40}$/
const WORD = /^[\w.:*()-]{1,80}$/

function mdFiles(dir: string): string[] {
  let names: string[]
  try {
    names = fs.readdirSync(dir)
  } catch {
    return []
  }
  return names.filter((n) => n.endsWith(".md")).slice(0, 200).map((n) => path.join(dir, n))
}

/** One agent file: its front matter's fields, tolerantly. */
export function parseAgent(text: string, fallbackName: string): Omit<AgentEntry, "source" | "file"> {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  let y: Record<string, unknown> = {}
  let problem: string | undefined
  if (fm)
    try {
      const v = parseYaml(fm[1]!) as unknown
      if (v && typeof v === "object" && !Array.isArray(v)) y = v as Record<string, unknown>
      else problem = "its front matter is not a set of fields"
    } catch {
      problem = "its front matter is not valid YAML"
    }
  else problem = "it has no front matter, so Claude Code does not load it"
  const tools =
    typeof y.tools === "string" ? y.tools.split(",").map((t) => t.trim()).filter(Boolean) : Array.isArray(y.tools) ? y.tools.filter((t): t is string => typeof t === "string") : undefined
  const mode = y.permissionMode
  const permissionMode = mode === undefined ? undefined : String(mode).slice(0, 40)
  if (permissionMode !== undefined && !isAllowedMode(permissionMode))
    problem = `it asks for the permission mode "${permissionMode}", which Codehouse never allows (only default, plan, acceptEdits and auto)`
  return {
    name: typeof y.name === "string" && y.name.trim() ? y.name.trim().slice(0, 80) : fallbackName,
    description: typeof y.description === "string" ? y.description.trim().slice(0, 500) : "",
    ...(typeof y.model === "string" ? { model: y.model.slice(0, 80) } : {}),
    ...(tools?.length ? { tools: tools.slice(0, 50) } : {}),
    ...(permissionMode !== undefined ? { permissionMode } : {}),
    ...(problem ? { problem } : {}),
  }
}

/** The project's agents and yours (in `configDir`, the account's Claude Code folder). */
export function listAgents(projectRoot: string, configDir: string | undefined): AgentEntry[] {
  const out: AgentEntry[] = []
  const read = (dir: string, source: AgentEntry["source"]) => {
    for (const file of mdFiles(dir)) {
      try {
        const st = fs.statSync(file)
        if (!st.isFile() || st.size > MAX_FILE) continue
        const a = parseAgent(fs.readFileSync(file, "utf8"), path.basename(file, ".md"))
        out.push({ ...a, source, file: source === "project" ? path.relative(projectRoot, file).split(path.sep).join("/") : path.basename(file) })
      } catch {
        // a file that cannot be read is not loaded by Claude Code either
      }
    }
  }
  read(path.join(projectRoot, ".claude", "agents"), "project")
  if (configDir) read(path.join(configDir, "agents"), "user")
  return out
}

/** The agents a session must not start with: those asking for a permission mode Codehouse never allows. */
export function forbiddenAgents(list: AgentEntry[]): AgentEntry[] {
  return list.filter((a) => a.permissionMode !== undefined && !isAllowedMode(a.permissionMode))
}

export interface NewAgent {
  name: string
  description: string
  prompt: string
  tools?: string[]
  model?: string
}

/** Why a new agent cannot be made as asked, or nothing. */
export function newAgentProblem(a: NewAgent): string | undefined {
  if (!NAME.test(a.name)) return "A name is lowercase letters, numbers and hyphens, starting with a letter, up to 41 characters."
  const d = a.description.trim()
  if (!d || d.length > 500 || /[\r\n]/.test(d)) return "A description is one line of up to 500 characters."
  if (!a.prompt.trim() || a.prompt.length > 20_000) return "Its instructions are up to 20,000 characters, and not empty."
  if (a.tools && (a.tools.length > 50 || a.tools.some((t) => !WORD.test(t)))) return "Tools are tool names, such as Read, Grep or Bash."
  if (a.model !== undefined && !WORD.test(a.model)) return "A model is one word, such as sonnet or opus."
  return undefined
}

/** Writes .claude/agents/<name>.md for the project, never over one there already. Returns its path from the project. */
export async function writeAgent(projectRoot: string, a: NewAgent): Promise<string> {
  const why = newAgentProblem(a)
  if (why) throw new Error(why)
  const dir = path.join(projectRoot, ".claude", "agents")
  const file = path.join(dir, `${a.name}.md`)
  if (fs.existsSync(file)) throw new Error(`There is already an agent called ${a.name} in this project.`)
  const q = (s: string) => JSON.stringify(s)
  const lines = [
    "---",
    `name: ${a.name}`,
    `description: ${q(a.description.trim())}`,
    ...(a.tools?.length ? [`tools: ${a.tools.join(", ")}`] : []),
    ...(a.model ? [`model: ${a.model}`] : []),
    "---",
    "",
    a.prompt.trim(),
    "",
  ]
  fs.mkdirSync(dir, { recursive: true })
  await writeFileAtomic(file, lines.join("\n"))
  return path.relative(projectRoot, file).split(path.sep).join("/")
}
