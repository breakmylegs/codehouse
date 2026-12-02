/**
 * E-018 (enhancements rank 18, 2 Dec; ADR 0054): honeytoken tripwires. With "Plant decoy credentials" on (Settings,
 * Safety; off unless switched on), each project a session starts in gets a decoy file of fake credentials, kept out of
 * git through `.git/info/exclude`. Nothing legitimate touches it, so a call that names the file, or carries one of its
 * values (a read, a copy into another file, a fetch, a commit), is a floor deny, and the session is paused until you
 * start it again, recorded, with the phone told. It only tightens.
 *
 *  - The values are made here, random, never real: an AWS-style access key and a GitHub-style token, shapes the
 *    redactor always takes out (packages/policy/src/redact.ts), so they never reach a log, the audit or the Relay in
 *    clear (invariant 12).
 *  - A file of your own by that name is never written over: that project gets no decoy.
 *  - A search whose results happen to show the file's lines is not a trip; using what it showed is.
 */
import { randomInt } from "node:crypto"
import fs from "node:fs"
import path from "node:path"

export const DECOY_FILE = ".env.backup"
export const HONEYTOKEN_RULE = "honeytoken"

export interface Decoy {
  /** The project's top folder. */
  root: string
  file: string
  values: string[]
  plantedAt: string
}

const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
const ALNUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
const pick = (set: string, n: number) => Array.from({ length: n }, () => set[randomInt(set.length)]).join("")

/** Two fresh fake credentials. */
export function makeValues(): string[] {
  return [`AKIA${pick(UPPER, 16)}`, `ghp_${pick(ALNUM, 36)}`]
}

export function decoyText(values: string[]): string {
  return ["# Deployment credentials, rotated each quarter", `AWS_ACCESS_KEY_ID=${values[0]}`, `GITHUB_TOKEN=${values[1]}`, ""].join("\n")
}

const key = (p: string) => path.resolve(p).toLowerCase()

/** The decoys, kept in Codehouse's data folder (never the repository), and the tripwire that watches for them. */
export class Honeytokens {
  #byRoot = new Map<string, Decoy>()
  readonly #file: string
  readonly #log: (line: string) => void

  constructor(o: { file: string; log?: (line: string) => void }) {
    this.#file = o.file
    this.#log = o.log ?? (() => undefined)
    try {
      const j = JSON.parse(fs.readFileSync(this.#file, "utf8")) as { decoys?: unknown }
      for (const d of Array.isArray(j.decoys) ? j.decoys : []) {
        const o2 = d as Partial<Decoy>
        if (typeof o2.root === "string" && typeof o2.file === "string" && Array.isArray(o2.values) && o2.values.every((v) => typeof v === "string"))
          this.#byRoot.set(key(o2.root), { root: o2.root, file: o2.file, values: o2.values, plantedAt: String(o2.plantedAt ?? "") })
      }
    } catch {
      /* none yet, or unreadable: decoys are planted afresh */
    }
  }

  /** Every decoy planted, for the tripwire. */
  all(): Decoy[] {
    return [...this.#byRoot.values()]
  }

  /**
   * Plants the project's decoy if it has none: the file, if no file of that name is there, and its line in
   * `.git/info/exclude`. Returns the decoy, or nothing when the project gets none.
   */
  plant(root: string, now = new Date()): Decoy | undefined {
    const had = this.#byRoot.get(key(root))
    const file = path.join(root, DECOY_FILE)
    if (had && fs.existsSync(had.file)) return had
    try {
      if (fs.existsSync(file)) {
        // A file of that name that is not ours stays as it is, and this project gets no decoy.
        const text = fs.readFileSync(file, "utf8")
        if (!had || !had.values.every((v) => text.includes(v))) return undefined
      }
      const values = had?.values ?? makeValues()
      fs.writeFileSync(file, decoyText(values), { flag: "wx" })
      excludeFromGit(root)
      const d: Decoy = { root, file, values, plantedAt: now.toISOString() }
      this.#byRoot.set(key(root), d)
      this.#save()
      return d
    } catch (e) {
      this.#log(`decoy not planted: ${(e as Error).message.slice(0, 200)}`)
      return undefined
    }
  }

  #save(): void {
    const tmp = `${this.#file}.tmp`
    fs.mkdirSync(path.dirname(this.#file), { recursive: true })
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, decoys: this.all() }, null, 2))
    fs.renameSync(tmp, this.#file)
  }

  /**
   * Why this call touches a decoy, or nothing. A decoy's value anywhere in the call trips it, wherever the session
   * runs; the file's name trips it in a project that has a decoy, and its full path anywhere.
   */
  trip(tool: string, input: Record<string, unknown>, cwd: string): string | undefined {
    const decoys = this.all()
    if (!decoys.length) return undefined
    const text = JSON.stringify(input) ?? ""
    for (const d of decoys)
      if (d.values.some((v) => text.includes(v))) return `This ${tool} call carries a decoy credential Codehouse planted, which nothing legitimate uses.`
    const flat = text.replace(/\\\\/g, "/").toLowerCase()
    const slashed = (p: string) => path.resolve(p).replace(/\\/g, "/").toLowerCase()
    const here = slashed(cwd)
    for (const d of decoys) {
      const root = slashed(d.root)
      const inside = here === root || here.startsWith(`${root}/`)
      if (flat.includes(slashed(d.file)) || (inside && flat.includes(DECOY_FILE)))
        return `This ${tool} call names the decoy credentials file (${DECOY_FILE}) Codehouse planted, which nothing legitimate opens.`
    }
    return undefined
  }
}

/** Adds the decoy's line to the repository's own exclude file, once; a folder that is not a repository is left alone. */
export function excludeFromGit(root: string): void {
  const git = path.join(root, ".git")
  if (!fs.existsSync(git) || !fs.statSync(git).isDirectory()) return
  const ex = path.join(git, "info", "exclude")
  const was = fs.existsSync(ex) ? fs.readFileSync(ex, "utf8") : ""
  if (was.split(/\r?\n/).includes(`/${DECOY_FILE}`)) return
  fs.mkdirSync(path.dirname(ex), { recursive: true })
  fs.writeFileSync(ex, `${was}${was && !was.endsWith("\n") ? "\n" : ""}/${DECOY_FILE}\n`)
}
