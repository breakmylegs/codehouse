import { useEffect, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"
import { BoundaryCards, type Boundaries } from "./BoundaryCards"
import { LocalModelsCard } from "./LocalModelsCard"

interface LocalRuntime {
  kind: "ollama" | "openai-compatible" | "gateway"
  url: string
  models: Array<{ name: string; digest?: string }>
  forwardsTo?: string
  keeps?: "nothing" | "30-days" | "unknown"
  /** C-067: an OpenAI-compatible runtime that is Foundry Local. */
  profile?: "foundry-local"
}
/** The runtime as the page offers it: Foundry Local is saved as an OpenAI-compatible server with its profile. */
type Choice = LocalRuntime["kind"] | "foundry-local"
type Check =
  | { ok: true; models: string[]; version?: string; left: Array<{ name: string; why: string }> }
  | { ok: false; code: string; reason: string }
interface ProvidersView {
  enabled: boolean
  local?: LocalRuntime
  check?: Check
  boundaries?: Boundaries
  /** D-086: the model that also judges Claude's done-claims. */
  claimJudge?: string
}

/** The providers block as the settings file holds it, for the settings page's next save. */
const blockOf = (v: ProvidersView) => ({
  multi: { enabled: v.enabled },
  ...(v.local ? { local: v.local } : {}),
  ...(v.boundaries ? { boundaries: v.boundaries } : {}),
  ...(v.claimJudge ? { claimJudge: { model: v.claimJudge } } : {}),
})

/** "name" or "name sha256:digest", one a line. */
function parseModels(text: string): LocalRuntime["models"] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [name = "", digest] = l.split(/\s+/)
      return digest ? { name, digest } : { name }
    })
}

/**
 * Settings: other AI providers (ADR 0011). A model runtime on this computer, one you install or the Ollama Codehouse
 * installs when you choose it (ADR 0091, the Local models card), and the models you allow. Chats on it are in Plan mode with read-only tools, and every tool call
 * goes to the Approver as Claude's do. `onSaved` tells the settings page, so its next save keeps this.
 */
export function ProvidersPanel({ onSaved }: { onSaved?: (providers: unknown) => void }) {
  const [view, setView] = useState<ProvidersView>()
  const [enabled, setEnabled] = useState(false)
  const [kind, setKind] = useState<Choice>("ollama")
  const [url, setUrl] = useState("http://127.0.0.1:11434")
  const [models, setModels] = useState("")
  const [forwardsTo, setForwardsTo] = useState("")
  const [keeps, setKeeps] = useState<NonNullable<LocalRuntime["keeps"]>>("unknown")
  const gateway = kind === "gateway"
  const [claimJudge, setClaimJudge] = useState("")
  const [busy, setBusy] = useState(false)

  const show = (v: ProvidersView) => {
    setView(v)
    setEnabled(v.enabled)
    setClaimJudge(v.claimJudge ?? "")
    if (v.local) {
      setKind(v.local.profile === "foundry-local" ? "foundry-local" : v.local.kind)
      setUrl(v.local.url)
      setForwardsTo(v.local.forwardsTo ?? "")
      setKeeps(v.local.keeps ?? "unknown")
      setModels(v.local.models.map((m) => (m.digest ? `${m.name} ${m.digest}` : m.name)).join("\n"))
    }
  }
  const reload = () => {
    void api<ProvidersView>("GET", "/api/providers").then((r) => r.ok && r.data && show(r.data))
  }
  useEffect(reload, [])

  // C-067: Foundry Local's port changes each time it starts, so ask Codehouse where it is now.
  const [finding, setFinding] = useState(false)
  async function findFoundry() {
    setFinding(true)
    const r = await api<{ found: boolean; url?: string; models?: string[] }>("GET", "/api/providers/foundry")
    setFinding(false)
    if (!r.ok || !r.data?.found || !r.data.url) {
      toast.error("Foundry Local is not running on this computer. Start it (foundry server start), then try again.", { id: "settings" })
      return
    }
    setUrl(r.data.url)
    if (!models.trim() && r.data.models?.length) setModels(r.data.models.join("\n"))
    toast(`Foundry Local found at ${r.data.url}`, { id: "settings" })
  }

  async function save() {
    setBusy(true)
    const list = parseModels(models)
    const r = await api<ProvidersView>("PUT", "/api/providers", {
      enabled,
      ...(list.length
        ? {
            local: {
              ...(kind === "foundry-local" ? { kind: "openai-compatible", profile: "foundry-local" } : { kind }),
              url: url.trim(),
              models: list,
              ...(gateway ? { forwardsTo: forwardsTo.trim(), keeps } : {}),
            },
          }
        : {}),
      // D-086: none turns it off.
      claimJudge: !gateway && list.some((m) => m.name === claimJudge) ? claimJudge : "",
    })
    setBusy(false)
    if (!r.ok || !r.data) {
      toast.error(r.errors?.[0] ?? r.error ?? "Not saved", { id: "settings" })
      return
    }
    show(r.data)
    onSaved?.(blockOf(r.data))
    toast("Other AI providers saved", { id: "settings" })
  }

  const check = view?.check
  // B19: what this computer can run, said where you choose models.
  const [profile, setProfile] = useState<{
    advice: string
    memoryGb: number
    gpu?: { name: string; memoryGb: number; atLeast: boolean }
  }>()
  useEffect(() => {
    void api<typeof profile>("GET", "/api/providers/profile").then(
      (r) => r.ok && r.data && setProfile(r.data),
    )
  }, [])
  return (
    <>
      <LocalModelsCard gpuGb={profile?.gpu?.memoryGb} onChanged={reload} />
      <p className="m-0 text-xs text-mut">
        Chat with a model that runs on this computer instead of Claude: the Ollama above, or one you install yourself
        (Ollama, or a server that speaks the OpenAI chat API: Foundry Local, llama.cpp, LM Studio). It must listen on
        this computer only, Ollama must be 0.17.1 or newer, and only the
        models you list are offered. Chats on it are in Plan mode with read-only tools, and every
        tool call goes to the Approver, as Claude&apos;s do. Nothing goes to another company.
      </p>
      <p className="m-0 text-xs text-mut">
        Or a hosted model (Azure OpenAI and others) through your organisation&apos;s gateway on this
        computer (LiteLLM, an Azure API Management gateway or an IT agent). The gateway holds the
        provider&apos;s credentials; Codehouse sends it no key or password, ever. Your words then
        leave this computer through it, with your redaction list applied first, and the chat says
        where they go.
      </p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        <span>Offer these models in Start a chat (preview)</span>
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          <span>Runtime</span>
          <select
            className="field"
            value={kind}
            onChange={(e) => setKind(e.target.value as Choice)}
          >
            <option value="ollama">Ollama</option>
            <option value="foundry-local">Foundry Local</option>
            <option value="openai-compatible">OpenAI-compatible server</option>
            <option value="gateway">Your organisation&apos;s gateway (hosted models)</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span>Address on this computer</span>
          <input
            className="field w-64"
            value={url}
            spellCheck={false}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        {kind === "foundry-local" ? (
          <button type="button" className="btn" disabled={finding} onClick={() => void findFoundry()}>
            {finding ? "Finding…" : "Find it"}
          </button>
        ) : null}
      </div>
      {kind === "foundry-local" ? (
        <p className="m-0 text-xs text-mut">
          Foundry Local listens on a new port each time it starts. Find it fills in where it is now and the models it has
          downloaded; find it again after it restarts. Each model&apos;s licence is shown before you first use it.
        </p>
      ) : null}
      {gateway ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">
            <span>It forwards to</span>
            <input
              className="field w-56"
              maxLength={60}
              placeholder="Azure OpenAI"
              value={forwardsTo}
              onChange={(e) => setForwardsTo(e.target.value)}
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span>What that provider keeps</span>
            <select
              className="field"
              value={keeps}
              onChange={(e) => setKeeps(e.target.value as NonNullable<LocalRuntime["keeps"]>)}
            >
              <option value="nothing">Nothing (zero data retention)</option>
              <option value="30-days">Up to 30 days</option>
              <option value="unknown">Not known</option>
            </select>
          </label>
        </div>
      ) : null}
      {profile ? (
        <p className="m-0 text-xs" role="note">
          This computer: {profile.memoryGb} GB of memory
          {profile.gpu
            ? `, ${profile.gpu.name} (${profile.gpu.atLeast ? "at least " : ""}${profile.gpu.memoryGb} GB)`
            : ", no graphics card Windows reports"}
          . {profile.advice}
        </p>
      ) : null}
      <label className="grid gap-1 text-sm">
        <span>
          Models you allow, one a line (a name, and for Ollama optionally its sha256 digest)
        </span>
        <textarea
          className="field mono"
          rows={3}
          spellCheck={false}
          value={models}
          onChange={(e) => setModels(e.target.value)}
        />
      </label>
      {!gateway ? (
        <label className="grid gap-1 text-sm">
          <span>Also check Claude&apos;s &quot;done&quot; for reward hacks with</span>
          <select className="field w-fit" value={claimJudge} onChange={(e) => setClaimJudge(e.target.value)}>
            <option value="">No model (the built-in check still runs)</option>
            {parseModels(models).map((m) => (
              <option key={m.name} value={m.name}>
                {m.name}
              </option>
            ))}
          </select>
          <span className="text-xs text-mut">
            It reads the change&apos;s diff on this computer and can only lower a claim to Unverified, never pass one.
          </span>
        </label>
      ) : null}
      <div>
        <button type="button" className="btn" disabled={busy} onClick={() => void save()}>
          {busy ? "Checking…" : "Save and check"}
        </button>
      </div>
      {check ? (
        <p role="status" className="m-0 text-xs">
          {check.ok
            ? `Ready${check.version ? ` (Ollama ${check.version})` : ""}: ${check.models.join(", ")}.${
                check.left.length
                  ? ` Left out: ${check.left.map((l) => `${l.name} (${l.why})`).join("; ")}.`
                  : ""
              }`
            : `Not ready: ${check.reason}`}
        </p>
      ) : null}
      {view ? (
        <BoundaryCards
          boundaries={view.boundaries}
          onSaved={(v) => {
            show(v as ProvidersView)
            onSaved?.(blockOf(v as ProvidersView))
          }}
        />
      ) : null}
    </>
  )
}
