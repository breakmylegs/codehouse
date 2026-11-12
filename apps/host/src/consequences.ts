/**
 * D-014, the consequence preview (Frontier build, Wave 4, the safe variant). Beside what G20 says a call would delete or
 * throw away, the request lists the other paths a shell command is likely to touch: what it moves or renames (and where
 * to), what it copies over, and the files it writes into (Set-Content, Out-File, tee, a > redirect). It is worked out
 * from the command's words alone; nothing runs before you decide. A path it cannot read (a variable, a pattern) is said
 * as such rather than guessed.
 */
import fs from "node:fs"
import path from "node:path"
import { commandsOf } from "./effects.js"

export interface Touch {
  path: string
  how: "moved" | "moved to" | "renamed" | "copied over" | "written" | "appended to"
  /** For a file it writes or copies over: whether it is there now (and so would be replaced). */
  exists?: boolean
}

const MOVERS = new Set(["mv", "move", "move-item", "mi"])
const RENAMERS = new Set(["ren", "rename", "rename-item", "rni"])
const COPIERS = new Set(["cp", "copy", "copy-item", "cpi", "xcopy", "robocopy"])
const WRITERS = new Set(["set-content", "sc", "out-file", "add-content", "ac", "tee", "tee-object"])
const UNREADABLE = /[$%`~*?]/

const plain = (w: string) => !w.startsWith("-") && !w.startsWith("/") || /^[A-Za-z]:[\\/]/.test(w) || /^\/[^-]/.test(w)

/** The paths a shell command would touch, other than what it deletes, in the order it names them. */
export function touchesOf(toolName: string, input: Record<string, unknown>, cwd: string): Touch[] {
  if (toolName !== "Bash" && toolName !== "PowerShell") return []
  const command = typeof input.command === "string" ? input.command : ""
  const out: Touch[] = []
  const add = (p: string, how: Touch["how"]) => {
    if (!p) return
    const shown = UNREADABLE.test(p) ? `${p} (a pattern or variable, not expanded)` : p
    const abs = UNREADABLE.test(p) ? undefined : path.resolve(cwd, p)
    const exists = abs !== undefined && (how === "written" || how === "copied over" || how === "moved to") ? fs.existsSync(abs) : undefined
    if (!out.some((t) => t.path === shown && t.how === how)) out.push({ path: shown, how, ...(exists !== undefined ? { exists } : {}) })
  }
  for (const words of commandsOf(command)) {
    const name = (words[0] ?? "").toLowerCase().replace(/\.exe$/, "")
    // Redirects into files, wherever they are: > file, >> file, or >file.
    for (let i = 0; i < words.length; i++) {
      const w = words[i]!
      const m = /^(\d?)(>>?)(.*)$/.exec(w)
      if (!m || m[1] === "2" || w === ">&2") continue
      const target = m[3] || words[i + 1]
      if (target && target !== "/dev/null" && target.toLowerCase() !== "$null" && target.toLowerCase() !== "nul") add(target, m[2] === ">>" ? "appended to" : "written")
    }
    const args: string[] = []
    for (let i = 1; i < words.length; i++) {
      const w = words[i]!
      if (/^\d?>>?/.test(w)) {
        if (/^\d?>>?$/.test(w)) i++
        continue
      }
      if (/^-(Destination|Path|LiteralPath|NewName|FilePath)$/i.test(w)) {
        const v = words[++i]
        if (v) args.push(`${w.toLowerCase()}=${v}`)
        continue
      }
      if (plain(w)) args.push(w)
    }
    const named = (k: string) => args.find((a) => a.startsWith(`-${k.toLowerCase()}=`))?.split("=").slice(1).join("=")
    const positional = args.filter((a) => !/^-[a-z]+=/.test(a))
    if (MOVERS.has(name)) {
      const dest = named("Destination") ?? positional.at(-1)
      const from = named("Path") ?? named("LiteralPath")
      const sources = from ? [from] : positional.slice(0, -1)
      for (const s of sources) add(s, "moved")
      if (dest) add(dest, "moved to")
    } else if (RENAMERS.has(name)) {
      const from = named("Path") ?? named("LiteralPath") ?? positional[0]
      const to = named("NewName") ?? positional[from === positional[0] ? 1 : 0]
      if (from) add(from, "renamed")
      if (to) add(to, "moved to")
    } else if (COPIERS.has(name)) {
      const dest = named("Destination") ?? positional.at(-1)
      if (dest && (positional.length > 1 || named("Destination"))) add(dest, "copied over")
    } else if (WRITERS.has(name)) {
      const target = named("Path") ?? named("FilePath") ?? named("LiteralPath") ?? positional[0]
      if (target) add(target, /^(add-content|ac)$/.test(name) || words.includes("-Append") || words.includes("-a") ? "appended to" : "written")
    }
  }
  return out.slice(0, 20)
}
