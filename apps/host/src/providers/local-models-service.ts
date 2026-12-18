/**
 * ADR 0091: the runtime for local models that Codehouse installs and runs when you choose it, from the desktop only.
 * It installs the pinned Ollama (`ollama-managed.ts`), starts it on 127.0.0.1 with the same port each time when it is
 * free, and writes the ordinary runtime settings (kind ollama, its address) by adding to the settings file, so every
 * check in `local-runtime.ts` applies to it as to any other. Its own state (on, and its port) is kept apart under
 * `localRuntime`, which older versions keep and ignore. Each install, start and stop is recorded before it is done;
 * nothing is done that could not be recorded.
 */
import { EventEmitter } from "node:events"
import fs from "node:fs"
import net from "node:net"
import path from "node:path"
import { writeFileAtomic, type GatehouseConfig } from "@gatehouse/shared/node"
import type { HostAudit } from "../hostaudit.js"
import { freePort } from "../approver-process.js"
import { atLeast, MODEL_NAME, type LocalModel, type LocalRuntimeConfig } from "./local-runtime.js"
import {
  assetFor,
  findBinary,
  installRuntime,
  ManagedOllama,
  OLLAMA_PIN,
  runtimeDir,
  RuntimeError,
  type InstallOptions,
  type ServeState,
} from "./ollama-managed.js"
import { imagePresent, PODMAN_IMAGE, PodmanOllama, podmanReady, podmanRunner, type PodmanRun } from "./ollama-podman.js"

export type LocalRuntimePhase =
  | "unsupported"
  | "absent"
  | "downloading"
  | "unpacking"
  | "installed"
  | "starting"
  | "running"
  | "failed"

export interface LocalRuntimeStatus {
  phase: LocalRuntimePhase
  version: string
  /** The archive's size, so the window can say how much will be downloaded before it starts. */
  downloadBytes: number
  done?: number
  url?: string
  error?: string
  /** You left it on, so it starts again with Codehouse. */
  on: boolean
  /** ADR 0091: an earlier runtime is installed and this version of Codehouse pins a newer one. */
  update?: { from: string }
  /** The models it has, each pinned to the copy downloaded. */
  models: LocalModel[]
  /** A model being downloaded, or the last one that failed. */
  pull?: { model: string; done: number; total: number; error?: string }
  /** Models worth trying, with their download size, from Ollama's library (checked 16 Dec 2026). */
  suggested: ReadonlyArray<{ name: string; gb: number; what: string }>
  /** Owner, 18 Dec: where it runs: a program on this computer, or Ollama's container in Podman. */
  via: "native" | "podman"
  /** Podman, as last looked at: ready to run containers, why not, and whether Ollama's image is here. */
  podman?: { ready: boolean; why?: string; image: boolean; cpuOnly?: boolean }
}

/**
 * A starting point, not a limit: any model in Ollama's library can be named. Sizes as Ollama's registry reported them
 * on 16 Dec 2026. The window says which fit the graphics card's memory.
 */
export const SUGGESTED_MODELS = [
  { name: "qwen3:8b", gb: 5.2, what: "General use, quick" },
  { name: "qwen2.5-coder:14b", gb: 9.0, what: "Code" },
  { name: "qwen3:14b", gb: 9.3, what: "General use and reasoning" },
  { name: "gemma3:12b", gb: 8.2, what: "General use, reads pictures" },
  { name: "phi4:14b", gb: 9.1, what: "Reasoning, compact" },
  { name: "gpt-oss:20b", gb: 13.8, what: "Reasoning and tools" },
  { name: "devstral:24b", gb: 14.3, what: "Code, agent-style" },
] as const

/** What runs the runtime: `ManagedOllama`, or a stand-in in tests. */
export interface RuntimeServer {
  start(): Promise<string>
  stop(): Promise<void>
  readonly state: ServeState
  readonly error: string | undefined
  on(event: "state", f: (s: ServeState) => void): unknown
}

export interface LocalModelsOptions {
  dataDir: string
  config: () => GatehouseConfig
  configFile?: string
  audit: Pick<HostAudit, "record">
  log?: (line: string) => void
  platform?: string
  arch?: string
  /** Tests: stand-ins for the download and for `ollama serve`. */
  install?: (o: InstallOptions) => Promise<string>
  server?: (binary: string, port: number) => RuntimeServer
  portFree?: (port: number) => Promise<boolean>
  /** Tests: a stand-in for the running runtime's API. */
  fetchFn?: typeof fetch
  /** Tests: a stand-in for the podman command. */
  podman?: PodmanRun
}

type Saved = { on?: boolean; port?: number; via?: "native" | "podman" }

export class ConflictError extends Error {}

export class LocalModelsService extends EventEmitter<{ status: [LocalRuntimeStatus] }> {
  readonly #o: LocalModelsOptions
  #phase: LocalRuntimePhase
  #done = 0
  #error: string | undefined
  #server: RuntimeServer | undefined
  #lastEmit = 0
  #pull: { model: string; done: number; total: number; error?: string } | undefined
  #pullStop: AbortController | undefined
  #podman: LocalRuntimeStatus["podman"]

  constructor(o: LocalModelsOptions) {
    super()
    this.#o = o
    this.#phase = this.#via() === "podman" ? "absent" : this.#nativePhase()
    void this.refreshPodman()
  }

  #nativePhase(): LocalRuntimePhase {
    return !this.#asset() ? "unsupported" : this.#binary() ? "installed" : "absent"
  }
  #via(): "native" | "podman" {
    return this.#saved().via === "podman" ? "podman" : "native"
  }
  #run(): PodmanRun {
    return this.#o.podman ?? podmanRunner()
  }

  /** Looks at Podman again: whether it runs containers, and whether Ollama's image is here. */
  async refreshPodman(): Promise<void> {
    const run = this.#run()
    const ready = await podmanReady(run).catch(() => ({ ok: false, why: "Podman did not answer." }))
    const image = ready.ok ? await imagePresent(run).catch(() => false) : false
    this.#podman = { ready: ready.ok, ...(ready.why ? { why: ready.why } : {}), image, ...(this.#podman?.cpuOnly ? { cpuOnly: true } : {}) }
    if (this.#via() === "podman" && (this.#phase === "absent" || this.#phase === "installed"))
      this.#phase = image ? "installed" : "absent"
    this.emit("status", this.status())
  }

  /**
   * Where the runtime runs: a program on this computer, or Ollama's container in Podman. Recorded first; a running
   * runtime is stopped, and the other starts when you start it. Models downloaded in one are not seen by the other.
   */
  async useRuntime(via: "native" | "podman"): Promise<LocalRuntimeStatus> {
    if (via === this.#via()) return this.status()
    if (via === "podman" && !this.#podman?.ready) throw new RuntimeError(this.#podman?.why ?? "Podman is not ready.")
    await this.#record("local_runtime_via", via === "podman" ? "Local models were set to run in a Podman container from the desktop." : "Local models were set to run as a program on this computer from the desktop.", { via })
    await this.#server?.stop()
    this.#server = undefined
    await this.#save({ ...this.#saved(), via, on: false })
    this.#phase = via === "podman" ? (this.#podman?.image ? "installed" : "absent") : this.#nativePhase()
    this.emit("status", this.status())
    return this.status()
  }

  #asset() {
    return assetFor(this.#o.platform ?? process.platform, this.#o.arch ?? process.arch)
  }
  /** The pinned version's program, when it is installed. */
  #pinnedBinary(): string | undefined {
    return findBinary(runtimeDir(this.#o.dataDir), this.#o.platform ?? process.platform)
  }
  /**
   * ADR 0091, updating: runtimes an earlier Codehouse installed (an older pinned version), newest first. One keeps
   * running until the pinned version is installed and has answered; only then are they removed.
   */
  #older(): Array<{ version: string; dir: string; binary: string }> {
    const root = path.join(this.#o.dataDir, "runtimes")
    if (!fs.existsSync(root)) return []
    return fs
      .readdirSync(root, { withFileTypes: true })
      .map((e) => (e.isDirectory() ? /^ollama-(\d+(?:\.\d+)*)$/.exec(e.name) : null))
      .filter((m): m is RegExpExecArray => !!m && m[1] !== OLLAMA_PIN.version)
      .map((m) => {
        const dir = path.join(root, m[0])
        return { version: m[1]!, dir, binary: findBinary(dir, this.#o.platform ?? process.platform) ?? "" }
      })
      .filter((r) => r.binary)
      .sort((a, b) => (atLeast(a.version, b.version) ? -1 : 1))
  }
  /** What runs: the pinned version, or until it is installed the newest earlier one. */
  #binary(): string | undefined {
    return this.#pinnedBinary() ?? this.#older()[0]?.binary
  }
  /** Removes earlier runtimes once the pinned one answers. Their models are in a folder of their own and stay. */
  #removeOlder(): void {
    for (const r of this.#older()) {
      try {
        fs.rmSync(r.dir, { recursive: true, force: true })
        this.#o.log?.(`local runtime: removed Ollama ${r.version}, now on ${OLLAMA_PIN.version}`)
      } catch (e) {
        this.#o.log?.(`local runtime: Ollama ${r.version} not removed yet: ${(e as Error).message}`)
      }
    }
  }
  #saved(): Saved {
    return ((this.#o.config() as { localRuntime?: Saved }).localRuntime ?? {}) as Saved
  }
  #url(port: number): string {
    return `http://127.0.0.1:${port}`
  }

  status(): LocalRuntimeStatus {
    const port = this.#saved().port
    return {
      phase: this.#phase,
      version: OLLAMA_PIN.version,
      downloadBytes: this.#asset()?.size ?? 0,
      ...(this.#phase === "downloading" ? { done: this.#done } : {}),
      ...(this.#phase === "running" && port ? { url: this.#url(port) } : {}),
      ...(this.#error ? { error: this.#error } : {}),
      ...(!this.#pinnedBinary() && this.#older()[0] ? { update: { from: this.#older()[0]!.version } } : {}),
      on: this.#saved().on === true,
      models: this.#ours()?.models ?? [],
      ...(this.#pull ? { pull: { ...this.#pull } } : {}),
      suggested: SUGGESTED_MODELS,
      via: this.#via(),
      ...(this.#podman ? { podman: { ...this.#podman } } : {}),
    }
  }

  /** The runtime settings, when they point at the runtime Codehouse runs. */
  #ours(): LocalRuntimeConfig | undefined {
    const local = this.#o.config().providers?.local as LocalRuntimeConfig | undefined
    return this.#isOurs(local) ? local : undefined
  }

  #emitSoon(): void {
    const now = Date.now()
    if (now - this.#lastEmit > 500) {
      this.#lastEmit = now
      this.emit("status", this.status())
    }
  }

  /**
   * Records the download, then pulls the model through the running runtime in the background, with progress as status
   * events. When it is done the model is added to the runtime settings with its digest, so only that copy is used.
   */
  async beginPull(model: string): Promise<void> {
    if (!MODEL_NAME.test(model)) throw new RuntimeError("That is not a model name.")
    const local = this.#ours()
    if (this.#phase !== "running" || !local) throw new RuntimeError("Start the runtime first.")
    if (this.#pull && !this.#pull.error) throw new RuntimeError(`${this.#pull.model} is still downloading.`)
    await this.#record("local_model_pull", "A model for the local runtime was downloaded from the desktop.", { model })
    const stop = new AbortController()
    this.#pullStop = stop
    this.#pull = { model, done: 0, total: 0 }
    this.emit("status", this.status())
    void this.#runPull(local.url, model, stop.signal).then(
      async (digest) => {
        await this.#record("local_model_pulled", "A model for the local runtime finished downloading.", { model, digest })
        const now = this.#ours()
        if (now) {
          const models = [...now.models.filter((m) => m.name !== model), { name: model, digest }]
          await this.#save(this.#saved(), { ...now, models })
        }
        this.#pull = undefined
        this.emit("status", this.status())
      },
      (e: Error) => {
        this.#pull = { model, done: this.#pull?.done ?? 0, total: this.#pull?.total ?? 0, error: stop.signal.aborted ? "Stopped." : e.message }
        this.emit("status", this.status())
      },
    )
  }

  /** Stops a download in progress; what was fetched so far stays with the runtime for next time. */
  stopPull(): void {
    this.#pullStop?.abort()
  }

  async #runPull(url: string, model: string, signal: AbortSignal): Promise<string> {
    const fetchFn = this.#o.fetchFn ?? fetch
    const res = await fetchFn(`${url}/api/pull`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, stream: true }),
      redirect: "error",
      signal,
    })
    if (!res.ok || !res.body) throw new RuntimeError(`The runtime answered ${res.status}.`)
    // One JSON object a line; each part of the model reports its own total and how much has arrived.
    const parts = new Map<string, { total: number; done: number }>()
    let rest = ""
    let ok = false
    const decoder = new TextDecoder()
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      rest += decoder.decode(chunk, { stream: true })
      const lines = rest.split("\n")
      rest = lines.pop() ?? ""
      for (const line of lines) {
        if (!line.trim()) continue
        const m = JSON.parse(line) as { status?: string; digest?: string; total?: number; completed?: number; error?: string }
        if (m.error) throw new RuntimeError(m.error.slice(0, 300))
        if (m.digest && typeof m.total === "number")
          parts.set(m.digest, { total: m.total, done: typeof m.completed === "number" ? m.completed : (parts.get(m.digest)?.done ?? 0) })
        if (m.status === "success") ok = true
      }
      if (this.#pull) {
        this.#pull.total = [...parts.values()].reduce((a, p) => a + p.total, 0)
        this.#pull.done = [...parts.values()].reduce((a, p) => a + p.done, 0)
        this.#emitSoon()
      }
    }
    if (!ok) throw new RuntimeError("The download ended before the runtime said it was complete.")
    const tags = (await (await fetchFn(`${url}/api/tags`, { redirect: "error" })).json()) as { models?: Array<{ name?: string; model?: string; digest?: string }> }
    const found = tags.models?.find((t) => t.name === model || t.model === model || t.name === `${model}:latest`)
    if (!found?.digest) throw new RuntimeError("The runtime does not list the model it downloaded.")
    return found.digest.replace(/^sha256:/i, "")
  }

  /** Deletes a model from the runtime and from the runtime settings, recorded first. */
  async removeModel(model: string): Promise<LocalRuntimeStatus> {
    const local = this.#ours()
    if (!local || !local.models.some((m) => m.name === model)) throw new RuntimeError("There is no such model here.")
    await this.#record("local_model_remove", "A model for the local runtime was removed from the desktop.", { model })
    if (this.#phase === "running") {
      const res = await (this.#o.fetchFn ?? fetch)(`${local.url}/api/delete`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model }),
        redirect: "error",
      })
      if (!res.ok && res.status !== 404) throw new RuntimeError(`The runtime answered ${res.status}.`)
    }
    await this.#save(this.#saved(), { ...local, models: local.models.filter((m) => m.name !== model) })
    this.emit("status", this.status())
    return this.status()
  }

  #set(phase: LocalRuntimePhase, error?: string): void {
    this.#phase = phase
    this.#error = error
    this.emit("status", this.status())
  }

  /** True when the runtime settings point at the runtime Codehouse runs, not one you set up yourself. */
  #isOurs(local: LocalRuntimeConfig | undefined): boolean {
    const port = this.#saved().port
    return !!local && local.kind === "ollama" && port !== undefined && local.url === this.#url(port)
  }

  async #record(event: string, reason: string, input: Record<string, unknown>): Promise<void> {
    const ok = await this.#o.audit.record({
      session: "desktop",
      event,
      channel: "desktop",
      tool: "settings",
      cwd: "",
      input: { runtime: "ollama", version: OLLAMA_PIN.version, ...input },
      verdict: { outcome: "allow", ruleId: "local-runtime", reason, risk: 0, decidedBy: "human-desktop", policyHash: "" },
      latencyMs: 0,
    })
    if (!ok) throw new RuntimeError("It could not be recorded, so it was not done.")
  }

  /**
   * Records the install, then downloads and unpacks in the background; progress arrives as status events. Resolves
   * once it has started, so the window is answered at once; rejects only when it cannot start.
   */
  async beginInstall(): Promise<void> {
    if (this.#via() === "podman") return this.#beginPodmanInstall()
    if (this.#phase === "unsupported") throw new RuntimeError("Codehouse does not install Ollama on this kind of computer.")
    if (this.#phase === "downloading" || this.#phase === "unpacking") return
    if (this.#pinnedBinary()) return this.#set(this.#phase === "running" ? "running" : "installed")
    const from = this.#older()[0]?.version
    await this.#record(
      from ? "local_runtime_update" : "local_runtime_install",
      from ? `The runtime for local models was updated from ${from} from the desktop.` : "The runtime for local models was installed from the desktop.",
      { bytes: this.#asset()?.size ?? 0, ...(from ? { from } : {}) },
    )
    // An earlier runtime that is running keeps running while the new one downloads, then is swapped for it.
    const wasRunning = this.#phase === "running"
    this.#done = 0
    this.#set("downloading")
    void (this.#o.install ?? installRuntime)({
      dataDir: this.#o.dataDir,
      ...(this.#o.platform ? { platform: this.#o.platform } : {}),
      ...(this.#o.arch ? { arch: this.#o.arch } : {}),
      onBytes: (n) => {
        this.#done += n
        const now = Date.now()
        if (now - this.#lastEmit > 500) {
          this.#lastEmit = now
          this.emit("status", this.status())
        }
      },
      onStep: (step) => {
        if (step === "unpacking") this.#set("unpacking")
      },
    }).then(
      async () => {
        this.#o.log?.(`local runtime: Ollama ${OLLAMA_PIN.version} installed`)
        if (!wasRunning) return this.#set("installed")
        await this.#switchToPinned(from)
      },
      (e: Error) => {
        this.#o.log?.(`local runtime: install failed: ${e.message}`)
        this.#set(wasRunning ? "running" : this.#binary() ? "installed" : "absent", e.message)
      },
    )
  }

  /** Podman: Ollama's image at the pinned version, pulled in the background (about 2 GB the first time). */
  async #beginPodmanInstall(): Promise<void> {
    if (this.#phase === "downloading") return
    if (!this.#podman?.ready) throw new RuntimeError(this.#podman?.why ?? "Podman is not ready.")
    await this.#record("local_runtime_install", "The runtime for local models was installed in Podman from the desktop.", { image: PODMAN_IMAGE })
    this.#set("downloading")
    void this.#run()(["pull", PODMAN_IMAGE], 60 * 60_000).then(async (r) => {
      if (r.code !== 0) {
        const why = r.stderr.trim().split("\n").at(-1)?.trim() || `exit ${r.code}`
        this.#o.log?.(`local runtime: podman pull failed: ${why}`)
        return this.#set("absent", `Podman could not download Ollama's image: ${why}`)
      }
      this.#o.log?.(`local runtime: ${PODMAN_IMAGE} pulled`)
      this.#podman = { ...(this.#podman ?? { ready: true }), image: true }
      this.#set("installed")
    })
  }

  /**
   * After an update while the earlier runtime ran: stop it and start the new one. If the new one does not answer, the
   * earlier one is started again and kept, so an update never leaves you without local models.
   */
  async #switchToPinned(from: string | undefined): Promise<void> {
    await this.#server?.stop()
    this.#server = undefined
    this.#phase = "installed"
    try {
      await this.start({ recorded: true })
    } catch (e) {
      const message = `Ollama ${OLLAMA_PIN.version} did not start (${(e as Error).message}), so ${from ?? "the earlier version"} is kept.`
      this.#o.log?.(`local runtime: ${message}`)
      const back = this.#older()[0]?.binary
      if (back) await this.start({ recorded: true, binary: back }).catch(() => undefined)
      this.#error = message
      this.emit("status", this.status())
    }
  }

  /**
   * Starts the runtime and points the runtime settings at it. A runtime you set up yourself is replaced only when you
   * say so (`replace`), as the window asks first.
   */
  async start(o: { replace?: boolean; recorded?: boolean; binary?: string } = {}): Promise<LocalRuntimeStatus> {
    if (this.#phase === "running") return this.status()
    const podman = this.#via() === "podman"
    const binary = podman ? "podman" : (o.binary ?? this.#binary())
    if (!binary || (podman && !this.#podman?.image)) throw new RuntimeError("Install the runtime first.")
    const local = this.#o.config().providers?.local as LocalRuntimeConfig | undefined
    if (local && !this.#isOurs(local) && !o.replace)
      throw new ConflictError("Another model runtime is set up. Replace it with the one Codehouse runs?")
    if (!o.recorded) await this.#record("local_runtime_start", "The runtime for local models was started from the desktop.", {})
    const saved = this.#saved().port
    const port = saved && (await (this.#o.portFree ?? portFree)(saved)) ? saved : await freePort()
    const server = podman
      ? new PodmanOllama({ port, run: this.#run(), ...(this.#o.fetchFn ? { fetchFn: this.#o.fetchFn } : {}), ...(this.#o.log ? { onLog: (l: string) => this.#o.log?.(l) } : {}) })
      : (this.#o.server ?? ((bin, p) => new ManagedOllama({ binary: bin, dataDir: this.#o.dataDir, port: p, ...(this.#o.log ? { onLog: (l: string) => this.#o.log?.(`ollama: ${l}`) } : {}) })))(binary, port)
    this.#server = server
    server.on("state", (s) => {
      if (this.#server !== server) return
      if (s === "failed") this.#set("failed", server.error)
    })
    this.#set("starting")
    try {
      await server.start()
    } catch (e) {
      this.#set("failed", (e as Error).message)
      throw e
    }
    const keep = this.#isOurs(local) ? (local?.models ?? []) : []
    if (server instanceof PodmanOllama) this.#podman = { ...(this.#podman ?? { ready: true, image: true }), cpuOnly: server.cpuOnly }
    await this.#save({ ...this.#saved(), on: true, port }, { kind: "ollama", url: this.#url(port), models: keep })
    // The pinned version answered, so earlier ones can go (ADR 0091: only after the new one passes its check).
    if (binary === this.#pinnedBinary()) this.#removeOlder()
    this.#set("running")
    return this.status()
  }

  /** Stops the runtime; it stays off when Codehouse starts again. Its settings and models are kept. */
  async stop(): Promise<LocalRuntimeStatus> {
    await this.#record("local_runtime_stop", "The runtime for local models was stopped from the desktop.", {})
    await this.#server?.stop()
    this.#server = undefined
    await this.#save({ ...this.#saved(), on: false })
    this.#set(this.#via() === "podman" ? (this.#podman?.image ? "installed" : "absent") : this.#binary() ? "installed" : "absent")
    return this.status()
  }

  /** When the Host starts: on again if you left it on. Never asks to replace a runtime you set up. */
  async resume(): Promise<void> {
    if (this.#via() === "podman") await this.refreshPodman()
    if (!this.#saved().on || (this.#via() === "podman" ? !this.#podman?.image : !this.#binary())) return
    try {
      await this.#record("local_runtime_resume", "The runtime for local models started with Codehouse, as it was left on.", {})
      await this.start({ recorded: true })
    } catch (e) {
      this.#o.log?.(`local runtime: not started: ${(e as Error).message}`)
    }
  }

  /** When the Host stops: the runtime stops with it, and stays on for next time if it was. */
  async close(): Promise<void> {
    const s = this.#server
    this.#server = undefined
    await s?.stop()
  }

  /** Adds to the settings file (what a newer version wrote is kept), then to the settings in memory. */
  async #save(runtime: Saved, local?: LocalRuntimeConfig): Promise<void> {
    const cfg = this.#o.config() as GatehouseConfig & { localRuntime?: Saved }
    const file = this.#o.configFile
    if (file) {
      let onDisk: Record<string, unknown> = {}
      try {
        onDisk = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>
      } catch {
        // no settings file yet
      }
      const providers = { ...((onDisk.providers as object | undefined) ?? {}), ...(local ? { local } : {}) }
      const merged = { ...onDisk, localRuntime: { ...((onDisk.localRuntime as object | undefined) ?? {}), ...runtime }, providers }
      fs.mkdirSync(path.dirname(file), { recursive: true })
      await writeFileAtomic(file, JSON.stringify(merged, null, 2) + "\n")
    }
    cfg.localRuntime = { ...(cfg.localRuntime ?? {}), ...runtime }
    if (local) cfg.providers = { ...(cfg.providers ?? {}), local } as GatehouseConfig["providers"]
  }
}

/** True when nothing listens on this port on 127.0.0.1. */
export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer()
    srv.once("error", () => resolve(false))
    srv.listen(port, "127.0.0.1", () => srv.close(() => resolve(true)))
  })
}
