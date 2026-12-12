import { useEffect, useState } from "react"
import { api } from "../lib/api"
import { usePhone } from "../lib/phone"
import { PhoneSheet } from "./PhoneSheet"
import { Icon } from "./Icon"

type Listing = { path: string; parent?: string; folders: Array<{ name: string; path: string }>; more: number }

/**
 * Owner, 12 Dec: "On CNW if I want to start a new session i can't open the file browser link. It does nothing." Through
 * Neighbourhood Watch, or on a phone, Choose a folder... opens this instead of a window on the computer's own screen:
 * the computer's folders, from the places sessions work in (`/api/folders`), one tap to go in, Use this folder to pick.
 * On a phone it is a sheet (ADR 0087); elsewhere it sits in the form.
 */
export function FolderBrowser({ start, onPick, onClose }: { start?: string; onPick: (path: string) => void; onClose: () => void }) {
  const phone = usePhone()
  const [roots, setRoots] = useState<Array<{ name: string; path: string }>>()
  const [here, setHere] = useState<Listing>()
  const [error, setError] = useState<string>()

  async function open(p?: string) {
    setError(undefined)
    if (!p) {
      setHere(undefined)
      const r = await api<{ roots: Array<{ name: string; path: string }> }>("GET", "/api/folders")
      if (!r.ok || !r.data) return setError(r.error ?? "The folders could not be read.")
      return setRoots(r.data.roots)
    }
    const r = await api<Listing>("GET", `/api/folders?path=${encodeURIComponent(p)}`)
    if (!r.ok || !r.data) return setError(r.error ?? "That folder could not be read.")
    setHere(r.data)
  }
  useEffect(() => {
    void (async () => {
      // Where the form already points, when it can be opened; the starting places otherwise.
      if (start?.trim()) {
        const r = await api<Listing>("GET", `/api/folders?path=${encodeURIComponent(start.trim())}`)
        if (r.ok && r.data) return setHere(r.data)
      }
      await open()
    })()
    // Once, on opening.
  }, [])

  const body = (
    <div className="folder-browser grid gap-2">
      {here ? (
        <>
          <p className="mono m-0 text-[12.5px] text-mut [overflow-wrap:anywhere]" aria-label="This folder">
            {here.path}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => onPick(here.path)}>
              Use this folder
            </button>
            <button type="button" className="btn" onClick={() => void open(here.parent)}>
              {here.parent ? "Up" : "Starting places"}
            </button>
          </div>
        </>
      ) : null}
      {error ? (
        <p role="alert" className="m-0 text-[13px] text-sev">
          {error}
        </p>
      ) : null}
      <ul className="folder-list m-0 grid list-none p-0" aria-label={here ? "Folders in it" : "Starting places"}>
        {(here ? here.folders : (roots ?? [])).map((f) => (
          <li key={f.path}>
            <button type="button" className="folder-row" onClick={() => void open(f.path)}>
              <Icon name="files" size={16} />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span aria-hidden="true">&rsaquo;</span>
            </button>
          </li>
        ))}
      </ul>
      {here && here.folders.length === 0 ? <p className="m-0 text-[13px] text-mut">No folders in here.</p> : null}
      {here?.more ? <p className="m-0 text-[12.5px] text-mut">{here.more} more not shown: type the folder instead.</p> : null}
      {!here && roots?.length === 0 ? (
        <p className="m-0 text-[13px] text-mut">No starting places yet: type the folder, and it is one from then on.</p>
      ) : null}
    </div>
  )
  if (phone)
    return (
      <PhoneSheet label="Choose a folder" title="Choose a folder" onClose={onClose}>
        {body}
      </PhoneSheet>
    )
  return (
    <section aria-label="Choose a folder" className="panel grid gap-2 p-3">
      <span className="flex items-center justify-between">
        <strong className="text-[14px]">Choose a folder</strong>
        <button type="button" className="btn !min-h-7" onClick={onClose}>
          Close
        </button>
      </span>
      {body}
    </section>
  )
}
