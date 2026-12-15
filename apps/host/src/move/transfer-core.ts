/**
 * ADR 0090 (owner, 15 Dec): Bring in from another computer. The pure parts: this computer's X25519 key; a bundle sealed
 * to the receiving computer's public key (an ephemeral key, HKDF, then move-core's parts); the 6-character match check;
 * which kind each moved file is; and which kinds apply by themselves and which wait as a proposal on the receiving
 * desktop (whatever adds what Claude can do there).
 */
import crypto from "node:crypto"
import { onlyTightens } from "../sync/sync-core.js"
import { parse as parseYaml } from "yaml"
import { checkUserRules, type UserRules } from "@gatehouse/policy"
import { openBundle, sealBundle, type MoveBundle, type MovedFile } from "./move-core.js"

export const KINDS = ["settings", "rules", "prompts", "projects", "memory", "skills", "mcp", "sessions"] as const
export type Kind = (typeof KINDS)[number]
export const KIND_WORDS: Record<Kind, string> = {
  settings: "Settings, connector settings included",
  rules: "Your rules and remembered rules",
  prompts: "Prompt library",
  projects: "Projects",
  memory: "Memory",
  skills: "Skills",
  mcp: "MCP servers and the servers you built",
  sessions: "Sessions, with their conversations and briefs",
}

/** This computer's encryption key pair: the public half for CNW, the private half to be sealed for this user. */
export function newEncKey(): { publicKey: string; privateDer: Buffer } {
  const k = crypto.generateKeyPairSync("x25519")
  return {
    publicKey: k.publicKey.export({ format: "der", type: "spki" }).toString("base64url"),
    privateDer: k.privateKey.export({ format: "der", type: "pkcs8" }) as Buffer,
  }
}

function transferKey(shared: Buffer, id: string): Buffer {
  return Buffer.from(crypto.hkdfSync("sha256", shared, Buffer.from(id), Buffer.from("codehouse-transfer-v1"), 32))
}

/** Sealed to the receiving computer's public key: only its private key, with the ephemeral public key, opens it. */
export function sealTo(toPublic: string, id: string, bundle: MoveBundle): { parts: string[]; eph: string } {
  const eph = crypto.generateKeyPairSync("x25519")
  const pub = crypto.createPublicKey({ key: Buffer.from(toPublic, "base64url"), format: "der", type: "spki" })
  const shared = crypto.diffieHellman({ privateKey: eph.privateKey, publicKey: pub })
  return { parts: sealBundle(transferKey(shared, id), id, bundle), eph: eph.publicKey.export({ format: "der", type: "spki" }).toString("base64url") }
}

export function openFrom(privateDer: Buffer, eph: string, id: string, parts: string[]): MoveBundle | undefined {
  try {
    const priv = crypto.createPrivateKey({ key: privateDer, format: "der", type: "pkcs8" })
    const shared = crypto.diffieHellman({ privateKey: priv, publicKey: crypto.createPublicKey({ key: Buffer.from(eph, "base64url"), format: "der", type: "spki" }) })
    return openBundle(transferKey(shared, id), id, parts)
  } catch {
    return undefined
  }
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
/** The check both computers and CNW show for a transfer: from the receiving key and the transfer, 6 characters. */
export function matchCheck(toPublic: string, id: string): string {
  const h = crypto.createHash("sha256").update(`${toPublic}|${id}`).digest()
  return [...h.subarray(0, 6)].map((b) => ALPHABET[b & 31]).join("")
}

/** The kind a moved file belongs to. */
export function kindOf(f: Pick<MovedFile, "area" | "rel">): Kind | undefined {
  if (f.area === "rules" || f.area === "overlay" || f.area === "packs") return "rules"
  if (f.area === "skills") return "skills"
  if (f.area === "claude") return /\/memory\//.test(f.rel) ? "memory" : "sessions"
  if (f.area !== "data") return undefined
  if (/^(config|state|effort)\.json$/.test(f.rel)) return "settings"
  if (/^prompts?(\.json|\/)/.test(f.rel)) return "prompts"
  if (f.rel.startsWith("projects/")) return "projects"
  if (f.rel.startsWith("memory/")) return "memory"
  if (f.rel === "mcp-servers.json" || f.rel.startsWith("mcp-servers/")) return "mcp"
  if (/^(open-sessions|sessions|handovers|links)\.json$/.test(f.rel) || /^chats?\//.test(f.rel)) return "sessions"
  return undefined
}

/** The bundle with only the kinds asked for. */
export function onlyKinds(b: MoveBundle, kinds: readonly Kind[]): MoveBundle {
  return { ...b, files: b.files.filter((f) => kinds.includes(kindOf(f)!)), sessions: kinds.includes("sessions") ? b.sessions : [] }
}

/** Settings that never loosen safety or send anything anywhere: these apply by themselves. Any other change waits. */
export const SAFE_SETTINGS = new Set(["digestTime", "profile", "updates", "checkpoints", "statusFields", "look", "theme"])
/** Settings that belong to one computer and are never taken from another. */
export const OWN_SETTINGS = new Set(["projectsFolder", "rulesPath", "workspaceRoots"])

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Whether an incoming settings file changes anything beyond the safe keys (so it is a proposal). */
export function settingsLoosen(local: Record<string, unknown>, incoming: Record<string, unknown>): string[] {
  const keys = new Set([...Object.keys(local), ...Object.keys(incoming)])
  return [...keys].filter((k) => !OWN_SETTINGS.has(k) && !SAFE_SETTINGS.has(k) && !same(local[k], incoming[k])).sort()
}

/** The settings as they would be here: incoming, but this computer's own keys kept. */
export function mergeSettings(local: Record<string, unknown>, incoming: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...incoming }
  for (const k of OWN_SETTINGS) {
    if (k in local) out[k] = local[k]
    else delete out[k]
  }
  return out
}

function rulesOf(text: string | undefined): UserRules | undefined {
  try {
    const c = checkUserRules(text === undefined || text.trim() === "" ? { version: 1 } : parseYaml(text))
    return c.ok ? c.value : undefined
  } catch {
    return undefined
  }
}

/** Whether incoming rules only tighten what is here (so they apply by themselves). */
export function rulesOnlyTighten(local: string | undefined, incoming: string): boolean {
  const a = rulesOf(local)
  const b = rulesOf(incoming)
  return Boolean(a && b && onlyTightens(a, b))
}

/** Kinds that add what Claude can do, so always a proposal on the receiving desktop. */
export const PROPOSAL_KINDS: ReadonlySet<Kind> = new Set(["skills", "mcp"])
