import type { ClientCommand, ServerEvent } from "@gatehouse/shared/ws-protocol"
import type { ConnState, Reply } from "./connection"

/**
 * O41: the interface served by Codehouse Neighbourhood Watch talks to one computer through CNW, with the same shape as
 * the Host connection: events in, commands out with a reply each. CNW wraps each frame ({ type: "event" | "reply",
 * data }); this unwraps it. Signing in to CNW is the page's cookie, so no token is sent here.
 */
export class CnwConnection {
  #ws: WebSocket | undefined
  #pending = new Map<string, { resolve: (r: Reply) => void; timer: ReturnType<typeof setTimeout> }>()
  #n = 0
  #attempt = 0
  #stopped = false
  #retry: ReturnType<typeof setTimeout> | undefined
  /** Whether the computer itself is connected to CNW now. */
  online = false

  constructor(
    private readonly computer: string,
    private readonly onEvent: (e: ServerEvent) => void,
    private readonly onState: (s: ConnState, attempt: number) => void,
    private readonly url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${encodeURIComponent(computer)}`,
  ) {}

  start(): void {
    this.#stopped = false
    this.#open()
    // Owner, 2 Jan 2027: back on the phone after a while, the page said "Reconnecting" and never did. iOS pauses a
    // page in the background: its timers stop (so a retry can be 15 s late) and its socket is killed, often with no
    // close the page hears. On coming back (shown again, restored from the back-forward cache, or back online) a socket
    // that is not open, or has heard nothing for a while, is replaced at once.
    if (!this.#listening && typeof document !== "undefined") {
      this.#listening = true
      document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && this.resume())
      window.addEventListener("pageshow", () => this.resume())
      window.addEventListener("online", () => this.resume())
    }
  }

  stop(): void {
    this.#stopped = true
    clearTimeout(this.#retry)
    this.#ws?.close()
  }

  /** Back in front: a socket that is not open, or has been quiet past STALE_MS, is replaced now, with no wait. */
  resume(now = Date.now()): boolean {
    if (this.#stopped) return false
    const ws = this.#ws
    const open = ws !== undefined && ws.readyState === WebSocket.OPEN
    if (open && now - this.#heard < STALE_MS) return false
    clearTimeout(this.#retry)
    this.#attempt = 0
    // The old one is let go first, so its late close (if it ever comes) is not taken for the new one's.
    this.#ws = undefined
    try {
      ws?.close()
    } catch {
      // already gone
    }
    this.#open()
    return true
  }

  #listening = false
  /** When the socket last heard anything. */
  #heard = 0

  #open(): void {
    this.onState("connecting", this.#attempt)
    const ws = new WebSocket(this.url)
    this.#ws = ws
    this.#heard = Date.now()
    ws.onmessage = (m) => {
      this.#heard = Date.now()
      let f: { type?: string; online?: boolean; data?: ServerEvent; why?: string }
      try {
        f = JSON.parse(String(m.data))
      } catch {
        return
      }
      if (f.type === "computer_online") {
        this.online = f.online === true
        this.#attempt = 0
        // Back online is not caught up: the page shows it is reconnecting until the computer's greeting (its whole
        // state) has arrived.
        this.onState("connecting", 0)
        return
      }
      const e = f.data
      if (!e) return
      if (f.type === "event" && e.type === "hello") this.onState("open", 0)
      if (e.type === "reply" && e.cmdId) {
        const p = this.#pending.get(e.cmdId)
        if (p) {
          clearTimeout(p.timer)
          this.#pending.delete(e.cmdId)
          p.resolve({ ok: e.ok, data: e.data, error: e.error })
        }
        return
      }
      if (f.type === "event") this.onEvent(e)
    }
    ws.onclose = (ev) => {
      if (this.#ws !== ws) return
      for (const [id, p] of this.#pending) {
        clearTimeout(p.timer)
        p.resolve({ ok: false, error: { code: "disconnected", message: "The connection to Neighbourhood Watch was lost" } })
        this.#pending.delete(id)
      }
      this.onState("closed", this.#attempt)
      // 4401: not signed in. Back to the sign-in page rather than trying again.
      if (ev.code === 4401) {
        // Signed out: the sessions kept on this device for a quick reopen go too.
        try {
          for (const k of Object.keys(localStorage)) if (k.startsWith("cnw.sessions.")) localStorage.removeItem(k)
        } catch {
          // nothing kept, or storage refused
        }
        return void location.assign("/")
      }
      if (this.#stopped) return
      const wait = Math.min(15_000, 500 * 2 ** this.#attempt++)
      this.#retry = setTimeout(() => this.#open(), wait)
    }
  }

  send(command: ClientCommand, timeoutMs = 60_000): Promise<Reply> {
    const ws = this.#ws
    if (!ws || ws.readyState !== WebSocket.OPEN || !this.online)
      return Promise.resolve({ ok: false, error: { code: "disconnected", message: "That computer is not connected to Neighbourhood Watch" } })
    const cmdId = `n${++this.#n}`
    return new Promise<Reply>((resolve) => {
      const timer = setTimeout(() => {
        this.#pending.delete(cmdId)
        resolve({ ok: false, error: { code: "timeout", message: "The computer did not answer in time" } })
      }, timeoutMs)
      this.#pending.set(cmdId, { resolve, timer })
      ws.send(JSON.stringify({ cmdId, command }))
    })
  }
}

/** How long a socket may hear nothing before coming back to the page replaces it. */
export const STALE_MS = 30_000

/** The computer this page shows, in CNW: ?computer=<id>. Undefined outside CNW. */
export function cnwComputer(): string | undefined {
  if (import.meta.env.VITE_CODEHOUSE_REMOTE !== "cnw") return undefined
  return new URLSearchParams(location.search).get("computer") ?? undefined
}
