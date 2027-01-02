/**
 * N35 (Everworld R-442 and R-450, owner FI-124 to FI-128): which sessions Everworld HQ manages on this computer. Kept in
 * `hq-managed.json` in Codehouse's data folder, which no session may write (the floor), and set by Everworld: for now a
 * default for this node, later through HQ (N26). It is never a Settings field.
 *
 * - `hqFolder`: the programme session's folder; it and everything below it are HQ-managed.
 * - `acquired`: other folders (and conversation ids) of businesses HQ has acquired, today this Codehouse.
 *
 * On a computer without Everworld's folder nothing is written, and Codehouse behaves as any install.
 */
import fs from "node:fs"
import path from "node:path"

export interface HqManaged {
  hqFolder?: string
  acquired: string[]
}

const FILE = "hq-managed.json"
/** Everworld R-450 answer 1: this node's default, used only when its folder is here. */
const NODE_DEFAULT = { hqFolder: "C:\\ClaudeDev\\EverworldGames", acquired: ["C:\\ClaudeDev\\Codehouse", "C:\\ClaudeDev\\HomeServices"] }
/**
 * N38 (Everworld, 2 Jan 2027): Home Services joins this node's default, so HQ can show it. Added once to a file this
 * node's default wrote before it (version 1, same HQ folder), and never to one Everworld set otherwise.
 */
const ADDED_V2 = ["C:\\ClaudeDev\\HomeServices"]

const norm = (p: string) => path.resolve(p).replace(/[\\/]+$/, "").toLowerCase()

/** Whether `cwd` is `folder` or below it. */
export function within(cwd: string, folder: string): boolean {
  const c = norm(cwd)
  const f = norm(folder)
  return c === f || c.startsWith(`${f}${path.sep}`) || c.startsWith(`${f}/`)
}

export function readHqManaged(dataDir: string): HqManaged {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir, FILE), "utf8")) as { hqFolder?: unknown; acquired?: unknown }
    return {
      ...(typeof raw.hqFolder === "string" && raw.hqFolder ? { hqFolder: raw.hqFolder } : {}),
      acquired: Array.isArray(raw.acquired) ? raw.acquired.filter((x): x is string => typeof x === "string" && x.length > 0).slice(0, 50) : [],
    }
  } catch {
    return { acquired: [] }
  }
}

/** Writes this node's default once, when there is no file yet and Everworld's folder is on this computer. */
export function seedHqManaged(dataDir: string, exists: (p: string) => boolean = fs.existsSync): HqManaged {
  const file = path.join(dataDir, FILE)
  const write = (o: Record<string, unknown>) => {
    fs.mkdirSync(dataDir, { recursive: true })
    const tmp = `${file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(o, null, 2) + "\n")
    fs.renameSync(tmp, file)
  }
  if (!exists(NODE_DEFAULT.hqFolder)) return readHqManaged(dataDir)
  if (!fs.existsSync(file)) {
    write({ version: 2, ...NODE_DEFAULT })
    return readHqManaged(dataDir)
  }
  // Tolerant: everything else in the file is kept, and only added to.
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>
    if (raw.version === 1 && raw.hqFolder === NODE_DEFAULT.hqFolder && Array.isArray(raw.acquired)) {
      const have = new Set((raw.acquired as unknown[]).filter((x): x is string => typeof x === "string").map((x) => x.toLowerCase()))
      write({ ...raw, version: 2, acquired: [...(raw.acquired as unknown[]), ...ADDED_V2.filter((a) => !have.has(a.toLowerCase()))] })
    }
  } catch {
    // Unreadable: left as it is, and read as nothing HQ manages.
  }
  return readHqManaged(dataDir)
}

/** How a session belongs to HQ, or undefined for one that does not. */
export function hqKind(s: { cwd: string; unattended?: boolean }, m: HqManaged): "programme" | "worker" | "hq" | "acquired" | undefined {
  if (m.hqFolder && within(s.cwd, m.hqFolder)) {
    if (s.unattended) return "worker"
    return norm(s.cwd) === norm(m.hqFolder) ? "programme" : "hq"
  }
  if (m.acquired.some((a) => within(s.cwd, a))) return "acquired"
  return undefined
}
