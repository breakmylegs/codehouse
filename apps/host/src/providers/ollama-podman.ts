/**
 * Owner, 18 Dec: "Podman and WSLv2 is installed on the local machine now. This section should have the ability to run
 * local LLM models that codehouse can use". ADR 0091's runtime, Ollama at the pinned version, run as Ollama's own
 * container image in Podman instead of as a program on this computer: kept apart from your files, published on
 * 127.0.0.1 only (invariant 7), its models in a volume of their own. It asks Podman for the NVIDIA graphics card
 * (CDI, `nvidia.com/gpu=all`) and, if Podman cannot give it, runs on the processor and says so.
 */
import { execFile } from "node:child_process"
import { EventEmitter } from "node:events"
import fs from "node:fs"
import path from "node:path"
import { OLLAMA_PIN, RuntimeError, type ServeState } from "./ollama-managed.js"

export const PODMAN_IMAGE = `docker.io/ollama/ollama:${OLLAMA_PIN.version}`
export const PODMAN_CONTAINER = "codehouse-ollama"
export const PODMAN_VOLUME = "codehouse-ollama-models"
const READY_MS = 180_000

export type PodmanRun = (args: string[], timeoutMs?: number) => Promise<{ code: number; stdout: string; stderr: string }>

/** Where Podman is: on the PATH, or where its Windows installer puts it (a Host started before the install). */
export function podmanCommand(env: NodeJS.ProcessEnv = process.env, exists: (p: string) => boolean = fs.existsSync): string {
  const dirs = (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean)
  for (const d of dirs) for (const n of ["podman.exe", "podman"]) if (exists(path.join(d, n))) return path.join(d, n)
  for (const base of [env.ProgramFiles, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Programs")])
    if (base) {
      const p = path.join(base, "RedHat", "Podman", "podman.exe")
      if (exists(p)) return p
    }
  return "podman"
}

export function podmanRunner(command = podmanCommand()): PodmanRun {
  return (args, timeoutMs = 60_000) =>
    new Promise((resolve) => {
      execFile(command, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (e, stdout, stderr) => {
        const code = e ? (typeof (e as { code?: unknown }).code === "number" ? ((e as { code: number }).code) : 1) : 0
        resolve({ code, stdout: String(stdout), stderr: String(stderr || (e && !stdout ? e.message : "")) })
      })
    })
}

/** Whether Podman answers, and its machine is running (on Windows it runs in WSL 2). */
export async function podmanReady(run: PodmanRun): Promise<{ ok: boolean; why?: string }> {
  const r = await run(["info", "--format", "{{.Host.OS}}"], 30_000).catch(() => ({ code: 1, stdout: "", stderr: "Podman did not answer." }))
  if (r.code === 0) return { ok: true }
  const said = r.stderr.trim().split(/\r?\n/)[0] ?? ""
  return { ok: false, why: /ENOENT|not recognized|not found/i.test(said) ? "Podman is not installed." : `Podman is not ready: ${said || "it did not answer"}. Start its machine (podman machine start).` }
}

export const imagePresent = async (run: PodmanRun): Promise<boolean> => (await run(["image", "exists", PODMAN_IMAGE])).code === 0

/** Runs `ollama serve` in a container on 127.0.0.1:<port>. Ready when it answers /api/version. */
export class PodmanOllama extends EventEmitter<{ state: [ServeState] }> {
  #state: ServeState = "stopped"
  #error: string | undefined
  /** It runs without the graphics card, because Podman could not give it one. */
  cpuOnly = false

  constructor(
    readonly o: { port: number; run: PodmanRun; fetchFn?: typeof fetch; readyMs?: number; onLog?: (l: string) => void },
  ) {
    super()
  }
  get state(): ServeState {
    return this.#state
  }
  get error(): string | undefined {
    return this.#error
  }
  get url(): string {
    return `http://127.0.0.1:${this.o.port}`
  }
  #set(s: ServeState): void {
    this.#state = s
    this.emit("state", s)
  }

  async start(): Promise<string> {
    if (this.#state === "running" || this.#state === "starting") return this.url
    this.#error = undefined
    this.#set("starting")
    const { run } = this.o
    // One of ours left from before (Codehouse closed without stopping it): replaced.
    await run(["rm", "--force", "--ignore", PODMAN_CONTAINER]).catch(() => undefined)
    const args = (gpu: boolean) => [
      "run", "--detach", "--rm", "--name", PODMAN_CONTAINER,
      "--publish", `127.0.0.1:${this.o.port}:11434`,
      "--volume", `${PODMAN_VOLUME}:/root/.ollama`,
      "--pull", "never",
      ...(gpu ? ["--device", "nvidia.com/gpu=all"] : []),
      PODMAN_IMAGE,
    ]
    let r = await run(args(true), 120_000)
    if (r.code !== 0 && /cdi|nvidia|device/i.test(r.stderr)) {
      this.o.onLog?.(`podman: no graphics card for the container (${r.stderr.trim().split(/\r?\n/)[0]}); on the processor`)
      await run(["rm", "--force", "--ignore", PODMAN_CONTAINER]).catch(() => undefined)
      this.cpuOnly = true
      r = await run(args(false), 120_000)
    }
    if (r.code !== 0) return this.#fail(`Podman did not start the runtime: ${r.stderr.trim().split(/\r?\n/)[0] || `exit ${r.code}`}`)
    const until = Date.now() + (this.o.readyMs ?? READY_MS)
    const fetchFn = this.o.fetchFn ?? fetch
    while (Date.now() < until) {
      try {
        const res = await fetchFn(`${this.url}/api/version`, { redirect: "error", signal: AbortSignal.timeout(2000) })
        if (res.ok) {
          this.#set("running")
          return this.url
        }
      } catch {
        // not answering yet
      }
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    await this.stop()
    return this.#fail("The runtime in Podman did not answer in time.")
  }

  #fail(message: string): never {
    this.#error = message
    this.#set("failed")
    throw new RuntimeError(message)
  }

  async stop(): Promise<void> {
    await this.o.run(["stop", "--time", "5", "--ignore", PODMAN_CONTAINER], 30_000).catch(() => undefined)
    this.#set("stopped")
  }
}
