import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { stamp } from "../lib/format"
import { setSessionMeta } from "../lib/sessionActions"
import { openExport } from "./ExportDialog"
import { MAIN_ACCOUNT, send, useStore } from "../store"
import { START_WAIT_MS, StartProgress } from "../surfaces/Sessions"
import { Menu } from "./Menu"
import { RenameDialog } from "./RenameDialog"

interface PastSession {
  sessionId: string
  title: string
  cwd?: string
  lastModified: number
  meta: { title?: string; pinned?: boolean; archived?: boolean }
}
interface Found {
  hits: Array<{
    sessionId: string
    title: string
    cwd?: string
    lastModified: number
    snippets: string[]
  }>
  complete: boolean
}

/**
 * Sessions from before Codehouse last started, and Claude Code sessions from elsewhere on this computer: resume one
 * where it stopped, fork a copy, rename, pin, archive, export, or search inside what was said.
 */
export function EarlierSessions() {
  const open = useStore((s) => s.sessions)
  const account = useStore((s) => s.activeAccount)
  const [list, setList] = useState<PastSession[]>()
  const [error, setError] = useState<string>()
  const [showArchived, setShowArchived] = useState(false)
  const [query, setQuery] = useState("")
  const [found, setFound] = useState<Found>()
  const [searching, setSearching] = useState(false)
  const [renaming, setRenaming] = useState<PastSession>()
  // Owner, 17 Dec: "I want to be able to resume multiple in parallel". Each session being resumed, with when it began,
  // so one resuming leaves every other row's Resume and Fork free.
  const [pending, setPending] = useState<Record<string, number>>({})
  // The same, changed at once rather than at the next render, so two that finish together still see each other.
  const inFlight = useRef(new Set<string>())

  // The account you are looking at: its own past sessions, resumed on it, since only its folder has them.
  const onAccount = account !== MAIN_ACCOUNT ? { account } : {}
  const load = useCallback(async () => {
    const r = await send({ type: "list_history", ...(account !== MAIN_ACCOUNT ? { account } : {}) })
    if (r.ok) {
      setList((r.data as PastSession[]) ?? [])
      setError(undefined)
    } else setError(r.error?.message ?? "Earlier sessions could not be read")
  }, [account])
  useEffect(() => {
    setList(undefined)
    void load()
  }, [load])

  // Sessions open now are in the table above, not here.
  const openIds = useMemo(
    () =>
      new Set(
        Object.values(open)
          .map((s) => s.sdkSessionId)
          .filter(Boolean),
      ),
    [open],
  )
  // What you type narrows the list at once by name and folder (owner); Search what was said looks inside them.
  const needle = query.trim().toLowerCase()
  const matches = (p: PastSession) =>
    !needle ||
    p.title.toLowerCase().includes(needle) ||
    (p.meta.title ?? "").toLowerCase().includes(needle) ||
    (p.cwd ?? "").toLowerCase().includes(needle)
  const listed = (list ?? []).filter(
    (p) => !openIds.has(p.sessionId) && (showArchived || !p.meta.archived),
  )
  const shown = listed
    .filter(matches)
    .sort(
      (a, b) =>
        Number(b.meta.pinned === true) - Number(a.meta.pinned === true) ||
        b.lastModified - a.lastModified,
    )

  async function resume(p: { sessionId: string; cwd?: string; title: string }, fork: boolean) {
    if (!p.cwd || inFlight.current.has(p.sessionId)) return
    inFlight.current.add(p.sessionId)
    setPending((m) => ({ ...m, [p.sessionId]: Date.now() }))
    const r = await send(
      { type: "create_session", cwd: p.cwd, resume: p.sessionId, ...(fork ? { fork: true } : {}), ...onAccount },
      START_WAIT_MS,
    )
    inFlight.current.delete(p.sessionId)
    const others = inFlight.current.size
    setPending((m) => {
      const next = { ...m }
      delete next[p.sessionId]
      return next
    })
    if (!r.ok) {
      toast.error(`${p.title}: ${r.error?.message ?? "it did not start"}`, { id: `resume-${p.sessionId}` })
      return
    }
    const id = (r.data as { sessionId: string }).sessionId
    const open = () => {
      const s = useStore.getState()
      s.selectSession(id)
      s.setRoute("workspace")
    }
    // The last one to start opens; while others are still starting you stay here, told with a way to open it.
    if (others === 0) open()
    else toast(`${p.title} is open again`, { id: `resume-${p.sessionId}`, action: { label: "Open", onClick: open } })
  }

  // Owner, 17 Dec: several chosen sessions resumed together. They start at once; the last to start opens.
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  function resumeChosen() {
    const picked = (list ?? []).filter((p) => chosen.has(p.sessionId) && p.cwd)
    setChosen(new Set())
    for (const p of picked) void resume(p, false)
  }

  async function search(e: React.FormEvent) {
    e.preventDefault()
    if (query.trim().length < 2) return
    setSearching(true)
    const r = await send({ type: "search_history", query: query.trim(), ...onAccount }, 60_000)
    setSearching(false)
    if (r.ok) setFound(r.data as Found)
    else toast.error(r.error?.message ?? "The search did not run", { id: "session" })
  }

  const change = async (p: PastSession, c: Parameters<typeof setSessionMeta>[1], said: string) => {
    if (
      await setSessionMeta({ sdkSessionId: p.sessionId, ...(p.cwd ? { cwd: p.cwd } : {}) }, c, said)
    )
      await load()
  }

  return (
    <section aria-labelledby="earlier-h" className="grid gap-3">
      <div>
        <h2 id="earlier-h" className="m-0 text-[19px]">
          Earlier sessions
        </h2>
        <p className="m-0 text-mut">
          From before Codehouse last started, and from Claude Code elsewhere on this computer.
          Resume carries on where it stopped; Fork starts a copy and leaves the original as it was.
        </p>
      </div>

      <form onSubmit={search} className="flex flex-wrap items-center gap-2" role="search">
        <input
          className="field min-w-[260px] flex-1"
          aria-label="Search inside past conversations"
          placeholder="Find by name or folder as you type"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            if (!e.target.value) setFound(undefined)
          }}
        />
        <button className="btn" disabled={searching || query.trim().length < 2}>
          {searching ? "Searching..." : "Search what was said"}
        </button>
        <label className="flex items-center gap-2 text-[13.5px]">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          Show archived
        </label>
      </form>

      {found ? (
        <div className="grid gap-1" aria-live="polite">
          <h3 className="m-0 text-[15px]">
            {found.hits.length === 0
              ? `Nothing said matches "${query.trim()}".`
              : `${found.hits.length} session${found.hits.length === 1 ? "" : "s"} mention "${query.trim()}"`}
            {found.complete ? "" : " (the search stopped early; narrow it to find more)"}
          </h3>
          <ul className="m-0 list-none divide-y divide-line border-y border-line p-0">
            {found.hits.map((h) => (
              <li key={h.sessionId} className="grid gap-1 py-2">
                <span className="flex flex-wrap items-baseline gap-2">
                  <strong>{h.title}</strong>
                  <span className="mono text-xs text-mut">{h.cwd}</span>
                  <button
                    type="button"
                    className="btn ml-auto !min-h-7"
                    disabled={!h.cwd || Boolean(pending[h.sessionId]) || openIds.has(h.sessionId)}
                    onClick={() => void resume(h, false)}
                  >
                    {pending[h.sessionId] ? "Resuming" : "Resume"}
                  </button>
                </span>
                {h.snippets.map((s, i) => (
                  <span key={i} className="text-[13.5px] text-mut">
                    {s}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="m-0 text-sev">
          {error}
        </p>
      ) : !list ? (
        <p className="m-0 text-mut">Reading earlier sessions…</p>
      ) : shown.length === 0 ? (
        <p className="m-0 text-mut">
          {listed.length && needle
            ? `No earlier session has "${query.trim()}" in its name or folder. Search what was said looks inside them.`
            : "No earlier sessions."}
        </p>
      ) : (
        <>
        {/* Owner, 17 Dec: "the option to select one or more to resume in bulk". */}
        {chosen.size ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Selected sessions">
            <span className="text-[13px]">{chosen.size} selected</span>
            <button type="button" className="btn btn-primary !min-h-8" onClick={resumeChosen}>
              Resume selected ({chosen.size})
            </button>
            <button type="button" className="btn !min-h-8" onClick={() => setChosen(new Set())}>
              Clear
            </button>
          </div>
        ) : null}
        <ul
          className="panel m-0 list-none divide-y divide-line overflow-hidden p-0"
          aria-label="Earlier sessions"
        >
          {shown.map((p) => (
            <li
              key={p.sessionId}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"
              data-resuming={pending[p.sessionId] ? "" : undefined}
            >
              <input
                type="checkbox"
                aria-label={`Select ${p.title}`}
                checked={chosen.has(p.sessionId)}
                disabled={!p.cwd || Boolean(pending[p.sessionId])}
                onChange={(e) =>
                  setChosen((c) => {
                    const next = new Set(c)
                    if (e.target.checked) next.add(p.sessionId)
                    else next.delete(p.sessionId)
                    return next
                  })
                }
              />
              <span className="grid min-w-0 flex-1">
                <span className="truncate font-semibold">
                  {p.meta.pinned ? (
                    <span className="sign mr-2 text-[12px] text-mut">Pinned</span>
                  ) : null}
                  {p.title}
                  {p.meta.archived ? (
                    <span className="sign ml-2 text-[12px] text-mut">Archived</span>
                  ) : null}
                </span>
                <span className="mono truncate text-xs text-mut">
                  {p.cwd ?? "Folder not known"}, {stamp(p.lastModified)}
                </span>
              </span>
              {pending[p.sessionId] ? (
                <span className="basis-full sm:basis-auto">
                  <StartProgress since={pending[p.sessionId]!} what="Starting this session again" />
                </span>
              ) : null}
              <button
                type="button"
                className="btn !min-h-8"
                disabled={!p.cwd || Boolean(pending[p.sessionId])}
                onClick={() => void resume(p, false)}
              >
                {pending[p.sessionId] ? "Resuming" : "Resume"}
              </button>
              <button
                type="button"
                className="btn !min-h-8"
                disabled={!p.cwd || Boolean(pending[p.sessionId])}
                onClick={() => void resume(p, true)}
              >
                Fork
              </button>
              <Menu
                label={`More for ${p.title}`}
                className="btn !min-h-8"
                align="end"
                button={<span aria-hidden="true">&middot;&middot;&middot;</span>}
                items={[
                  { label: "Rename...", onSelect: () => setRenaming(p) },
                  {
                    label: p.meta.pinned ? "Unpin" : "Pin to the top",
                    onSelect: () =>
                      void change(
                        p,
                        { pinned: !p.meta.pinned },
                        p.meta.pinned ? "Unpinned." : "Pinned.",
                      ),
                  },
                  {
                    label: "Export...",
                    onSelect: () =>
                      openExport({
                        title: p.title,
                        sdkSessionId: p.sessionId,
                        ...(p.cwd ? { cwd: p.cwd } : {}),
                      }),
                  },
                  {
                    label: p.meta.archived ? "Unarchive" : "Archive",
                    onSelect: () =>
                      void change(
                        p,
                        { archived: !p.meta.archived },
                        p.meta.archived
                          ? "Back in the list."
                          : "Archived. Show archived brings it back.",
                      ),
                  },
                ]}
              />
            </li>
          ))}
        </ul>
        </>
      )}
      {renaming ? (
        <RenameDialog
          current={renaming.meta.title ?? renaming.title}
          fallback="the title Claude Code gave it"
          onClose={() => setRenaming(undefined)}
          onSave={(title) =>
            void change(renaming, { title }, title ? `Renamed to ${title}.` : "Title removed.")
          }
        />
      ) : null}
    </section>
  )
}
