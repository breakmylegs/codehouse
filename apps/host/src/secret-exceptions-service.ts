/**
 * Owner, 6 Dec 2026 (ADR 0086): the Host's side of secret exceptions. The exceptions are kept in secret-exceptions.json in
 * Codehouse's data folder, written only here, from the desktop's Policy page (no session can write that folder: D-060).
 * When you approve a use on the desktop, the exception is claimed by the session (it ends with it, by default), the
 * files it names are hashed where they are (never their values in the transcript), and the call's output is masked
 * before Claude or the transcript sees it: any known value, and any long high-entropy string. Every use is recorded.
 */
import { execFile } from "node:child_process"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { checkException, inactive, readSecretExceptions, type SecretException, type UseFound } from "@gatehouse/policy"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { HostAudit } from "./hostaudit.js"

export const SECRET_EXCEPTIONS_FILE = "secret-exceptions.json"

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex")

/** Shannon entropy in bits a character. */
export function entropy(s: string): number {
  const counts = new Map<string, number>()
  for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1)
  let h = 0
  for (const n of counts.values()) {
    const p = n / s.length
    h -= p * Math.log2(p)
  }
  return h
}

/** Hex digests of the usual lengths are what a reference prints (sha256sum): kept, unless one is a known value. */
const DIGEST = /^(?:[0-9a-f]{32}|[0-9a-f]{40}|[0-9a-f]{56}|[0-9a-f]{64}|[0-9a-f]{96}|[0-9a-f]{128})$/i

/**
 * Masks what an approved call printed: a word whose hash is a known value's (with or without a newline after it) and a
 * long high-entropy word (20 characters or more, at least 3.5 bits a character) that is not a plain digest.
 */
export function maskOutput(text: string, known: ReadonlySet<string>): { text: string; masked: number } {
  let masked = 0
  const out = text.replace(/[A-Za-z0-9+/_\-.~]{8,}/g, (word) => {
    if (known.has(sha(word)) || known.has(sha(`${word}\n`))) {
      masked++
      return "[REDACTED:secret-exception]"
    }
    // A path's folders and names are short; a key, or each part of a token, is long: judged on the parts.
    if (word.split(/[/.]/).some((part) => part.length >= 20 && !DIGEST.test(part) && entropy(part) >= 3.5)) {
      masked++
      return "[REDACTED:high-entropy]"
    }
    return word
  })
  return { text: out, masked }
}

interface Pending {
  exceptionIds: string[]
  uses: UseFound[]
  known: Set<string>
  channel: string
  approvedAt: string
}

export interface SecretServiceDeps {
  dataDir: string
  audit: Pick<HostAudit, "record">
  log: (line: string) => void
  /** Runs ssh for a host's hashes; replaced in tests. */
  sshHashes?: (host: string, paths: string[]) => Promise<Map<string, string>>
  /** Called after the file changes, so the policy is read again. */
  onChange?: () => void
  now?: () => number
}

/** sha256sum on a host over ssh, without a password prompt, within ten seconds: path to hash. */
export function sshHashes(host: string, paths: string[]): Promise<Map<string, string>> {
  return new Promise((resolve) => {
    execFile(
      "ssh",
      ["-o", "BatchMode=yes", "-o", "ConnectTimeout=5", host, "sha256sum", "--", ...paths],
      { timeout: 10_000, windowsHide: true, maxBuffer: 1024 * 1024 },
      (_e, stdout) => {
        const out = new Map<string, string>()
        for (const line of String(stdout ?? "").split(/\r?\n/)) {
          const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line.trim())
          if (m?.[1] && m[2]) out.set(m[2], m[1])
        }
        resolve(out)
      },
    )
  })
}

export class SecretExceptionsService {
  readonly #d: SecretServiceDeps
  readonly #pending = new Map<string, Pending>()

  constructor(d: SecretServiceDeps) {
    this.#d = d
  }

  get file(): string {
    return path.join(this.#d.dataDir, SECRET_EXCEPTIONS_FILE)
  }

  #now(): number {
    return this.#d.now?.() ?? Date.now()
  }

  #raw(): { version: 1; exceptions: Record<string, unknown>[]; [k: string]: unknown } {
    try {
      const j = JSON.parse(fs.readFileSync(this.file, "utf8")) as Record<string, unknown>
      return { ...j, version: 1, exceptions: Array.isArray(j.exceptions) ? (j.exceptions as Record<string, unknown>[]) : [] }
    } catch {
      return { version: 1, exceptions: [] }
    }
  }

  async #write(change: (list: Record<string, unknown>[]) => Record<string, unknown>[]): Promise<void> {
    const raw = this.#raw()
    fs.mkdirSync(this.#d.dataDir, { recursive: true })
    await writeFileAtomic(this.file, JSON.stringify({ ...raw, exceptions: change(raw.exceptions) }, null, 2) + "\n")
    this.#d.onChange?.()
  }

  /** Every exception kept, with whether it applies now, and any refused as it was read (a broad one written by hand). */
  list(): { exceptions: Array<SecretException & { state: "active" | "expired" | "revoked" | "claimed"; why?: string }>; rejected: Array<{ id: string; errors: string[] }> } {
    const r = readSecretExceptions(this.file)
    const now = this.#now()
    return {
      exceptions: r.exceptions.map((e) => {
        const why = inactive(e, now)
        const state = e.revokedAt ? "revoked" : Date.parse(e.expires) <= now ? "expired" : e.claimedBy ? "claimed" : "active"
        return { ...e, state, ...(why && state !== "claimed" ? { why } : {}) }
      }),
      rejected: r.rejected,
    }
  }

  /** A new exception from the Policy page: checked as at load; expiry 24 hours unless set (at most 7 days). */
  async create(input: Record<string, unknown>): Promise<{ ok: true; value: SecretException } | { ok: false; errors: string[] }> {
    const now = this.#now()
    const hours = typeof input.hours === "number" && input.hours > 0 ? Math.min(input.hours, 24 * 7) : 24
    const entry = {
      ...input,
      createdAt: new Date(now).toISOString(),
      expires: typeof input.expires === "string" ? input.expires : new Date(now + hours * 3600_000).toISOString(),
    }
    delete (entry as { hours?: unknown }).hours
    delete (entry as { claimedBy?: unknown }).claimedBy
    delete (entry as { revokedAt?: unknown }).revokedAt
    const c = checkException(entry, now)
    if (!c.ok) return c
    if (this.#raw().exceptions.some((e) => e.id === c.value.id)) return { ok: false, errors: [`There is already an exception called ${c.value.id}.`] }
    await this.#write((list) => [...list, { ...c.value }])
    return c
  }

  /** Revokes one at once; it is kept, as revoked, so its record stays on the page. */
  async revoke(id: string, why = "revoked on the desktop"): Promise<boolean> {
    if (!this.#raw().exceptions.some((e) => e.id === id && !e.revokedAt)) return false
    const at = new Date(this.#now()).toISOString()
    await this.#write((list) => list.map((e) => (e.id === id && !e.revokedAt ? { ...e, revokedAt: at, revokedWhy: why } : e)))
    return true
  }

  /** The session ended: each exception it claimed ends with it. */
  async sessionEnded(sessionId: string): Promise<string[]> {
    const ended = readSecretExceptions(this.file).exceptions.filter((e) => e.endsWithSession && e.claimedBy === sessionId && !e.revokedAt).map((e) => e.id)
    for (const id of ended) await this.revoke(id, "the session that used it ended")
    return ended
  }

  /**
   * You approved a use on the desktop: the exceptions are claimed by the session, and the files hashed where they are,
   * for masking the output. Only hashes are kept; a file that cannot be hashed leaves the high-entropy masking.
   */
  async approved(o: { sessionId: string; toolUseId: string; exceptionIds: string[]; uses: UseFound[]; channel: string; cwd: string }): Promise<void> {
    const list = readSecretExceptions(this.file).exceptions
    const claim = o.exceptionIds.filter((id) => list.some((e) => e.id === id && e.endsWithSession && !e.claimedBy))
    if (claim.length) await this.#write((all) => all.map((e) => (claim.includes(String(e.id)) && !e.claimedBy ? { ...e, claimedBy: o.sessionId } : e)))
    const known = new Set<string>()
    const exact = [...new Set(o.uses.filter((u) => !/[*?]/.test(u.path)).map((u) => `${u.where}\u0000${u.path}`))]
    const byHost = new Map<string, string[]>()
    for (const k of exact) {
      const [where, p] = k.split("\u0000") as [string, string]
      if (where === "local") {
        try {
          const v = fs.readFileSync(path.resolve(o.cwd, p), "utf8")
          known.add(sha(v)).add(sha(v.trim())).add(sha(`${v.trim()}\n`))
        } catch {
          /* not readable here: the high-entropy masking still applies */
        }
      } else byHost.set(where, [...(byHost.get(where) ?? []), p])
    }
    for (const [host, paths] of byHost) {
      const hashes = await (this.#d.sshHashes ?? sshHashes)(host, paths).catch(() => new Map<string, string>())
      for (const h of hashes.values()) known.add(h)
      await this.#d.audit
        .record({
          session: o.sessionId,
          event: "secret_exception_hashed",
          channel: "host",
          tool: "ssh",
          toolUseId: o.toolUseId,
          cwd: o.cwd,
          input: { host, paths, hashed: hashes.size },
          verdict: { outcome: "allow", ruleId: "secret-exception", reason: "Codehouse hashed the files an approved use names, to mask their values in its output. Only the hashes were kept.", risk: 0, decidedBy: "rules", policyHash: "" },
          latencyMs: 0,
        })
        .catch(() => false)
    }
    this.#pending.set(o.toolUseId, { exceptionIds: o.exceptionIds, uses: o.uses, known, channel: o.channel, approvedAt: new Date(this.#now()).toISOString() })
  }

  /** Whether a call's output is to be masked. */
  has(toolUseId: string): boolean {
    return this.#pending.has(toolUseId)
  }

  /** The output of an approved call, masked, and the use recorded: command, time, exception, paths, use, who approved. */
  async output(o: { sessionId: string; toolUseId: string; tool: string; input: unknown; response: unknown; cwd: string }): Promise<string | undefined> {
    const p = this.#pending.get(o.toolUseId)
    if (!p) return undefined
    this.#pending.delete(o.toolUseId)
    let text: string
    try {
      text = typeof o.response === "string" ? o.response : JSON.stringify(o.response)
    } catch {
      text = ""
    }
    const masked = maskOutput(text.slice(0, 400_000), p.known)
    const command = typeof (o.input as { command?: unknown })?.command === "string" ? String((o.input as { command: string }).command) : JSON.stringify(o.input ?? {})
    await this.#d.audit
      .record({
        session: o.sessionId,
        event: "secret_exception_used",
        channel: p.channel === "desktop" ? "desktop" : "host",
        tool: o.tool,
        toolUseId: o.toolUseId,
        cwd: o.cwd,
        input: {
          command: maskOutput(command, p.known).text,
          exceptions: p.exceptionIds,
          uses: p.uses.map((u) => ({ path: u.path, use: u.use, where: u.where })),
          approvedBy: `human-${p.channel}`,
          approvedAt: p.approvedAt,
          masked: masked.masked,
        },
        verdict: { outcome: "allow", ruleId: "secret-exception", reason: `A use of a secrets file under secret exception ${p.exceptionIds.join(", ")}, approved by you on the desktop.`, risk: 95, decidedBy: "human-desktop", policyHash: "" },
        latencyMs: 0,
      })
      .catch(() => false)
    return masked.text
  }
}
