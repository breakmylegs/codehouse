import { api } from "./api"

/**
 * E-009 (ADR 0043): whether what you are about to send holds a secret (a key, a token, a private key, a password in
 * a web address, a card number), by the Host's own patterns, before it reaches Claude. The commonest leak is a pasted
 * log or .env file. You choose: take them out (redacted), send it as it is, or go on editing.
 */
export interface SecretHold {
  kinds: string[]
  /** Each text as it would be with them taken out: your words first, then each paste. */
  cleaned: string[]
  /** The redaction could not take everything out, so "Take them out" is not offered. */
  canClean: boolean
}

/** Undefined when nothing was found, or when this Host cannot check (an older one): sending is never blocked by it. */
export async function checkSecrets(texts: string[]): Promise<SecretHold | undefined> {
  if (!texts.some((t) => t.trim())) return undefined
  const r = await api<{ results: Array<{ kinds: string[]; cleaned: string; cleanedHolds: boolean }> }>("POST", "/api/prompt-secrets", { texts })
  const results = r.ok ? r.data?.results : undefined
  if (!results || !results.some((x) => x.kinds.length)) return undefined
  return {
    kinds: [...new Set(results.flatMap((x) => x.kinds))],
    cleaned: results.map((x) => x.cleaned),
    canClean: !results.some((x) => x.cleanedHolds),
  }
}

/** "an AWS access key and a GitHub token" */
export function kindsText(kinds: string[]): string {
  return kinds.length <= 1 ? (kinds[0] ?? "a secret") : `${kinds.slice(0, -1).join(", ")} and ${kinds.at(-1)}`
}
