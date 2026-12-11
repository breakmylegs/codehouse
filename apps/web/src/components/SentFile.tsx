import { useEffect, useId, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { api } from "../lib/api"
import { CopyButton } from "./CopyButton"

type Read =
  | { kind: "text"; text: string; size: number; truncated: boolean }
  | { kind: "binary"; size: number }
  | { kind: "blocked"; reason: string; size: number }

/**
 * Owner, 11 Dec: "I want to be able to click it to see the text if I want to then re-read what was sent." A file you
 * sent (a large paste is sent as one) opens here, read only, from the session's folder where it was saved.
 */
export function SentFileViewer({ sessionId, rel, name, onClose }: { sessionId: string; rel: string; name: string; onClose: () => void }) {
  const [read, setRead] = useState<Read>()
  const [error, setError] = useState<string>()
  const id = useId()
  const close = useRef<HTMLButtonElement>(null)
  const back = useRef<HTMLElement | null>(null)
  useEffect(() => {
    back.current = document.activeElement as HTMLElement | null
    close.current?.focus()
    return () => back.current?.focus?.()
  }, [])
  useEffect(() => {
    void api<Read>("GET", `/api/files/read?session=${encodeURIComponent(sessionId)}&path=${encodeURIComponent(rel)}`).then((r) => {
      if (r.ok && r.data) setRead(r.data)
      else setError(r.error ?? "This file cannot be opened")
    })
  }, [sessionId, rel])
  const title = /(^|-)pasted-text(-\d+)?\.txt$/i.test(name) ? "Pasted text you sent" : name
  return createPortal(
    <div className="picture-viewer !cursor-default" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-h`}
        className="panel grid w-[min(760px,94vw)] gap-3 p-4"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <h2 id={`${id}-h`} className="m-0 text-[17px]">
          {title}
        </h2>
        {error ? (
          <p role="alert" className="m-0 text-[13px] text-sev">
            {error}
          </p>
        ) : !read ? (
          <p className="m-0 text-[13px] text-mut">Opening...</p>
        ) : read.kind === "text" ? (
          <>
            <pre
              tabIndex={0}
              aria-label={title}
              className="field mono m-0 h-[min(60vh,520px)] overflow-auto whitespace-pre-wrap text-[12.5px] [overflow-wrap:anywhere]"
            >
              {read.text}
            </pre>
            {read.truncated ? <p className="m-0 text-[12.5px] text-mut">Only the start of this file is shown.</p> : null}
          </>
        ) : (
          <p className="m-0 text-[13px] text-mut">
            {read.kind === "blocked" ? read.reason : "This file is not text, so it cannot be shown here."}
          </p>
        )}
        <div className="flex gap-2">
          {read?.kind === "text" ? <CopyButton text={read.text} what="the text" /> : null}
          <button ref={close} type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
