/**
 * D-087, an interruption budget (Frontier build, Wave 4). With Settings, Phone and notifications, Batch other notices
 * set to a number of minutes, the notices that can wait (a session finished, the daily digest, a note from Claude) are
 * kept and sent together as one summary that often, instead of one at a time. Requests that need you, and errors, never
 * wait: they do not pass through here at all. Off (no minutes) sends each at once, as before.
 */
export interface Notice {
  title: string
  body: string
  project: string
}

export class NoticeBatcher {
  readonly #send: (n: Notice) => Promise<void>
  readonly #minutes: () => number | undefined
  #held: Notice[] = []
  #timer: NodeJS.Timeout | undefined

  constructor(o: { send: (n: Notice) => Promise<void>; minutes: () => number | undefined }) {
    this.#send = o.send
    this.#minutes = o.minutes
  }

  /** A notice that can wait: sent now when batching is off, else kept for the next summary. */
  add(n: Notice): void {
    const m = this.#minutes()
    if (!m || m <= 0) {
      void this.#send(n).catch(() => undefined)
      return
    }
    this.#held.push(n)
    if (!this.#timer) {
      this.#timer = setTimeout(() => void this.flush(), m * 60_000)
      this.#timer.unref?.()
    }
  }

  /** Sends what is kept as one summary. */
  async flush(): Promise<void> {
    clearTimeout(this.#timer)
    this.#timer = undefined
    const held = this.#held
    this.#held = []
    if (!held.length) return
    if (held.length === 1) return this.#send(held[0]!).catch(() => undefined)
    const lines = held.map((n) => `${n.project ? `${n.project}: ` : ""}${n.title}${n.body ? `, ${n.body.slice(0, 120)}` : ""}`)
    await this.#send({ title: `${held.length} updates`, body: lines.join("\n").slice(0, 900), project: "Codehouse" }).catch(() => undefined)
  }

  held(): number {
    return this.#held.length
  }

  stop(): void {
    clearTimeout(this.#timer)
  }
}
