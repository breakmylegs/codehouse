import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { api, type ApiResult } from "../lib/api"
import { useStore } from "../store"

/** What `GET /api/local-runtime` answers (ADR 0091). */
interface Status {
  phase: "unsupported" | "absent" | "downloading" | "unpacking" | "installed" | "starting" | "running" | "failed"
  version: string
  downloadBytes: number
  done?: number
  url?: string
  error?: string
  on: boolean
  /** An earlier Ollama is installed and this Codehouse pins a newer one. */
  update?: { from: string }
  models: Array<{ name: string; digest?: string }>
  pull?: { model: string; done: number; total: number; error?: string }
  suggested: ReadonlyArray<{ name: string; gb: number; what: string }>
  /** Owner, 18 Dec: a program on this computer, or Ollama's container in Podman. Absent from older Hosts: native. */
  via?: "native" | "podman"
  podman?: { ready: boolean; why?: string; image: boolean; cpuOnly?: boolean }
}

const gb = (bytes: number) => (bytes / 1e9).toFixed(1)
const percent = (done: number, total: number) => (total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0)

/** A model fits when it and some room to work in sit inside the graphics card's own memory. */
const fits = (modelGb: number, gpuGb: number | undefined) => gpuGb !== undefined && modelGb * 1.2 <= gpuGb

/**
 * ADR 0091: local models Codehouse installs and runs when you choose it. Install fetches the pinned Ollama (its size is
 * said first), Start runs it on this computer only, and models are downloaded by name, each pinned to the copy fetched.
 * `onChanged` tells the panel to read the runtime settings again, as this writes them.
 */
export function LocalModelsCard({ gpuGb, onChanged }: { gpuGb?: number; onChanged?: () => void }) {
  const [s, setS] = useState<Status>()
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState("")
  const [replaceAsk, setReplaceAsk] = useState(false)
  const models = useRef<string>("")

  async function load() {
    const r = await api<Status>("GET", "/api/local-runtime")
    if (r.ok && r.data) setS(r.data)
  }
  useEffect(() => {
    void load()
  }, [])

  // Progress as the Host sends it (local_runtime messages), and read again every five seconds while something is
  // under way in case a message was missed.
  const live = useStore((st) => st.localRuntime) as Status | undefined
  useEffect(() => {
    if (live) setS(live)
  }, [live])
  const working = !!s && (s.phase === "downloading" || s.phase === "unpacking" || s.phase === "starting" || (!!s.pull && !s.pull.error))
  useEffect(() => {
    if (!working) return
    const t = setInterval(() => void load(), 5000)
    return () => clearInterval(t)
  }, [working])

  // The runtime settings change when it starts or a model arrives or goes, so the panel reads them again.
  useEffect(() => {
    if (!s) return
    const now = `${s.phase === "running" ? s.url : ""}|${s.models.map((m) => m.name).join(",")}`
    if (models.current && models.current !== now) onChanged?.()
    models.current = now
  }, [s, onChanged])

  async function post(path: string, body?: unknown): Promise<ApiResult<Status>> {
    setBusy(true)
    const r = await api<Status>("POST", path, body)
    setBusy(false)
    if (r.ok && r.data) setS(r.data)
    return r
  }

  async function start(replace = false) {
    const r = await post("/api/local-runtime/start", replace ? { replace: true } : {})
    if (r.status === 409) return setReplaceAsk(true)
    setReplaceAsk(false)
    if (!r.ok) toast.error(r.error ?? "Not started", { id: "local-runtime" })
  }

  async function act(path: string, body?: unknown, done?: string) {
    const r = await post(path, body)
    if (!r.ok) toast.error(r.error ?? "Not done", { id: "local-runtime" })
    else if (done) toast(done, { id: "local-runtime" })
  }

  if (!s || (s.phase === "unsupported" && !s.podman?.ready)) return null
  const running = s.phase === "running"
  const inPodman = s.via === "podman"
  const pulling = s.pull && !s.pull.error ? s.pull : undefined
  const have = new Set(s.models.map((m) => m.name))

  return (
    <section className="grid gap-2 rounded border border-line p-3" aria-label="Local models">
      <h3 className="m-0 text-sm font-semibold">Local models</h3>
      <p className="m-0 text-xs text-mut">
        Codehouse can install Ollama {s.version} for you and run models on this computer, using its graphics card. It
        listens on this computer only, nothing you type leaves it, and {inPodman ? "Ollama's own image is used at that version" : "the download is checked against the copy Codehouse pins before anything runs"}.
      </p>

      {s.podman?.ready || inPodman ? (
        <fieldset className="m-0 grid gap-1 border-0 p-0">
          <legend className="text-sm">Where it runs</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="local-runtime-via" checked={inPodman} disabled={busy || running || !s.podman?.ready} onChange={() => void act("/api/local-runtime/via", { via: "podman" })} />
            In a Podman container (recommended: kept apart from your files)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="local-runtime-via" checked={!inPodman} disabled={busy || running} onChange={() => void act("/api/local-runtime/via", { via: "native" })} />
            As a program on this computer
          </label>
          {running ? <span className="text-xs text-mut">Stop it to change where it runs. Models downloaded in one are not seen by the other.</span> : null}
          {inPodman && s.podman && !s.podman.ready ? (
            <span className="flex flex-wrap items-center gap-2 text-xs text-danger">
              {s.podman.why ?? "Podman is not ready."}
              <button type="button" className="btn !min-h-7" disabled={busy} onClick={() => void act("/api/local-runtime/podman/check")}>
                Check again
              </button>
            </span>
          ) : null}
        </fieldset>
      ) : null}

      {s.phase === "absent" ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn" disabled={busy} onClick={() => void act("/api/local-runtime/install")}>
            {inPodman ? "Download Ollama's image (about 2 GB)" : `Install Ollama (${gb(s.downloadBytes)} GB download)`}
          </button>
          {s.error ? <span className="text-xs text-danger">Last try: {s.error}</span> : null}
        </div>
      ) : null}

      {s.phase === "downloading" || s.phase === "unpacking" ? (
        <div className="grid gap-1" role="status">
          {inPodman ? <progress className="w-full" /> : <progress className="w-full" max={100} value={s.phase === "unpacking" ? 100 : percent(s.done ?? 0, s.downloadBytes)} />}
          <span className="text-xs text-mut">
            {inPodman
              ? "Podman is downloading Ollama's image. This takes a few minutes the first time."
              : s.phase === "unpacking"
              ? "Checked. Unpacking…"
              : `Downloading: ${gb(s.done ?? 0)} of ${gb(s.downloadBytes)} GB`}
          </span>
        </div>
      ) : null}

      {s.phase === "installed" || s.phase === "failed" || s.phase === "starting" || running ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm" role="status">
            {running ? `Running ${inPodman ? "in Podman" : "on this computer"} (${s.url})${inPodman && s.podman?.cpuOnly ? ", on the processor: Podman cannot reach the graphics card" : ""}` : s.phase === "starting" ? "Starting…" : s.phase === "failed" ? "Stopped with a problem" : "Installed, not running"}
          </span>
          {running ? (
            <button type="button" className="btn" disabled={busy} onClick={() => void act("/api/local-runtime/stop", undefined, "Local models stopped")}>
              Stop
            </button>
          ) : (
            <button type="button" className="btn" disabled={busy || s.phase === "starting"} onClick={() => void start()}>
              Start
            </button>
          )}
          {s.phase === "failed" && s.error ? <span className="text-xs text-danger">{s.error}</span> : null}
        </div>
      ) : null}

      {s.update && (s.phase === "installed" || s.phase === "running" || s.phase === "failed") ? (
        <div className="flex flex-wrap items-center gap-2" role="note">
          <span className="text-xs">
            Ollama {s.update.from} is installed; this version of Codehouse uses {s.version}. It keeps working until the
            update is in and has started, and your models stay.
          </span>
          <button type="button" className="btn !min-h-7" disabled={busy} onClick={() => void act("/api/local-runtime/install")}>
            Update to {s.version} ({gb(s.downloadBytes)} GB download)
          </button>
        </div>
      ) : null}

      {replaceAsk ? (
        <div className="grid gap-2 rounded border border-line p-2" role="alertdialog" aria-label="Replace your model runtime">
          <p className="m-0 text-sm">
            Another model runtime is set up below. Starting this one replaces it in these settings. Your runtime itself is
            not touched, and you can set it up again later.
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn" disabled={busy} onClick={() => void start(true)}>
              Replace
            </button>
            <button type="button" className="btn" onClick={() => setReplaceAsk(false)}>
              Keep mine
            </button>
          </div>
        </div>
      ) : null}

      {running ? (
        <>
          {s.models.length ? (
            <ul className="m-0 grid list-none gap-1 p-0" aria-label="Downloaded models">
              {s.models.map((m) => (
                <li key={m.name} className="flex items-center gap-2 text-sm">
                  <span className="mono">{m.name}</span>
                  <button type="button" className="btn !min-h-7" disabled={busy} onClick={() => void act("/api/local-runtime/remove", { model: m.name }, `${m.name} removed`)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-xs text-mut">No models yet. Choose one below.</p>
          )}

          {pulling ? (
            <div className="grid gap-1" role="status">
              <progress className="w-full" max={100} value={percent(pulling.done, pulling.total)} />
              <div className="flex items-center gap-2 text-xs text-mut">
                <span>
                  Downloading {pulling.model}
                  {pulling.total ? `: ${gb(pulling.done)} of ${gb(pulling.total)} GB` : "…"}
                </span>
                <button type="button" className="btn !min-h-7" onClick={() => void act("/api/local-runtime/pull/stop")}>
                  Stop
                </button>
              </div>
            </div>
          ) : (
            <>
              {s.pull?.error ? (
                <p className="m-0 text-xs text-danger">
                  {s.pull.model} was not downloaded: {s.pull.error}
                </p>
              ) : null}
              <ul className="m-0 grid list-none gap-1 p-0" aria-label="Suggested models">
                {s.suggested
                  .filter((m) => !have.has(m.name))
                  .map((m) => (
                    <li key={m.name} className="flex flex-wrap items-center gap-2 text-sm">
                      <button type="button" className="btn !min-h-7" disabled={busy} onClick={() => void act("/api/local-runtime/pull", { model: m.name })}>
                        Download
                      </button>
                      <span className="mono">{m.name}</span>
                      <span className="text-xs text-mut">
                        {m.what}, {m.gb} GB
                        {gpuGb !== undefined ? (fits(m.gb, gpuGb) ? ", fits your graphics card" : ", larger than your graphics card's memory (slower)") : ""}
                      </span>
                    </li>
                  ))}
              </ul>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (name.trim()) void act("/api/local-runtime/pull", { model: name.trim() }).then(() => setName(""))
                }}
              >
                <label className="grid gap-1 text-sm">
                  <span>Or any model in Ollama&apos;s library, by name</span>
                  <input className="field w-64 mono" value={name} spellCheck={false} placeholder="qwen3:14b" onChange={(e) => setName(e.target.value)} />
                </label>
                <button type="submit" className="btn" disabled={busy || !name.trim()}>
                  Download
                </button>
              </form>
              <p className="m-0 text-xs text-mut">
                Each model is pinned to the copy downloaded, and its licence is shown before you first use it. Turn on
                &quot;Offer these models in Start a chat&quot; below to chat with them.
              </p>
            </>
          )}
        </>
      ) : null}
    </section>
  )
}
