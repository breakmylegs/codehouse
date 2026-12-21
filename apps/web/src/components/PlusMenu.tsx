import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { api } from "../lib/api"
import { fillPrompt, variablesOf, type SavedPrompt } from "../lib/prompts"
import type { SessionMeta } from "../lib/sessionMeta"
import { dropStashed, stashed, stashLabel, takeStashed, type StashedDraft } from "../lib/stash"
import { Icon } from "./Icon"
import { PhoneSheet } from "./PhoneSheet"
import { usePhone } from "../lib/phone"
import { mentionOf } from "../lib/linkSessions"
import { useStore } from "../store"
import { addDir } from "../lib/addDir"
import { REMOTE } from "../lib/remoteUpload"

type Panel = "none" | "prompts" | "stash" | "commands" | "connectors" | "plugins" | "sessions"

/**
 * The composer's plus menu: attach files or photos, mention a folder, use a saved prompt, and see the session's slash commands, skills,
 * connectors and plugins. Attached files are mentioned in the prompt with @ and their path in the session folder.
 */
export function PlusMenu({
  sessionId,
  meta,
  onInsert,
  onPictures,
  onFiles,
  onDeviceFiles,
  onStash,
  onRestore,
  disabled,
}: {
  sessionId: string
  meta: SessionMeta | undefined
  onInsert: (text: string) => void
  /** Pictures among the files you add, shown as thumbnails rather than paths. */
  onPictures?: (rels: string[]) => void
  /** Other files it attached, shown as icons by the prompt box rather than mentioned in its text. */
  onFiles?: (rels: string[]) => void
  /**
   * R-140: files chosen on this device (a phone's photos, camera or files) when Codehouse is reached through Neighbourhood
   * Watch, where a file window would open on the computer instead.
   */
  onDeviceFiles?: (files: File[]) => void
  /** T-043: put what is in the prompt box aside; false when there is nothing to stash. */
  onStash?: () => boolean
  /** T-043: bring a stashed draft back into the prompt box. */
  onRestore?: (d: StashedDraft) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const phone = usePhone()
  const [panel, setPanel] = useState<Panel>("none")
  const [busy, setBusy] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  // Through Neighbourhood Watch the file window must be this device's own, not one on the computer.
  const fromDevice = REMOTE && onDeviceFiles !== undefined

  const close = () => {
    setOpen(false)
    setPanel("none")
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      // Every way of closing goes back to the top of the menu, so it opens there next time.
      if (root.current && !root.current.contains(e.target as Node)) close()
    }
    window.addEventListener("mousedown", onDown)
    return () => window.removeEventListener("mousedown", onDown)
  }, [open])

  const [prompts, setPrompts] = useState<SavedPrompt[] | undefined>()
  async function loadPrompts() {
    const r = await api<{ prompts: SavedPrompt[] }>("GET", "/api/prompts")
    setPrompts(r.ok && r.data ? r.data.prompts : [])
  }

  async function addFiles() {
    close()
    setBusy(true)
    const picked = await api<{ paths: string[] }>("POST", "/api/files/pick-files", {
      session: sessionId,
    })
    if (!picked.ok) {
      setBusy(false)
      toast.error(picked.error ?? "The file window could not open")
      return
    }
    const paths = picked.data?.paths ?? []
    if (paths.length === 0) {
      setBusy(false)
      return
    }
    const r = await api<{ files: Array<{ path: string; rel?: string; error?: string }> }>(
      "POST",
      "/api/files/attach",
      { session: sessionId, paths },
    )
    setBusy(false)
    if (!r.ok || !r.data) {
      toast.error(r.error ?? "The files were not attached")
      return
    }
    const ok = r.data.files.filter((f) => f.rel)
    const isPicture = (rel: string) => /\.(png|jpe?g|gif|webp)$/i.test(rel)
    const pictures = ok.map((f) => f.rel as string).filter((rel) => onPictures && isPicture(rel))
    const others = ok.map((f) => f.rel as string).filter((rel) => !pictures.includes(rel))
    if (pictures.length) onPictures?.(pictures)
    if (others.length && onFiles) onFiles(others)
    else if (others.length) onInsert(others.map((rel) => `@${rel}`).join(" ") + " ")
    for (const f of r.data.files.filter((x) => x.error))
      toast.error(`${f.path.split(/[\\/]/).pop()}: ${f.error}`)
  }

  /** /add-dir: the session works in that folder too; it starts again on the same conversation with it. */
  async function workInFolder() {
    close()
    const r = await api<{ path: string | null }>("POST", "/api/pick-folder", {})
    if (!r.ok) return void toast.error(r.error ?? "The folder window could not open")
    if (r.data?.path) await addDir(sessionId, r.data.path)
  }

  async function addFolder() {
    close()
    const r = await api<{ path: string | null }>("POST", "/api/pick-folder", {})
    if (r.ok && r.data?.path) onInsert(`@${r.data.path} `)
    else if (!r.ok) toast.error(r.error ?? "The folder window could not open")
  }

  const commands = meta ? [...new Set([...meta.slashCommands, ...meta.skills])].sort() : []

  return (
    <div ref={root} className="relative">
      {fromDevice ? (
        <input
          ref={picker}
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const chosen = [...(e.target.files ?? [])]
            e.target.value = ""
            if (chosen.length) onDeviceFiles?.(chosen)
          }}
        />
      ) : null}
      <button
        type="button"
        className="btn composer-icon"
        aria-label="Add files, a folder, a saved prompt, or see commands"
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={disabled || busy}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="new" />
      </button>
      {open ? (
        <PhoneWrap phone={phone} onClose={close}>
        <div
          role="menu"
          aria-label="Add to the prompt"
          onKeyDown={(e) => e.key === "Escape" && close()}
          className={
            phone
              ? "phone-actions grid gap-0.5"
              : "panel absolute bottom-11 left-0 z-20 grid w-[300px] gap-0.5 p-1.5 shadow-[0_8px_24px_rgb(0_0_0/0.18)]"
          }
        >
          {panel === "none" ? (
            <>
              <MenuItem
                label="Add files or photos"
                hint="From anywhere; copied into the folder"
                onClick={() => {
                  if (!fromDevice) return void addFiles()
                  // Opened while the tap is still going on, as a phone's browser needs.
                  picker.current?.click()
                  close()
                }}
              />
              <MenuItem
                label="Add a folder"
                hint="Mention a folder by its path"
                onClick={() => void addFolder()}
              />
              {useStore.getState().sessions[sessionId]?.kind !== "chat" ? (
                <MenuItem
                  label="Work in another folder too"
                  hint="Your rules treat it as part of the project"
                  onClick={() => void workInFolder()}
                />
              ) : null}
              <MenuItem
                label="Saved prompts"
                hint="Yours, with any blanks filled in"
                onClick={() => {
                  setPanel("prompts")
                  void loadPrompts()
                }}
                more
              />
              {onStash ? (
                <MenuItem
                  label="Stash this draft"
                  hint="Put it aside; the box clears"
                  onClick={() => {
                    if (!onStash()) toast("There is nothing in the prompt box to stash.", { id: "stash" })
                    close()
                  }}
                />
              ) : null}
              {onRestore ? (
                <MenuItem label="Stashed drafts" hint={`${stashed().length} put aside`} onClick={() => setPanel("stash")} more />
              ) : null}
              <MenuItem
                label="Sessions as context"
                hint="Claude may read one you name"
                onClick={() => setPanel("sessions")}
                more
              />
              <MenuItem
                label="Slash commands and skills"
                hint={`${commands.length} available`}
                onClick={() => setPanel("commands")}
                more
              />
              <MenuItem
                label="Connectors"
                hint={`${meta?.connectors.length ?? 0} in this session`}
                onClick={() => setPanel("connectors")}
                more
              />
              <MenuItem
                label="Plugins"
                hint={`${meta?.plugins.length ?? 0} loaded`}
                onClick={() => setPanel("plugins")}
                more
              />
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn !min-h-7 w-fit gap-1.5 !px-2.5 !text-[13px]"
                onClick={() => setPanel("none")}
              >
                <span aria-hidden="true">&lsaquo;</span> Back
              </button>
              <div className="max-h-72 overflow-auto">
                {panel === "prompts" ? (
                  <SavedPromptsPanel
                    prompts={prompts}
                    onUse={(text) => {
                      onInsert(text)
                      close()
                    }}
                  />
                ) : panel === "stash" ? (
                  <StashPanel
                    onRestore={(d) => {
                      onRestore?.(d)
                      close()
                    }}
                  />
                ) : panel === "sessions" ? (
                  <SessionsPanel
                    self={sessionId}
                    onPick={(s) => {
                      onInsert(mentionOf(s))
                      close()
                    }}
                  />
                ) : panel === "commands" ? (
                  commands.length ? (
                    commands.map((c) => (
                      <MenuItem
                        key={c}
                        label={`/${c.replace(/^\//, "")}`}
                        mono
                        onClick={() => {
                          onInsert(`/${c.replace(/^\//, "")} `)
                          close()
                        }}
                      />
                    ))
                  ) : (
                    <Empty text="The session lists its commands once it has started a turn." />
                  )
                ) : panel === "connectors" ? (
                  meta?.connectors.length ? (
                    meta.connectors.map((c) => (
                      <p
                        key={c.name}
                        role="menuitem"
                        className="m-0 flex items-center gap-2 px-2 py-1 text-[13px]"
                      >
                        <span className="mono">{c.name}</span>
                        <span className="sign ml-auto text-[12px] text-mut">{c.status}</span>
                      </p>
                    ))
                  ) : (
                    <Empty text="No connectors in this session. The organisation's managed settings may block outside MCP servers." />
                  )
                ) : meta?.plugins.length ? (
                  meta.plugins.map((p) => (
                    <p
                      key={p.name}
                      role="menuitem"
                      className="m-0 flex items-center gap-2 px-2 py-1 text-[13px]"
                    >
                      <span className="mono">{p.name}</span>
                      {p.version ? (
                        <span className="sign ml-auto text-[12px] text-mut">{p.version}</span>
                      ) : null}
                    </p>
                  ))
                ) : (
                  <Empty text="No plugins loaded in this session." />
                )}
              </div>
            </>
          )}
        </div>
        </PhoneWrap>
      ) : null}
    </div>
  )
}

/** Owner, 9 Dec (ADR 0087): on a phone the menu is an action sheet on top of the page, not a box over the prompt. */
function PhoneWrap({ phone, onClose, children }: { phone: boolean; onClose: () => void; children: React.ReactNode }) {
  return phone ? (
    <PhoneSheet label="Add to the prompt" kind="action" onClose={onClose}>
      {children}
    </PhoneSheet>
  ) : (
    <>{children}</>
  )
}

/** T-049: the open sessions other than this one, newest first, to name as context. */
function SessionsPanel({ self, onPick }: { self: string; onPick: (s: { id: string; project: string }) => void }) {
  const sessions = useStore((st) => st.sessions)
  const others = Object.values(sessions)
    .filter((s) => s.id !== self && s.state !== "ended")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  if (!others.length) return <Empty text="No other session is open." />
  return (
    <>
      {others.map((s) => (
        <MenuItem key={s.id} label={s.title ?? s.project} hint={s.title ? s.project : undefined} onClick={() => onPick(s)} />
      ))}
    </>
  )
}

function MenuItem({
  label,
  hint,
  onClick,
  more,
  mono,
}: {
  label: string
  hint?: string
  onClick: () => void
  more?: boolean
  mono?: boolean
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className="flex w-full items-center gap-2 rounded border-0 bg-transparent px-2 py-1.5 text-left text-[14px] hover:bg-s2"
      onClick={onClick}
    >
      <span className={mono ? "mono text-[13px]" : "sign font-medium"}>{label}</span>
      {hint ? <span className="ml-auto text-[12px] text-mut">{hint}</span> : null}
      {more ? (
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="text-mut">
          <path d="M3 1.5 7 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      ) : null}
    </button>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="m-0 px-2 py-1.5 text-[13px] text-mut">{text}</p>
}

/** Your saved prompts in the + menu (W1-14): choose one, fill in its blanks, and it goes into the prompt box. */
function SavedPromptsPanel({
  prompts,
  onUse,
}: {
  prompts: SavedPrompt[] | undefined
  onUse: (text: string) => void
}) {
  const [chosen, setChosen] = useState<SavedPrompt>()
  const [values, setValues] = useState<Record<string, string>>({})
  if (prompts === undefined)
    return <p className="m-0 p-2 text-[13px] text-mut">Reading your prompts…</p>
  if (prompts.length === 0)
    return (
      <p className="m-0 p-2 text-[13px] text-mut">
        No saved prompts yet. Add them on the Prompts page; {"{{name}}"} in one is a blank you fill
        in when you use it.
      </p>
    )
  if (chosen) {
    const vars = variablesOf(chosen.text)
    return (
      <form
        className="grid gap-2 p-1"
        aria-label={`Fill in ${chosen.title}`}
        onSubmit={(e) => {
          e.preventDefault()
          onUse(fillPrompt(chosen.text, values))
        }}
      >
        <strong className="text-[13.5px]">{chosen.title}</strong>
        {vars.map((v, i) => (
          <label key={v} className="grid gap-0.5 text-[13px]">
            <span>{v}</span>
            <input
              className="field"
              autoFocus={i === 0}
              value={values[v] ?? ""}
              onChange={(e) => setValues((x) => ({ ...x, [v]: e.target.value }))}
            />
          </label>
        ))}
        <button type="submit" className="btn btn-primary w-fit">
          Put it in the prompt box
        </button>
      </form>
    )
  }
  return (
    <ul className="m-0 grid list-none gap-0.5 p-0" aria-label="Saved prompts">
      {prompts.map((p) => (
        <li key={p.id}>
          <MenuItem
            label={p.title}
            hint={
              variablesOf(p.text).length ? `Asks for ${variablesOf(p.text).join(", ")}` : undefined
            }
            onClick={() => (variablesOf(p.text).length ? setChosen(p) : onUse(p.text))}
          />
        </li>
      ))}
    </ul>
  )
}

/** T-043: the drafts you put aside, newest first; choose one to bring it back, or delete it. */
function StashPanel({ onRestore }: { onRestore: (d: StashedDraft) => void }) {
  const [list, setList] = useState(stashed)
  if (!list.length)
    return <Empty text="Nothing stashed. Stash this draft puts what you are writing aside, with its files, to bring back later in any session." />
  return (
    <ul className="m-0 grid list-none gap-0.5 p-0" aria-label="Stashed drafts">
      {list.map((d) => (
        <li key={d.id} className="flex items-center gap-1">
          <MenuItem
            label={stashLabel(d)}
            hint={[d.project, d.at ? new Date(d.at).toLocaleDateString() : ""].filter(Boolean).join(", ") || undefined}
            onClick={() => {
              const taken = takeStashed(d.id)
              if (taken) onRestore(taken)
            }}
          />
          <button
            type="button"
            className="btn !min-h-7 !px-2 !text-[12.5px]"
            aria-label={`Delete the stashed draft ${stashLabel(d)}`}
            onClick={() => {
              dropStashed(d.id)
              setList(stashed())
            }}
          >
            Delete
          </button>
        </li>
      ))}
    </ul>
  )
}
