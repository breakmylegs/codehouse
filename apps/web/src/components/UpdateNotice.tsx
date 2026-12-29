import { useEffect, useId, useState } from "react"
import { createPortal } from "react-dom"
import { useStore } from "../store"
import { moveOverLine, noteLines, updateCall, updateNow, type UpdateStatus } from "../lib/update"

/** The version you chose Later for. It shows again when Codehouse next opens. */
let laterFor = ""

/**
 * A thin bar across the top of the window while a newer version is out, with Update now on it (owner, 30 Oct). Your
 * sessions come back by themselves after the switch. What is new opens the details, and Later hides the bar until
 * Codehouse next opens. Updating is one choice: Codehouse downloads only what changed, closes, switches and opens again.
 */
export function UpdateNotice() {
  const update = useStore((s) => s.update)
  const conn = useStore((s) => s.conn)
  const [open, setOpen] = useState(false)
  const [later, setLater] = useState(laterFor)

  useEffect(() => {
    if (conn === "open") void updateCall("GET", "/api/update")
  }, [conn])

  const target = update?.latest?.version
  // A copy that arrived by an old update route says it is finishing the move, and offers to try again if it failed.
  if (update?.moveOver)
    return (
      <div
        role="region"
        aria-label="Codehouse is finishing its update"
        className="update-bar shell"
      >
        <span aria-live="polite" className="min-w-0">
          {moveOverLine(update.moveOver)}
        </span>
        {update.moveOver.phase === "failed" ? (
          <span className="ml-auto flex flex-wrap gap-2">
            <button
              className="btn btn-primary"
              onClick={() => void updateCall("POST", "/api/update/move-over")}
            >
              Finish the move
            </button>
          </span>
        ) : null}
      </div>
    )
  // FI-022 (R-312): an automatic update is coming, with Later and Cancel.
  if (update?.autoNotice && update.phase !== "applying") return <AutoNotice notice={update.autoNotice} />
  if (!update || !update.available || !update.canInstall || target === undefined) return null
  // The Host keeps "Update now": it switches as soon as the version is ready.
  const wanted = update.applyWhenReady === target
  const busy = update.phase === "applying" || wanted
  if (later === target && !busy && !open) return null
  const p = update.progress
  const pct = p && p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : undefined
  const text =
    update.phase === "applying"
      ? `Codehouse is switching to ${target}. It opens again by itself in a moment.`
      : wanted
        ? `Getting Codehouse ${target} ready${pct !== undefined ? `, ${pct}%` : ""}. It switches by itself when it is ready.`
        : update.phase === "failed" && update.error
          ? update.error
          : `Codehouse ${target} is ${update.phase === "ready" ? "ready" : "out"}. Your sessions come back after it restarts.`
  return (
    <>
      <div role="region" aria-label="New version of Codehouse" className="update-bar shell">
        <span aria-live="polite" className="min-w-0">
          {text}
        </span>
        <span className="ml-auto flex flex-wrap gap-2">
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void updateNow(target)}
          >
            {update.phase === "failed" ? "Try again" : busy ? "Updating" : "Update now"}
          </button>
          <button className="btn" onClick={() => setOpen(true)} aria-haspopup="dialog">
            What is new
          </button>
          {busy ? null : (
            <button
              className="btn"
              onClick={() => {
                laterFor = target
                setLater(target)
              }}
            >
              Later
            </button>
          )}
        </span>
      </div>
      {open
        ? createPortal(
            <UpdateDialog update={update} onClose={() => setOpen(false)} />,
            document.body,
          )
        : null}
    </>
  )
}

/**
 * FI-022 (owner through Everworld, R-312): "Codehouse will update in 5 minutes", with Update now, Later (an hour) and
 * Cancel (not this version). At the mark it waits for the first moment no session is working or waiting on you.
 */
export function AutoNotice({ notice }: { notice: { version: string; dueAt: string } }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5_000)
    return () => clearInterval(t)
  }, [])
  const left = Math.ceil((Date.parse(notice.dueAt) - now) / 60_000)
  const text =
    left > 0
      ? `Codehouse will update to ${notice.version} in ${left} minute${left === 1 ? "" : "s"}. Your sessions come back after it restarts.`
      : `Codehouse updates to ${notice.version} as soon as no session is working or waiting on you.`
  return (
    <div role="region" aria-label="Codehouse will update" className="update-bar shell">
      <span aria-live="polite" className="min-w-0">
        {text}
      </span>
      <span className="ml-auto flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => void updateNow(notice.version)}>
          Update now
        </button>
        <button className="btn" onClick={() => void updateCall("POST", "/api/update/auto/later")}>
          Later
        </button>
        <button className="btn" onClick={() => void updateCall("POST", "/api/update/auto/cancel")}>
          Cancel
        </button>
      </span>
    </div>
  )
}

/** How the last switch went, once, under the header. */
export function UpdateResult() {
  const r = useStore((s) => s.update?.lastResult)
  if (!r) return null
  const text =
    r.mode === "moveover"
      ? r.ok
        ? `Codehouse ${r.to} is installed in its own folder now, and updates itself from here on.`
        : `Codehouse could not move into its own folder, so it stayed where it was. ${r.reason ?? ""} Your data and sessions are safe.`
      : r.ok
        ? r.mode === "rollback"
          ? `Codehouse went back to ${r.to}. Version ${r.from} is skipped; you can offer it again in Settings.`
          : `Codehouse was updated to ${r.to}.`
        : `The update to ${r.to} did not start, so Codehouse went back to ${r.from}. ${r.reason ?? ""} It will not be offered again until a newer version comes out.`
  return (
    <div
      role="status"
      className="flex items-center gap-3 border-b border-line bg-s1 px-4 py-2 text-sm"
    >
      <span className={r.ok ? "" : "font-semibold"}>{text}</span>
      <button
        className="btn ml-auto"
        onClick={() => void updateCall("POST", "/api/update/dismiss")}
      >
        Dismiss
      </button>
    </div>
  )
}

function UpdateDialog({ update, onClose }: { update: UpdateStatus; onClose: () => void }) {
  const titleId = useId()
  const sessions = useStore((s) => s.sessions)
  const running = Object.values(sessions).filter(
    (x) => x.state !== "ended" && x.state !== "error",
  ).length
  const target = update.latest?.version as string
  // The Host keeps "Update now": it switches as soon as the version is ready, even if this dialog is closed.
  const wanted = update.applyWhenReady === target

  useEffect(() => {
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && update.phase !== "applying" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose, update.phase])

  const go = () => void updateNow(target)
  const p = update.progress
  const pct = p && p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : undefined
  const busy = update.phase === "applying" || wanted

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/30">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="panel grid w-[520px] max-w-[92vw] gap-3 p-5"
      >
        <h2 id={titleId} className="m-0 text-lg font-semibold">
          Codehouse {target} is {update.phase === "ready" ? "ready" : "available"}
        </h2>
        <p className="m-0 text-sm text-mut">You have {update.current}.</p>
        {update.latest?.notes ? (
          <div>
            <h3 className="m-0 mb-1 text-sm font-semibold">What is new</h3>
            <ul className="m-0 max-h-48 overflow-auto pl-5 text-sm">
              {noteLines(update.latest.notes).map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {running > 0 ? (
          <p className="m-0 text-sm">
            {running === 1 ? "1 session is" : `${running} sessions are`} open. They come back by
            themselves when Codehouse opens again, with what was said in them. A turn that is
            running stops, so update when Claude is not in the middle of something.
          </p>
        ) : null}
        {update.phase === "preparing" && p ? (
          <div className="grid gap-1" aria-live="polite">
            <span className="text-sm">
              {p.label}
              {pct !== undefined ? `, ${pct}%` : ""}
            </span>
            <progress className="w-full" max={p.total || 1} value={p.done} aria-label={p.label} />
          </div>
        ) : null}
        {wanted && update.phase !== "applying" ? (
          <p className="m-0 text-sm" aria-live="polite">
            Codehouse switches to {target} as soon as it is ready. You can close this and keep
            working.
          </p>
        ) : null}
        {update.phase === "applying" ? (
          <p className="m-0 text-sm" aria-live="polite">
            Codehouse is closing to switch to {target}. It opens again by itself in a moment.
          </p>
        ) : null}
        {update.phase === "failed" && update.error ? (
          <p className="m-0 text-sm font-semibold" role="alert">
            {update.error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={go} disabled={busy}>
            {update.phase === "failed" ? "Try again" : wanted ? "Updating" : "Update now"}
          </button>
          <button
            className="btn"
            disabled={busy}
            onClick={() => {
              void updateCall("POST", "/api/update/skip", { version: target })
              onClose()
            }}
          >
            Skip this version
          </button>
          <button className="btn" onClick={onClose} disabled={update.phase === "applying"}>
            Later
          </button>
        </div>
      </div>
    </div>
  )
}
