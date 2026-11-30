/**
 * E-009 (enhancements rank 9, 30 Nov; ADR 0043): before what you type or paste goes to Claude, the window asks here
 * whether it holds a secret, by the same patterns the commit scan uses. The answer names the kinds and gives the text
 * redacted (the redaction the audit uses, invariant 12); the text itself is neither kept, logged nor recorded. Behind
 * the admin guard like every route (invariant 7).
 */
import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { redactString } from "@gatehouse/policy"
import { secretKindsIn } from "./commit-scan.js"

/** The most text one check reads: a prompt and its pastes. */
export const MAX_SCAN = 2_000_000

export interface PromptSecrets {
  /** Each text's findings, in order: the kinds found, and the text with them taken out. */
  results: Array<{ kinds: string[]; cleaned: string; cleanedHolds: boolean }>
}

/** What each text holds, and each one redacted; `cleanedHolds` when the redaction did not take all of it out. */
export function checkPromptSecrets(texts: string[], terms: string[] = []): PromptSecrets {
  return {
    results: texts.map((t) => {
      const kinds = secretKindsIn(t)
      if (!kinds.length) return { kinds, cleaned: t, cleanedHolds: false }
      const cleaned = redactString(t, { terms })
      return { kinds, cleaned, cleanedHolds: secretKindsIn(cleaned).length > 0 }
    }),
  }
}

const Body = z.object({ texts: z.array(z.string()).max(50) })

export function registerPromptSecretRoutes(app: FastifyInstance, terms: () => string[]): void {
  app.post("/api/prompt-secrets", { bodyLimit: MAX_SCAN + 64 * 1024 }, async (req, reply) => {
    const b = Body.safeParse(req.body)
    if (!b.success || b.data.texts.reduce((n, t) => n + t.length, 0) > MAX_SCAN) return reply.code(422).send({ error: "Texts to check, up to 2 MB." })
    return reply.header("cache-control", "no-store").send(checkPromptSecrets(b.data.texts, terms()))
  })
}
