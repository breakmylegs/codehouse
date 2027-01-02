/**
 * N38 (Everworld FI-208): where Everworld's relay finds the Host. `hq-relay.json` in Codehouse's data folder (user
 * only), written at each start with a new token and removed on a clean stop:
 * {"version":1,"url":"http://127.0.0.1:<port>","token":"<64 hex>","pid":<pid>,"startedAt":"<ISO>","epoch":"<hex>"}.
 *
 * Only on a node Everworld manages (hq-managed.json is there): anywhere else there is no file, no token, and /node/ is
 * refused. The token opens /node/v1/ and nothing else (server-guard.ts).
 */
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

export const HQ_RELAY_FILE = "hq-relay.json"

export interface HqRelay {
  token: string
  write(port: number): void
  remove(): void
}

export function hqRelay(dataDir: string, epoch: string, now: () => Date = () => new Date()): HqRelay | undefined {
  if (!fs.existsSync(path.join(dataDir, "hq-managed.json"))) return undefined
  const token = crypto.randomBytes(32).toString("hex")
  const file = path.join(dataDir, HQ_RELAY_FILE)
  return {
    token,
    write(port) {
      const tmp = `${file}.${process.pid}.tmp`
      const body = { version: 1, url: `http://127.0.0.1:${port}`, token, pid: process.pid, startedAt: now().toISOString(), epoch }
      fs.writeFileSync(tmp, JSON.stringify(body, null, 2) + "\n", { mode: 0o600 })
      fs.renameSync(tmp, file)
    },
    remove() {
      try {
        // Only our own: a newer Host may have written it since.
        const o = JSON.parse(fs.readFileSync(file, "utf8")) as { token?: unknown }
        if (o.token === token) fs.rmSync(file, { force: true })
      } catch {
        // Gone already.
      }
    },
  }
}
