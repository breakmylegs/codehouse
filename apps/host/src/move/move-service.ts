/**
 * ADR 0089 (owner, 15 Dec): moving Codehouse to another computer through Neighbourhood Watch. The old computer's desktop
 * sends: it gathers what may move (move-core.ts's fixed list), seals it under a one-time code and puts it in CNW's
 * move box in parts. The new computer's desktop receives: the code, then a summary of everything in the move, then
 * Apply, which writes each file to its own place (keeping what was there beside it), seals each ticked secret again
 * for this computer, and deletes CNW's copy. Secrets go only when ticked on both desktops, and never the Claude sign-in.
 */
import { execFile, spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { HostAudit } from "../hostaudit.js"
import {
  allowedPath,
  claudeProjectName,
  MAX_FILE_BYTES,
  MAX_MOVE_BYTES,
  moveKeys,
  newMoveCode,
  normaliseCode,
  openBundle,
  SEALED_SECRETS,
  sealBundle,
  type Area,
  type MoveBundle,
  type MovedFile,
  type MovedSecret,
  type SessionBrief,
} from "./move-core.js"

export interface MoveDirs {
  /** Codehouse's data folder. */
  data: string
  /** The folder your rules files are in. */
  rules: string
  overlay: string
  packs: string
  /** Claude Code's project folders (~/.claude/projects): conversations and memory only. */
  claude: string
  /** The SSH folder (~/.ssh), for a ticked secret only. */
  ssh: string
  /** Your own Claude skills (~/.claude/skills), ADR 0090. */
  skills?: string
}

export interface MoveDeps {
  dirs: MoveDirs
  cnw: { move: (op: "put" | "get" | "delete", id: string, part: number, extra?: { blob?: string; of?: number }) => Promise<{ status: number; json: Record<string, unknown> }> }
  /** Codehouse's own sealing for this user (DPAPI or the Keychain). */
  seal: (plain: Buffer) => Promise<Buffer>
  open: (sealed: Buffer) => Promise<Buffer>
  /** The GitHub command line's sign-in: read it, and sign in with it. Undefined where gh is not installed. */
  gh?: { token: () => Promise<string | undefined>; login: (token: string) => Promise<void> }
  audit: Pick<HostAudit, "record">
  log: (line: string) => void
  /** What this computer calls itself. */
  name: string
}

/** What the new computer's desktop is shown before Apply: never a secret's value. */
export interface MoveSummary {
  from: string
  at: string
  settings: string[]
  mcpServers: string[]
  sessions: Array<SessionBrief & { folderHere: boolean }>
  secrets: Array<{ name: string; kind: MovedSecret["kind"] }>
  skipped: string[]
  bytes: number
}

const exec = (cmd: string, args: string[]) =>
  new Promise<string | undefined>((resolve) => execFile(cmd, args, { windowsHide: true, timeout: 20_000 }, (e, out) => resolve(e ? undefined : String(out))))

/** The GitHub command line, through its own commands: its token is read and given only through them. */
export const ghCli: NonNullable<MoveDeps["gh"]> = {
  token: async () => (await exec("gh", ["auth", "token"]))?.trim() || undefined,
  login: (token) =>
    new Promise<void>((resolve, reject) => {
      const p = spawn("gh", ["auth", "login", "--with-token"], { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] })
      let err = ""
      p.stderr.on("data", (d: Buffer) => (err += String(d)))
      p.on("error", reject)
      p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(err.trim().slice(0, 200) || `gh stopped with code ${code}`))))
      p.stdin.end(token)
    }),
}

function walk(root: string, rel = ""): string[] {
  let out: string[] = []
  let names: fs.Dirent[]
  try {
    names = fs.readdirSync(path.join(root, rel), { withFileTypes: true })
  } catch {
    return []
  }
  for (const d of names) {
    const r = rel ? `${rel}/${d.name}` : d.name
    if (d.isDirectory()) out = out.concat(walk(root, r))
    else if (d.isFile()) out.push(r)
  }
  return out
}

function readJson<T>(file: string): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T
  } catch {
    return undefined
  }
}

/** Claude's last reply in a conversation, short, for a session's brief. */
function lastReply(jsonl: string): string {
  try {
    const lines = fs.readFileSync(jsonl, "utf8").trimEnd().split("\n").slice(-200).reverse()
    for (const l of lines) {
      const m = JSON.parse(l) as { type?: string; message?: { content?: Array<{ type?: string; text?: string }> } }
      if (m.type !== "assistant") continue
      const t = m.message?.content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join(" ").trim()
      if (t) return t.slice(0, 800)
    }
  } catch {
    /* no conversation to read */
  }
  return ""
}

export class MoveService {
  readonly #d: MoveDeps
  /** The move received and opened, waiting for Apply, and its id in CNW's box. */
  #pending: { bundle: MoveBundle; id: string; parts: number } | undefined

  constructor(d: MoveDeps) {
    this.#d = d
  }

  /** Everything that may move from this computer, from the fixed list; secrets only when asked. */
  async collect(o: { secrets: boolean }): Promise<MoveBundle> {
    const { dirs } = this.#d
    const files: MovedFile[] = []
    const skipped: string[] = []
    let total = 0
    const take = (area: Area, root: string, rel: string) => {
      if (!allowedPath(area, rel)) return
      const full = path.join(root, ...rel.split("/"))
      let st: fs.Stats
      try {
        st = fs.statSync(full)
      } catch {
        return
      }
      if (!st.isFile()) return
      if (st.size > MAX_FILE_BYTES || total + st.size > MAX_MOVE_BYTES) return void skipped.push(`${area}/${rel} (${Math.round(st.size / 1048576)} MB, too big to move)`)
      total += st.size
      files.push({ area, rel, b64: fs.readFileSync(full).toString("base64") })
    }
    for (const rel of walk(dirs.data)) take("data", dirs.data, rel)
    for (const rel of walk(dirs.rules).filter((r) => !r.includes("/"))) take("rules", dirs.rules, rel)
    for (const rel of walk(dirs.overlay).filter((r) => !r.includes("/"))) take("overlay", dirs.overlay, rel)
    for (const rel of walk(dirs.packs).filter((r) => !r.includes("/"))) take("packs", dirs.packs, rel)
    if (dirs.skills) for (const rel of walk(dirs.skills)) take("skills", dirs.skills, rel)

    // Each open session: its conversation and its project's memory, and a brief.
    const open = readJson<{ sessions?: Array<{ id: string; cwd: string; sdkSessionId?: string; running?: boolean }> }>(path.join(dirs.data, "open-sessions.json"))?.sessions ?? []
    const titles = readJson<{ sessions?: Record<string, { title?: string }> }>(path.join(dirs.data, "sessions.json"))?.sessions ?? {}
    const handovers = readJson<{ folders?: Record<string, Array<{ at: string; state: string; next?: string[] }>> }>(path.join(dirs.data, "handovers.json"))?.folders ?? {}
    const sessions: SessionBrief[] = []
    const memoryDone = new Set<string>()
    for (const s of open) {
      const project = claudeProjectName(s.cwd)
      const convo = s.sdkSessionId ? `${project}/${s.sdkSessionId}.jsonl` : undefined
      if (convo) take("claude", dirs.claude, convo)
      if (!memoryDone.has(project)) {
        memoryDone.add(project)
        for (const rel of walk(dirs.claude, `${project}/memory`)) take("claude", dirs.claude, rel)
      }
      const notes = Object.entries(handovers).find(([folder]) => path.resolve(folder).toLowerCase() === path.resolve(s.cwd).toLowerCase())?.[1] ?? []
      const note = [...notes].sort((a, b) => b.at.localeCompare(a.at))[0]
      const reply = convo ? lastReply(path.join(dirs.claude, ...convo.split("/"))) : ""
      const brief = [note ? `Handover (${note.at.slice(0, 10)}): ${note.state}${note.next?.length ? ` Next: ${note.next.join("; ")}` : ""}` : "", reply ? `Claude's last reply: ${reply}` : ""].filter(Boolean).join("\n").slice(0, 2000)
      sessions.push({ id: s.id, title: (s.sdkSessionId && titles[s.sdkSessionId]?.title) || path.basename(s.cwd), cwd: s.cwd, state: s.running ? "working" : "open", brief })
    }

    const secrets: MovedSecret[] = []
    if (o.secrets) {
      for (const name of SEALED_SECRETS) {
        const file = path.join(dirs.data, name)
        if (!fs.existsSync(file)) continue
        try {
          secrets.push({ name: name.replace(/\.sealed$/, ""), kind: "sealed", target: name, b64: (await this.#d.open(fs.readFileSync(file))).toString("base64") })
        } catch {
          skipped.push(`${name} (it could not be opened here)`)
        }
      }
      const gh = await this.#d.gh?.token().catch(() => undefined)
      if (gh) secrets.push({ name: "GitHub command line sign-in", kind: "gh", b64: Buffer.from(gh).toString("base64") })
      // The SSH keys your built MCP servers use (a server whose files run ssh), with the SSH config and known hosts.
      const usesSsh = walk(dirs.data, "mcp-servers").some((rel) => {
        try {
          return /\bssh\b/.test(fs.readFileSync(path.join(dirs.data, ...rel.split("/")), "utf8"))
        } catch {
          return false
        }
      })
      if (usesSsh) for (const name of this.#sshFiles()) secrets.push({ name: `SSH ${name}`, kind: "ssh", target: name, b64: fs.readFileSync(path.join(dirs.ssh, name)).toString("base64") })
    }
    return { v: 1, from: this.#d.name, at: new Date().toISOString(), files, sessions, secrets, skipped }
  }

  /** The SSH config, known hosts, the keys it names, and the usual default keys, with their public halves. */
  #sshFiles(): string[] {
    const { ssh } = this.#d.dirs
    const names = new Set(["config", "known_hosts", "id_ed25519", "id_ed25519.pub", "id_rsa", "id_rsa.pub", "id_ecdsa", "id_ecdsa.pub"])
    try {
      for (const m of fs.readFileSync(path.join(ssh, "config"), "utf8").matchAll(/^\s*IdentityFile\s+(.+)$/gim)) {
        const base = path.basename(m[1]!.trim().replace(/^"|"$/g, ""))
        names.add(base)
        names.add(`${base}.pub`)
      }
    } catch {
      /* no SSH config */
    }
    return [...names].filter((n) => allowedPath("ssh", n) && fs.existsSync(path.join(ssh, n)) && fs.statSync(path.join(ssh, n)).isFile())
  }

  /** The old computer's desktop: gather, seal, put in CNW's box. The code is returned once and kept nowhere. */
  async send(o: { secrets: boolean }): Promise<{ code: string; parts: number; files: number; sessions: number; secrets: string[]; skipped: string[] }> {
    const bundle = await this.collect(o)
    const code = newMoveCode()
    const { key, id } = moveKeys(normaliseCode(code)!)
    const parts = sealBundle(key, id, bundle)
    if (parts.length > 900) throw new Error("This move is too big for Neighbourhood Watch to carry (over 250 MB). Leave out large chats or artifacts and try again.")
    for (const [n, blob] of parts.entries()) {
      const r = await this.#d.cnw.move("put", id, n, { blob, of: parts.length })
      if (r.status !== 200) throw new Error(String(r.json.error ?? `Neighbourhood Watch did not take the move (${r.status}).`))
    }
    await this.#record("move_sent", { files: bundle.files.length, sessions: bundle.sessions.length, secrets: bundle.secrets.map((s) => s.name), parts: parts.length }, `This computer was sent to another one through Neighbourhood Watch${bundle.secrets.length ? `, with ${bundle.secrets.length} secret(s)` : ", without secrets"}.`)
    return { code, parts: parts.length, files: bundle.files.length, sessions: bundle.sessions.length, secrets: bundle.secrets.map((s) => s.name), skipped: bundle.skipped }
  }

  /** The new computer's desktop: the code, then the move from CNW, opened and summarised; nothing written yet. */
  async receive(typed: string): Promise<MoveSummary> {
    const code = normaliseCode(typed)
    if (!code) throw new Error("That is not a move code: it is 20 letters and digits, as the other computer shows it.")
    const { key, id } = moveKeys(code)
    const first = await this.#d.cnw.move("get", id, 0)
    if (first.status === 404) throw new Error("No move with that code is waiting. It may have expired (a day), or been collected.")
    if (first.status !== 200 || typeof first.json.blob !== "string") throw new Error(String(first.json.error ?? `Neighbourhood Watch answered ${first.status}.`))
    const of = Number(first.json.of)
    if (!Number.isInteger(of) || of < 1 || of > 2000) throw new Error("The move in Neighbourhood Watch is not whole.")
    const parts = [first.json.blob]
    for (let n = 1; n < of; n++) {
      const r = await this.#d.cnw.move("get", id, n)
      if (r.status !== 200 || typeof r.json.blob !== "string") throw new Error("A part of the move is missing.")
      parts.push(r.json.blob)
    }
    const bundle = openBundle(key, id, parts)
    if (!bundle) throw new Error("The move could not be opened: the code is wrong, or the move was changed.")
    this.#pending = { bundle, id, parts: of }
    await this.#record("move_received", { from: bundle.from, files: bundle.files.length, sessions: bundle.sessions.length, secrets: bundle.secrets.map((s) => s.name) }, `A move from ${bundle.from} was collected; nothing is applied until you choose Apply.`)
    return this.summary()!
  }

  summary(): MoveSummary | undefined {
    const p = this.#pending
    if (!p) return undefined
    const b = p.bundle
    return {
      from: b.from,
      at: b.at,
      settings: b.files.filter((f) => f.area !== "claude" && !f.rel.startsWith("mcp-servers/")).map((f) => `${f.area}/${f.rel}`),
      mcpServers: [...new Set(b.files.filter((f) => f.area === "data" && f.rel.startsWith("mcp-servers/")).map((f) => f.rel.split("/")[1]!))],
      sessions: b.sessions.map((s) => ({ ...s, folderHere: fs.existsSync(s.cwd) })),
      secrets: b.secrets.map((s) => ({ name: s.name, kind: s.kind })),
      skipped: b.skipped,
      bytes: b.files.reduce((n, f) => n + Math.floor((f.b64.length * 3) / 4), 0),
    }
  }

  /**
   * Apply: each file to its own place (a file already there kept beside it as .before-move), each ticked secret sealed
   * again for this computer, then CNW's copy deleted. Returns what was written and what could not be.
   */
  async apply(o: { secrets: string[] }): Promise<{ files: number; secrets: string[]; failed: string[]; sessionsWithoutFolder: string[]; restart: true }> {
    const p = this.#pending
    if (!p) throw new Error("Receive a move first.")
    const done = await this.applyBundle(p.bundle, o.secrets)
    await this.#d.cnw.move("delete", p.id, -1).catch(() => undefined)
    await this.#record("move_applied", { from: p.bundle.from, files: done.files, secrets: done.secrets, failed: done.failed.length }, `The move from ${p.bundle.from} was applied: ${done.files} file(s)${done.secrets.length ? `, ${done.secrets.length} secret(s) sealed again for this computer` : ""}.`)
    this.#pending = undefined
    return { ...done, restart: true }
  }

  /**
   * Writes a bundle here (ADR 0089, and ADR 0090's transfers): each file to its own place, staged when the running Host
   * keeps it in memory, a session's conversation, memory and skills straight to their folders; each named secret sealed
   * again for this computer. Says what was written and what could not be.
   */
  async applyBundle(bundle: MoveBundle, secretNames: string[]): Promise<{ files: number; secrets: string[]; failed: string[]; sessionsWithoutFolder: string[] }> {
    const p = { bundle }
    const o = { secrets: secretNames }
    const failed: string[] = []
    let files = 0
    const stage = path.join(this.#d.dirs.data, STAGE_DIR)
    for (const f of p.bundle.files) {
      if (!allowedPath(f.area, f.rel)) {
        failed.push(`${f.area}/${f.rel} (not a place a move may write)`)
        continue
      }
      // What the running Host keeps in memory is staged, and put in place at its next start, before it reads anything
      // (applyStagedMove); a session's conversation and memory go straight to Claude Code's folders.
      // Read from disk on every use (prompts, projects, memory, MCP servers), so written now; what the Host reads only at
      // start (settings, rules, the session list) is staged for its next start.
      const live = f.area === "claude" ? this.#d.dirs.claude : f.area === "skills" ? this.#d.dirs.skills : f.area === "data" && LIVE_DATA.test(f.rel) ? this.#d.dirs.data : undefined
      if (f.area === "skills" && !live) {
        failed.push(`${f.area}/${f.rel} (no skills folder here)`)
        continue
      }
      const dest = live ? path.join(live, ...f.rel.split("/")) : path.join(stage, f.area, ...f.rel.split("/"))
      try {
        if (fs.existsSync(dest)) fs.copyFileSync(dest, `${dest}.before-move`)
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        await writeFileAtomic(dest, Buffer.from(f.b64, "base64"))
        files++
      } catch (e) {
        failed.push(`${f.area}/${f.rel} (${(e as Error).message})`)
      }
    }
    const applied: string[] = []
    for (const s of p.bundle.secrets) {
      if (!o.secrets.includes(s.name)) continue
      try {
        const value = Buffer.from(s.b64, "base64")
        if (s.kind === "sealed") {
          if (!s.target || !(SEALED_SECRETS as readonly string[]).includes(s.target)) throw new Error("not a secret a move may write")
          const dest = path.join(stage, "secret", s.target)
          fs.mkdirSync(path.dirname(dest), { recursive: true })
          await writeFileAtomic(dest, await this.#d.seal(value))
        } else if (s.kind === "gh") {
          if (!this.#d.gh) throw new Error("the GitHub command line (gh) is not installed here")
          await this.#d.gh.login(value.toString("utf8"))
        } else {
          if (!s.target || !allowedPath("ssh", s.target)) throw new Error("not an SSH file a move may write")
          const dest = path.join(this.#d.dirs.ssh, s.target)
          fs.mkdirSync(this.#d.dirs.ssh, { recursive: true })
          if (fs.existsSync(dest)) fs.copyFileSync(dest, `${dest}.before-move`)
          await writeFileAtomic(dest, value)
          if (process.platform !== "win32") fs.chmodSync(dest, s.target.endsWith(".pub") || s.target === "known_hosts" || s.target === "config" ? 0o644 : 0o600)
        }
        applied.push(s.name)
      } catch (e) {
        failed.push(`${s.name} (${(e as Error).message})`)
      }
    }
    const sessionsWithoutFolder = p.bundle.sessions.filter((s) => !fs.existsSync(s.cwd)).map((s) => `${s.title} (${s.cwd})`)
    return { files, secrets: applied, failed, sessionsWithoutFolder }
  }

  /** A file as it is on this computer now, from its area (ADR 0090's keeping in step), or undefined. */
  readHere(f: Pick<MovedFile, "area" | "rel">): MovedFile | undefined {
    if (!allowedPath(f.area, f.rel)) return undefined
    const root = (this.#d.dirs as unknown as Record<string, string | undefined>)[f.area]
    if (!root) return undefined
    // A staged copy (taken in, put in place at the next start) is what this computer will have.
    const staged = path.join(this.#d.dirs.data, STAGE_DIR, f.area, ...f.rel.split("/"))
    try {
      return { area: f.area, rel: f.rel, b64: fs.readFileSync(fs.existsSync(staged) ? staged : path.join(root, ...f.rel.split("/"))).toString("base64") }
    } catch {
      return undefined
    }
  }

  /** Forget a received move without applying it. */
  discard(): void {
    this.#pending = undefined
  }

  async #record(event: string, input: Record<string, unknown>, reason: string): Promise<void> {
    await this.#d.audit
      .record({ session: "desktop", event, channel: "desktop", tool: "move", input, verdict: { outcome: "allow", ruleId: "move", reason, risk: 0, decidedBy: "human-desktop", policyHash: "" }, latencyMs: 0 })
      .catch(() => undefined)
    this.#d.log(`move: ${reason}`)
  }
}

/** Data files the Host rereads on every use, so a move or transfer writes them at once (ADR 0090). */
export const LIVE_DATA = /^(prompts?\.json|prompts?\/|projects\/|memory\/|mcp-servers\.json$|mcp-servers\/|chats?\/)/

/** Where Apply stages what the running Host keeps in memory, in the data folder. */
export const STAGE_DIR = "move-incoming"

/**
 * At the Host's start, before anything is read: a staged move's files put in their places (each checked against the
 * fixed list again, a file already there kept beside it as .before-move), then the stage removed. Says what it did.
 */
export function applyStagedMove(dirs: Pick<MoveDirs, "data" | "rules" | "overlay" | "packs">, log: (line: string) => void): number {
  const stage = path.join(dirs.data, STAGE_DIR)
  if (!fs.existsSync(stage)) return 0
  let n = 0
  const put = (from: string, to: string) => {
    if (fs.existsSync(to)) fs.copyFileSync(to, `${to}.before-move`)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(from, to)
    n++
  }
  for (const area of ["data", "rules", "overlay", "packs"] as const)
    for (const rel of walk(path.join(stage, area)))
      if (allowedPath(area, rel)) put(path.join(stage, area, ...rel.split("/")), path.join(dirs[area], ...rel.split("/")))
      else log(`move: ${area}/${rel} was not put in place: not a place a move may write`)
  for (const name of walk(path.join(stage, "secret")))
    if ((SEALED_SECRETS as readonly string[]).includes(name)) put(path.join(stage, "secret", name), path.join(dirs.data, name))
  fs.rmSync(stage, { recursive: true, force: true })
  log(`move: ${n} file(s) from the other computer put in place`)
  return n
}
