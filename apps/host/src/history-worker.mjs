// Reads an added account's past sessions (apps/host/src/account-history.ts). The SDK finds Claude Code's folder from
// CLAUDE_CONFIG_DIR, which is one setting for the whole Host; this worker is started with the account's own environment
// (its folder, no credentials), so it reads that account's sessions and nothing in the Host changes. Plain JavaScript,
// so it loads the same under tsx (the packaged Host), Vitest and plain Node. It only reads, except renameSession, which
// writes the title you gave into the session's own record, as it does for the main account.
import { parentPort } from "node:worker_threads"
import { getSessionMessages, listSessions, renameSession } from "@anthropic-ai/claude-agent-sdk"

const ops = { listSessions, getSessionMessages, renameSession }

parentPort?.on("message", async ({ id, op, args }) => {
  try {
    const fn = ops[op]
    if (!fn) throw new Error(`unknown operation ${String(op)}`)
    parentPort?.postMessage({ id, ok: true, result: (await fn(...args)) ?? null })
  } catch (e) {
    parentPort?.postMessage({ id, ok: false, error: e instanceof Error ? e.message : String(e) })
  }
})
