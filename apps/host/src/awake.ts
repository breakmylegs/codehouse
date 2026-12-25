/**
 * Keep the computer awake while a session works (owner, 4 Nov, after Claude's desktop app), so a long build is not cut
 * off when Windows would go to sleep. Closing the lid still sleeps. The Host tells the window app whenever the answer
 * changes; the window asks Windows not to sleep (SetThreadExecutionState), or the Mac (an IOPM assertion).
 *
 * Owner, 25 Dec: "When a codehouse session is running keep the device codehouse is running on from locking the
 * screen." The display turning off for being idle is what locks it, so while a session works the screen is kept on
 * too, unless that is switched off (Settings, Keep the computer awake; on by default). An organisation's own policy
 * may still lock it.
 */
export class AwakeWatch {
  readonly #working = new Set<string>()
  readonly #enabled: () => boolean
  readonly #screen: () => boolean
  readonly #tell: (on: boolean, screen: boolean) => void
  #on = false
  #screenOn = false

  constructor(enabled: () => boolean, tell: (on: boolean, screen: boolean) => void, screen: () => boolean = () => false) {
    this.#enabled = enabled
    this.#tell = tell
    this.#screen = screen
  }

  /** A session's state changed: running or waiting on you counts as working. */
  note(info: { id: string; state: string }): void {
    if (info.state === "running" || info.state === "waiting") this.#working.add(info.id)
    else this.#working.delete(info.id)
    this.check()
  }

  /** Tells the window when the answer changed: also after either setting changes. */
  check(): void {
    const on = this.#enabled() && this.#working.size > 0
    const screen = on && this.#screen()
    if (on === this.#on && screen === this.#screenOn) return
    this.#on = on
    this.#screenOn = screen
    this.#tell(on, screen)
  }

  get on(): boolean {
    return this.#on
  }

  get screen(): boolean {
    return this.#screenOn
  }
}
