/**
 * E-003 (enhancements rank 3, 30 Nov; ADR 0040): your rules kept in step between your computers through Neighbourhood
 * Watch, end to end encrypted. The pure parts: the key from your sync passphrase, the sealed blob CNW keeps (it never
 * sees the passphrase, the key or the rules), the text each request is signed over with this computer's own key, and
 * whether an incoming change only tightens (applied at once) or loosens anything (a proposal you accept or discard).
 */
import crypto from "node:crypto"
import type { Rule, UserRules } from "@gatehouse/policy"

/** What can be kept in step. Only your rules for now; the list grows by adding. */
export const SYNC_KINDS = ["rules"] as const
export type SyncKind = (typeof SYNC_KINDS)[number]

/** A passphrase this short is too easy to guess for something CNW's operator holds the ciphertext of. */
export const MIN_PASSPHRASE = 12
/** The most a blob may be, encoded. */
export const MAX_BLOB = 512 * 1024

/** The key from your sync passphrase: the same on each of your computers, never stored as the passphrase. */
export function syncKey(passphrase: string): Buffer {
  return crypto.scryptSync(passphrase.normalize("NFKC"), "codehouse-sync-v1", 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
}

/** What is sealed: the content, where it came from and when. */
export interface SyncPayload {
  kind: SyncKind
  /** The computer that made the change, as it calls itself. */
  from: string
  changedAt: string
  content: string
}

/** AES-256-GCM, the kind as associated data, so a blob for one kind can never be opened as another. */
export function sealPayload(key: Buffer, p: SyncPayload): string {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv("aes-256-gcm", key, iv)
  c.setAAD(Buffer.from(`codehouse-sync:${p.kind}`))
  const ct = Buffer.concat([c.update(JSON.stringify(p), "utf8"), c.final()])
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), ct]).toString("base64url")
}

/** The payload, or undefined when the key is wrong, the blob was changed, or it is not one of this kind. */
export function openPayload(key: Buffer, kind: SyncKind, blob: string): SyncPayload | undefined {
  try {
    const b = Buffer.from(blob, "base64url")
    if (b[0] !== 1 || b.length < 29) return undefined
    const d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(1, 13))
    d.setAAD(Buffer.from(`codehouse-sync:${kind}`))
    d.setAuthTag(b.subarray(13, 29))
    const p = JSON.parse(Buffer.concat([d.update(b.subarray(29)), d.final()]).toString("utf8")) as Partial<SyncPayload>
    if (p.kind !== kind || typeof p.from !== "string" || typeof p.changedAt !== "string" || typeof p.content !== "string") return undefined
    return { kind, from: p.from.slice(0, 60), changedAt: p.changedAt, content: p.content }
  } catch {
    return undefined
  }
}

/** The text a sync request is signed over (CNW checks it against the computer's paired key). */
export function syncSignText(r: { computer: string; at: number; nonce: string; op: "put" | "get"; kind: string; blob?: string }): string {
  const h = crypto.createHash("sha256").update(r.blob ?? "").digest("hex")
  return `cnw-sync:1|${r.computer}|${r.at}|${r.nonce}|${r.op}|${r.kind}|${h}`
}

const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))
function sorted(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sorted)
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, sorted((v as Record<string, unknown>)[k])]),
    )
  return v
}
const byId = (rules: Rule[] | undefined) => new Map((rules ?? []).map((r) => [r.id, r]))
/** Every rule of `small` is in `big`, unchanged. */
const within = (small: Rule[] | undefined, big: Rule[] | undefined) => {
  const b = byId(big)
  return (small ?? []).every((r) => b.has(r.id) && same(r, b.get(r.id)))
}

/**
 * Whether going from `before` to `after` can only hold or refuse more, never allow more: no allow rule added or
 * changed, no ask or deny rule taken away or changed, the same packs (a pack can allow), the same rules switched off,
 * and nothing else different. Anything else, however small, is a proposal.
 */
export function onlyTightens(before: UserRules, after: UserRules): boolean {
  const { packs: pa, disabled: da, allow: aa, escalate: ea, deny: xa, ...restA } = after
  const { packs: pb, disabled: db, allow: ab, escalate: eb, deny: xb, ...restB } = before
  if (!same([...(pa ?? [])].sort(), [...(pb ?? [])].sort())) return false
  // Switching a rule off or back on can go either way (it may be an allow rule or an ask), so either is a proposal.
  if (!same([...(da ?? [])].sort(), [...(db ?? [])].sort())) return false
  return within(aa, ab) && within(eb, ea) && within(xb, xa) && same(restA, restB)
}
