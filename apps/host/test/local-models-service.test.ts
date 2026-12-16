// ADR 0091: the runtime for local models, installed and started from the desktop. Recorded before it is done, the
// runtime settings pointed at it by adding to the settings file, a runtime you set up yourself replaced only when you
// say so, and on again with Codehouse only if you left it on.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify from "fastify"
import { afterEach, describe, expect, it } from "vitest"
import type { GatehouseConfig } from "@gatehouse/shared/node"
import { registerLocalModelsRoutes } from "../src/providers/local-models-api.js"
import { LocalModelsService, type RuntimeServer } from "../src/providers/local-models-service.js"
import { runtimeDir, type InstallOptions, type ServeState } from "../src/providers/ollama-managed.js"

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

function setup(opts: { config?: Record<string, unknown>; recordOk?: boolean; installed?: boolean } = {}) {
  const dataDir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-localmodels-")))
  dirs.push(dataDir)
  const configFile = path.join(dataDir, "config.json")
  const onDisk = { theme: "dark", newerSetting: { kept: true }, ...(opts.config ?? {}) }
  fs.writeFileSync(configFile, JSON.stringify(onDisk))
  const config = structuredClone(onDisk) as unknown as GatehouseConfig
  const records: Array<{ event: string }> = []
  const installs: InstallOptions[] = []
  const servers: Array<{ port: number; stopped: boolean }> = []
  const placeBinary = () => {
    fs.mkdirSync(runtimeDir(dataDir), { recursive: true })
    fs.writeFileSync(path.join(runtimeDir(dataDir), "ollama.exe"), "")
  }
  if (opts.installed) placeBinary()
  const svc = new LocalModelsService({
    dataDir,
    config: () => config,
    configFile,
    platform: "win32",
    arch: "x64",
    audit: {
      record: async (e: { event: string }) => {
        records.push(e)
        return opts.recordOk !== false
      },
    } as never,
    install: async (o) => {
      installs.push(o)
      o.onBytes?.(100)
      o.onStep?.("unpacking")
      placeBinary()
      return path.join(runtimeDir(dataDir), "ollama.exe")
    },
    server: (_bin, port) => {
      const s = { port, stopped: false }
      servers.push(s)
      let state: ServeState = "stopped"
      const fake: RuntimeServer = {
        start: async () => {
          state = "running"
          return `http://127.0.0.1:${port}`
        },
        stop: async () => {
          s.stopped = true
          state = "stopped"
        },
        get state() {
          return state
        },
        error: undefined,
        on: () => fake,
      }
      return fake
    },
    portFree: async () => true,
  })
  const file = () => JSON.parse(fs.readFileSync(configFile, "utf8")) as Record<string, any>
  return { svc, config, records, installs, servers, file, dataDir }
}

const settle = () => new Promise((r) => setTimeout(r, 20))

describe("installing the runtime for local models", () => {
  it("is recorded first, then downloads and unpacks in the background, reporting each step", async () => {
    const { svc, records, installs } = setup()
    expect(svc.status()).toMatchObject({ phase: "absent", version: expect.any(String), on: false })
    expect(svc.status().downloadBytes).toBeGreaterThan(1_000_000_000)
    const phases: string[] = []
    // Progress comes as more status events in the same phase; the steps are the changes of phase.
    svc.on("status", (s) => (phases.at(-1) === s.phase ? undefined : phases.push(s.phase)))
    await svc.beginInstall()
    await settle()
    expect(records.map((r) => r.event)).toEqual(["local_runtime_install"])
    expect(installs).toHaveLength(1)
    expect(phases).toEqual(["downloading", "unpacking", "installed"])
    expect(svc.status().phase).toBe("installed")
  })

  it("does nothing that could not be recorded", async () => {
    const { svc, installs } = setup({ recordOk: false })
    await expect(svc.beginInstall()).rejects.toThrow(/could not be recorded/)
    expect(installs).toHaveLength(0)
    expect(svc.status().phase).toBe("absent")
  })

  it("is not offered where Codehouse pins no build", () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-localmodels-"))
    dirs.push(dataDir)
    const svc = new LocalModelsService({ dataDir, config: () => ({}) as GatehouseConfig, audit: { record: async () => true } as never, platform: "linux", arch: "x64" })
    expect(svc.status().phase).toBe("unsupported")
  })
})

describe("starting and stopping the runtime", () => {
  it("points the runtime settings at it on 127.0.0.1, adding to the settings file, and keeps what else is there", async () => {
    const { svc, file, records, servers } = setup({ installed: true })
    const s = await svc.start()
    const port = servers[0]!.port
    expect(s).toMatchObject({ phase: "running", on: true, url: `http://127.0.0.1:${port}` })
    expect(records.map((r) => r.event)).toEqual(["local_runtime_start"])
    const f = file()
    expect(f.localRuntime).toEqual({ on: true, port })
    expect(f.providers.local).toEqual({ kind: "ollama", url: `http://127.0.0.1:${port}`, models: [] })
    expect(f.theme).toBe("dark")
    expect(f.newerSetting).toEqual({ kept: true })
  })

  it("replaces a runtime you set up yourself only when you say so", async () => {
    const own = { kind: "openai-compatible", url: "http://127.0.0.1:5272", models: [{ name: "phi" }] }
    const { svc, file } = setup({ installed: true, config: { providers: { local: own } } })
    await expect(svc.start()).rejects.toThrow(/Another model runtime is set up/)
    expect(file().providers.local).toEqual(own)
    await svc.start({ replace: true })
    expect(file().providers.local.kind).toBe("ollama")
  })

  it("keeps its port and its models across a stop and a start, and stays off once stopped", async () => {
    const { svc, file, config } = setup({ installed: true })
    await svc.start()
    const port = file().localRuntime.port
    // You list a model you downloaded (the panel saves it through PUT /api/providers).
    ;(config.providers as { local: { models: Array<{ name: string }> } }).local.models = [{ name: "qwen3:14b" }]
    await svc.stop()
    expect(file().localRuntime).toEqual({ on: false, port })
    await svc.start()
    expect(file().localRuntime).toEqual({ on: true, port })
    expect(file().providers.local.models).toEqual([{ name: "qwen3:14b" }])
  })

  it("starts again with Codehouse only if you left it on, and stops with it", async () => {
    const off = setup({ installed: true, config: { localRuntime: { on: false, port: 41234 } } })
    await off.svc.resume()
    expect(off.servers).toHaveLength(0)
    const on = setup({ installed: true, config: { localRuntime: { on: true, port: 41234 } } })
    await on.svc.resume()
    expect(on.servers.map((s) => s.port)).toEqual([41234])
    expect(on.records.map((r) => r.event)).toEqual(["local_runtime_resume"])
    await on.svc.close()
    expect(on.servers[0]!.stopped).toBe(true)
    // Closing with Codehouse leaves it on for next time.
    expect(on.file().localRuntime.on).toBe(true)
  })
})

describe("the desktop's routes for the runtime", () => {
  it("say what replacing would mean, and refuse what could not be recorded", async () => {
    const own = { kind: "ollama", url: "http://127.0.0.1:11434", models: [] }
    const { svc } = setup({ installed: true, config: { providers: { local: own } } })
    const app = Fastify()
    registerLocalModelsRoutes(app, svc)
    expect((await app.inject({ method: "GET", url: "/api/local-runtime" })).json()).toMatchObject({ phase: "installed" })
    const conflict = await app.inject({ method: "POST", url: "/api/local-runtime/start", payload: {} })
    expect(conflict.statusCode).toBe(409)
    expect(conflict.json()).toMatchObject({ replace: true })
    const ok = await app.inject({ method: "POST", url: "/api/local-runtime/start", payload: { replace: true } })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ phase: "running" })

    const refused = setup({ recordOk: false })
    const app2 = Fastify()
    registerLocalModelsRoutes(app2, refused.svc)
    expect((await app2.inject({ method: "POST", url: "/api/local-runtime/install" })).statusCode).toBe(503)
  })
})
