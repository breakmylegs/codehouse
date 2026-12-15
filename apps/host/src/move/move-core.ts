/**
 * ADR 0089 (owner, 15 Dec): moving Codehouse to another computer through Neighbourhood Watch. The pure parts: the
 * one-time code (100 random bits, shown only on the old computer's desktop), the key and the move's id from it, the
 * sealed parts CNW keeps, the bundle's shape, and the fixed list of what may move and where each file may land.
 * Nothing here reads the Claude sign-in: no area, pattern or secret names it, and a test holds that true.
 */
import crypto from "node:crypto"
import path from "node:path"

/** The most one sealed part may be, encoded, as CNW's sync box allows. */
export const PART_BYTES = 384 * 1024
/** The most a whole move may be, before sealing. */
export const MAX_MOVE_BYTES = 256 * 1024 * 1024
/** One file bigger than this is left out and named in the move's summary. */
export const MAX_FILE_BYTES = 32 * 1024 * 1024
/** A move nobody collects is deleted after this. */
export const MOVE_TTL_MS = 24 * 60 * 60_000

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0, O, 1, I: easy to read out and type

/** A new one-time code: 20 characters of 5 bits each (100 bits), in five groups of four. */
export function newMoveCode(random: (n: number) => Buffer = crypto.randomBytes): string {
  const b = random(20)
  const chars = [...b].map((x) => ALPHABET[x & 31]!)
  return [0, 4, 8, 12, 16].map((i) => chars.slice(i, i + 4).join("")).join("-")
}

/** The code as typed: upper case, without spaces or dashes; undefined unless it is 20 characters of the alphabet. */
export function normaliseCode(typed: string): string | undefined {
  const c = typed.toUpperCase().replace(/[\s-]/g, "")
  return c.length === 20 && [...c].every((ch) => ALPHABET.includes(ch)) ? c : undefined
}

/** The key and the move's id from the code: the id is all CNW ever sees, and says nothing of the key. */
export function moveKeys(code: string): { key: Buffer; id: string } {
  const material = crypto.scryptSync(code, "codehouse-move-v1", 64, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
  return { key: material.subarray(0, 32), id: crypto.createHash("sha256").update(material.subarray(32)).digest("base64url").slice(0, 32) }
}

/** AES-256-GCM, with the move's id and the part's number as associated data, so parts cannot be swapped. */
export function sealPart(key: Buffer, id: string, n: number, plain: Buffer): string {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv("aes-256-gcm", key, iv)
  c.setAAD(Buffer.from(`codehouse-move:${id}:${n}`))
  const ct = Buffer.concat([c.update(plain), c.final()])
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), ct]).toString("base64url")
}

export function openPart(key: Buffer, id: string, n: number, blob: string): Buffer | undefined {
  try {
    const b = Buffer.from(blob, "base64url")
    if (b[0] !== 1 || b.length < 29) return undefined
    const d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(1, 13))
    d.setAAD(Buffer.from(`codehouse-move:${id}:${n}`))
    d.setAuthTag(b.subarray(13, 29))
    return Buffer.concat([d.update(b.subarray(29)), d.final()])
  } catch {
    return undefined
  }
}

/** The text a move request to CNW is signed over with the computer's paired key. */
export function moveSignText(r: { computer: string; at: number; nonce: string; op: "put" | "get" | "delete"; id: string; part: number; of?: number; blob?: string }): string {
  const h = crypto.createHash("sha256").update(r.blob ?? "").digest("hex")
  return `cnw-move:1|${r.computer}|${r.at}|${r.nonce}|${r.op}|${r.id}|${r.part}|${r.of ?? -1}|${h}`
}

/** Where a moved file may land: Codehouse's data folder, your rules' folder, project rules, rule packs, Claude Code's
 * project folders (a session's conversation and memory), and the SSH folder (only for a ticked secret). */
export type Area = "data" | "rules" | "overlay" | "packs" | "claude" | "ssh" | "skills"

/** The files of each area that may move, by their path inside it (forward slashes). Nothing else is taken or written. */
const ALLOWED: Record<Area, RegExp[]> = {
  data: [
    /^(config|state|sessions|open-sessions|handovers|links|skills|mcp-servers|effort|energy|usage|prompts)\.json$/,
    /^mcp-servers\/[^/]+(\/[^/]+)*$/,
    /^memory\/[^/]+(\/[^/]+)*$/,
    /^projects\/[^/]+(\/[^/]+)*$/,
    /^chats?\/[^/]+(\/[^/]+)*$/,
    /^prompts?\/[^/]+(\/[^/]+)*$/,
  ],
  rules: [/^rules\.(user|local)\.yaml$/, /^rules\.local\.meta\.json$/],
  overlay: [/^[^/]+\.ya?ml$/i],
  packs: [/^[^/]+\.(ya?ml|sig)$/i],
  // A project's folder as Claude Code names it, then a conversation or its memory folder.
  claude: [/^[A-Za-z0-9-]+\/[0-9a-f-]{36}\.jsonl$/, /^[A-Za-z0-9-]+\/memory\/[^/]+(\/[^/]+)*$/],
  ssh: [/^config$/, /^known_hosts$/, /^[^/]+$/],
  // ADR 0090: your own Claude skills, a folder each with its SKILL.md and files.
  skills: [/^[^/]+(\/[^/]+)+$/],
}

/** Never, in any area, whatever a pattern says: the Claude sign-in, tokens of its, and this computer's own identity. */
const NEVER = [/credentials\.json$/i, /(^|\/)\.claude\.json$/i, /oauth/i, /^neighbourhood-watch\.(key|json)$/, /^machine-id$/, /anchor-key/, /\.sealed$/]

/** Whether a path inside an area may move: relative, without "..", on the area's list, and never on the never list. */
export function allowedPath(area: Area, rel: string): boolean {
  if (!rel || rel.includes("\0") || rel.includes("\\") || path.posix.isAbsolute(rel) || /^[A-Za-z]:/.test(rel)) return false
  const norm = path.posix.normalize(rel)
  if (norm !== rel || norm.startsWith("../") || norm.split("/").includes("..") || norm.split("/").some((p) => p === "" || p === ".")) return false
  if (NEVER.some((r) => r.test(norm))) return false
  return ALLOWED[area].some((r) => r.test(norm))
}

/** Claude Code's name for a project's folder: every character that is not a letter or digit becomes "-". */
export function claudeProjectName(cwd: string): string {
  return cwd.replace(/[^A-Za-z0-9]/g, "-")
}

/** The secrets a move can carry, by name; each is listed on both desktops and applied only if ticked there. */
export const SEALED_SECRETS = ["slack.sealed", "ntfy.sealed", "update-token.sealed", "cli-token.sealed"] as const

export interface MovedFile {
  area: Area
  rel: string
  /** The file's bytes, base64. */
  b64: string
}

export interface MovedSecret {
  /** What it is, as both desktops list it. */
  name: string
  kind: "sealed" | "gh" | "ssh"
  /** For sealed: the file it is sealed into; for ssh: the file in the SSH folder. */
  target?: string
  /** The secret itself, base64; only ever inside the sealed bundle. */
  b64: string
}

export interface SessionBrief {
  id: string
  title: string
  cwd: string
  state: string
  /** The last handover note, Claude's last reply, or both, short. */
  brief: string
}

export interface MoveBundle {
  v: 1
  from: string
  at: string
  files: MovedFile[]
  sessions: SessionBrief[]
  secrets: MovedSecret[]
  /** What was left out, and why (too big, unreadable). */
  skipped: string[]
}

/** Splits the sealed bundle into parts CNW keeps. */
export function sealBundle(key: Buffer, id: string, b: MoveBundle): string[] {
  const plain = Buffer.from(JSON.stringify(b), "utf8")
  const parts: string[] = []
  const per = Math.floor((PART_BYTES * 3) / 4) - 64
  for (let off = 0, n = 0; off < plain.length || n === 0; off += per, n++) parts.push(sealPart(key, id, n, plain.subarray(off, off + per)))
  return parts
}

/** The bundle from its parts, or undefined when any part is wrong, missing or out of order. */
export function openBundle(key: Buffer, id: string, parts: string[]): MoveBundle | undefined {
  const plains: Buffer[] = []
  for (const [n, p] of parts.entries()) {
    const o = openPart(key, id, n, p)
    if (!o) return undefined
    plains.push(o)
  }
  try {
    const b = JSON.parse(Buffer.concat(plains).toString("utf8")) as MoveBundle
    if (b.v !== 1 || !Array.isArray(b.files) || !Array.isArray(b.sessions) || !Array.isArray(b.secrets)) return undefined
    return b
  } catch {
    return undefined
  }
}
