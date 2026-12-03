import { useEffect, useState } from "react"
import { toast } from "sonner"
import { listProfiles, removeProfile, saveProfile, startProfile, type LaunchProfile } from "../lib/launchProfiles"
import { onWantedProfile, takeWantedProfile } from "../lib/jumpList"

const MODES: Array<{ id: NonNullable<LaunchProfile["mode"]>; label: string }> = [
  { id: "default", label: "Manual" },
  { id: "plan", label: "Plan" },
  { id: "acceptEdits", label: "Accept edits" },
  { id: "auto", label: "Auto" },
]
const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const

type Draft = { name: string; cwd: string; model: string; effort: string; mode: NonNullable<LaunchProfile["mode"]>; worktree: boolean; prompt: string }
const EMPTY: Draft = { name: "", cwd: "", model: "", effort: "", mode: "default", worktree: false, prompt: "" }

/**
 * E-011 (ADR 0044): Sessions, Launch profiles. A named set-up (folder, model, effort, mode, a new worktree or not, a
 * first prompt with {blanks}) started in one go. Never Extreme approval; every check a start has still applies.
 */
export function LaunchProfiles() {
  const [profiles, setProfiles] = useState<LaunchProfile[]>()
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [filling, setFilling] = useState<{ p: LaunchProfile; values: Record<string, string> }>()
  const [busy, setBusy] = useState(false)
  const load = async () => {
    const r = await listProfiles()
    if (r.ok && r.data) setProfiles(r.data.profiles)
  }
  useEffect(() => {
    void load()
  }, [])
  // E-041: a profile chosen from the jump list or the Dock menu: started, or its blanks asked for first.
  useEffect(() => {
    if (!profiles) return
    const pick = () => {
      const id = takeWantedProfile()
      const p = id ? profiles.find((x) => x.id === id) : undefined
      if (id && !p) toast("That launch profile is not there any more.", { id: "profile" })
      if (p) {
        if (p.blanks.length) setFilling({ p, values: {} })
        else void start(p)
      }
    }
    pick()
    return onWantedProfile(pick)
  }, [profiles])
  if (!profiles) return null

  async function start(p: LaunchProfile, values: Record<string, string> = {}) {
    setBusy(true)
    const r = await startProfile(p, values)
    setBusy(false)
    setFilling(undefined)
    if (r.error) toast(r.error, { id: "profile" })
    else toast(`Started ${p.name}.`, { id: "profile" })
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const r = await saveProfile({
      name: draft.name,
      cwd: draft.cwd,
      mode: draft.mode,
      ...(draft.model.trim() ? { model: draft.model.trim() } : {}),
      ...(draft.effort ? { effort: draft.effort as NonNullable<LaunchProfile["effort"]> } : {}),
      ...(draft.worktree ? { worktree: true } : {}),
      ...(draft.prompt.trim() ? { prompt: draft.prompt.trim() } : {}),
    })
    if (!r.ok) return void toast.error(r.error ?? "It was not saved.", { id: "profile" })
    setDraft(EMPTY)
    setAdding(false)
    await load()
  }

  return (
    <section className="panel grid gap-3 p-4" aria-label="Launch profiles">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 text-[17px]">Launch profiles</h2>
        {!adding ? (
          <button type="button" className="btn" onClick={() => setAdding(true)}>
            New profile
          </button>
        ) : null}
      </div>
      {profiles.length === 0 && !adding ? (
        <p className="m-0 text-[13px] text-mut">A set-up you start often, in one go: its folder, model, effort, mode and first prompt.</p>
      ) : null}
      <ul className="m-0 grid list-none gap-2 p-0">
        {profiles.map((p) => (
          <li key={p.id} className="grid gap-1">
            <span className="flex flex-wrap items-center gap-2">
              <strong>{p.name}</strong>
              <span className="mono truncate text-[12.5px] text-mut">{p.cwd}</span>
              <span className="text-[12.5px] text-mut">
                {[MODES.find((m) => m.id === (p.mode ?? "default"))?.label, p.model, p.effort, p.worktree ? "new worktree" : ""].filter(Boolean).join(", ")}
              </span>
              <span className="ml-auto flex gap-2">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => (p.blanks.length ? setFilling({ p, values: {} }) : void start(p))}
                >
                  Start
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-label={`Remove the profile ${p.name}`}
                  onClick={async () => {
                    if (!confirm(`Remove the profile ${p.name}?`)) return
                    await removeProfile(p.id)
                    await load()
                  }}
                >
                  Remove
                </button>
              </span>
            </span>
            {filling?.p.id === p.id ? (
              <form
                className="grid gap-2"
                aria-label={`Fill in ${p.name}`}
                onSubmit={(e) => {
                  e.preventDefault()
                  void start(p, filling.values)
                }}
              >
                {p.blanks.map((b) => (
                  <label key={b} className="grid gap-1 text-[13px]">
                    {b}
                    <input className="field" value={filling.values[b] ?? ""} onChange={(e) => setFilling({ p, values: { ...filling.values, [b]: e.target.value } })} />
                  </label>
                ))}
                <div className="flex gap-2">
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    Start {p.name}
                  </button>
                  <button type="button" className="btn" onClick={() => setFilling(undefined)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
      {adding ? (
        <form className="grid gap-2" aria-label="New launch profile" onSubmit={(e) => void add(e)}>
          <label className="grid gap-1 text-[13px]">
            Name
            <input className="field" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </label>
          <label className="grid gap-1 text-[13px]">
            Folder
            <input className="field mono" value={draft.cwd} onChange={(e) => setDraft({ ...draft, cwd: e.target.value })} />
          </label>
          <div className="flex flex-wrap gap-3">
            <label className="grid gap-1 text-[13px]">
              Mode
              <select className="field" value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as Draft["mode"] })}>
                {MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-[13px]">
              Model
              <input className="field" placeholder="The default" value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} />
            </label>
            <label className="grid gap-1 text-[13px]">
              Effort
              <select className="field" value={draft.effort} onChange={(e) => setDraft({ ...draft, effort: e.target.value })}>
                <option value="">The default</option>
                {EFFORTS.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 self-end text-[13px]">
              <input type="checkbox" checked={draft.worktree} onChange={(e) => setDraft({ ...draft, worktree: e.target.checked })} />
              In a new worktree
            </label>
          </div>
          <label className="grid gap-1 text-[13px]">
            First prompt (optional; write a blank as {"{url}"})
            <textarea className="field" rows={3} value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={!draft.name.trim() || !draft.cwd.trim()}>
              Save the profile
            </button>
            <button type="button" className="btn" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </section>
  )
}
