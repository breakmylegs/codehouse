import { useId, useState } from "react"
import { toast } from "sonner"
import { useStore } from "../store"
import { isMac, onMac } from "../lib/platform-mac" // Mac fork
import { INTERVALS, moveOverLine, noteLines, updateCall, when, type UpdateStatus } from "../lib/update"

/** Settings, Updates: the version you have, how often Codehouse looks for a newer one, skipped versions and going back. */
export function UpdatesPanel() {
  const u = useStore((s) => s.update)
  const intervalId = useId()
  const tokenId = useId()
  const [confirmBack, setConfirmBack] = useState(false)
  const [token, setToken] = useState("")

  if (!u) return <p className="m-0 text-sm text-mut">Reading the update settings.</p>
  const target = u.latest?.version
  const status = u.checking
    ? "Looking for a new version."
    : u.checkError
      ? `The last check did not work: ${u.checkError}`
      : u.available && target
        ? `Version ${target} is available.`
        : u.lastCheck
          ? `You have the newest version. Checked at ${when(u.lastCheck)}.`
          : "Not checked yet."

  return (
    <div className="grid gap-3">
      <p className="m-0 text-sm">
        This is version <strong className="mono">{u.current}</strong>.{" "}
        {u.kind === "source" ? "It runs from the source folder." : null}
      </p>
      <p className="m-0 text-sm" aria-live="polite">
        {status}
      </p>
      {!u.canInstall && u.why ? <p className="m-0 text-xs text-mut">{u.why}</p> : null}
      {u.moveOver ? (
        <div className="grid gap-2" role={u.moveOver.phase === "failed" ? "alert" : "status"}>
          <p className="m-0 text-sm font-semibold">{moveOverLine(u.moveOver)}</p>
          {u.moveOver.phase === "failed" ? (
            <div>
              <button
                className="btn btn-primary"
                onClick={() => void updateCall("POST", "/api/update/move-over")}
              >
                Finish the move
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {u.available && target && u.latest?.notes ? (
        <ul className="m-0 max-h-32 overflow-auto pl-5 text-xs">
          {noteLines(u.latest.notes).map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          className="btn"
          disabled={u.checking}
          onClick={() => void updateCall("POST", "/api/update/check")}
        >
          Check now
        </button>
        {u.available && u.canInstall && target ? (
          <button
            className="btn btn-primary"
            disabled={u.phase === "applying" || u.applyWhenReady === target}
            onClick={() => void updateCall("POST", "/api/update/install", { version: target })}
          >
            {u.applyWhenReady === target
              ? `Updating to ${target} when it is ready`
              : u.phase === "ready" && u.ready === target
                ? `Restart into ${target}`
                : `Update to ${target}`}
          </button>
        ) : null}
      </div>
      {u.phase === "failed" && u.error ? (
        <p className="m-0 text-sm font-semibold" role="alert">
          {u.error}
        </p>
      ) : null}
      {u.rehearsal?.state === "failed" && u.phase === "ready" && u.ready === u.rehearsal.version ? (
        <div className="grid gap-2" role="alert">
          <p className="m-0 text-sm font-semibold">
            Codehouse stays on {u.current}: version {u.rehearsal.version} was tried against a copy of your settings and policy first, and {u.rehearsal.why}.
          </p>
          <div>
            <button className="btn" onClick={() => void updateCall("POST", "/api/update/apply-anyway", { version: u.rehearsal!.version })}>
              Switch to {u.rehearsal.version} anyway
            </button>
          </div>
        </div>
      ) : null}

      <label htmlFor={intervalId} className="grid gap-1 text-sm">
        Look for a new version
        <select
          id={intervalId}
          className="field"
          value={u.settings.checkEveryMinutes}
          onChange={async (e) => {
            const minutes = Number(e.target.value)
            if (await updateCall("PUT", "/api/update/settings", { checkEveryMinutes: minutes }))
              toast(
                `Saved: look for updates ${INTERVALS.find((i) => i.value === minutes)?.label.toLowerCase() ?? "as chosen"}`,
                {
                  id: "settings",
                },
              )
          }}
        >
          {INTERVALS.map((i) => (
            <option key={i.value} value={i.value}>
              {i.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={u.settings.downloadInBackground}
          onChange={async (e) => {
            const on = e.target.checked
            if (await updateCall("PUT", "/api/update/settings", { downloadInBackground: on }))
              toast(
                on
                  ? "Saved: new versions download in the background"
                  : "Saved: new versions download when you choose Update",
                {
                  id: "settings",
                },
              )
          }}
        />
        Download a new version as soon as it is found, so Update is quick. Nothing changes until you
        choose Update.
      </label>
      {u.kind === "release" && u.settings.autoInstall !== undefined && !isMac() ? <AutoInstall u={u} /> : null}

      {u.settings.skipped.length ? (
        <div className="grid gap-1">
          <span className="text-sm">Skipped versions</span>
          <ul className="m-0 grid list-none gap-1 p-0">
            {u.settings.skipped.map((v) => (
              <li key={v} className="flex items-center gap-2 text-sm">
                <span className="mono">{v}</span>
                <button
                  className="btn"
                  onClick={() => void updateCall("POST", "/api/update/unskip", { version: v })}
                >
                  Offer {v} again
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {u.previous && u.canInstall ? (
        <div className="grid gap-1">
          <span className="text-sm">
            Version <span className="mono">{u.previous}</span> is kept beside this one, so you can
            go back to it.
          </span>
          {confirmBack ? (
            <span
              role="group"
              aria-label="Confirm going back"
              className="flex flex-wrap items-center gap-2 text-sm"
            >
              Codehouse closes, switches to {u.previous} and opens again. {u.current} is then
              skipped.
              <button
                className="btn btn-primary"
                onClick={() => void updateCall("POST", "/api/update/rollback")}
              >
                Go back to {u.previous}
              </button>
              <button className="btn" onClick={() => setConfirmBack(false)} autoFocus>
                Cancel
              </button>
            </span>
          ) : (
            <div>
              <button className="btn" onClick={() => setConfirmBack(true)}>
                Go back to {u.previous}
              </button>
            </div>
          )}
        </div>
      ) : null}

      <div className="grid gap-1">
        <label htmlFor={tokenId} className="text-sm">
          GitHub token, only while the Codehouse repository is private
        </label>
        <p className="m-0 text-xs text-mut">
          A fine-grained token with read access to the repository's contents. It is kept encrypted{" "}
          {onMac("for your Windows account", "with a key in your login Keychain")} and only sent to GitHub's API.{" "}
          {u.tokenSet ? "A token is saved." : "No token is saved."}
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            id={tokenId}
            className="field min-w-0 flex-1"
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="github_pat_..."
          />
          <button
            className="btn"
            disabled={!token.trim()}
            onClick={async () => {
              if (await updateCall("PUT", "/api/update/token", { token: token.trim() }))
                setToken("")
            }}
          >
            Save token
          </button>
          {u.tokenSet ? (
            <button className="btn" onClick={() => void updateCall("DELETE", "/api/update/token")}>
              Remove token
            </button>
          ) : null}
        </div>
      </div>
      <p className="m-0 text-xs text-mut">
        Updates come from <span className="mono">{u.where.replace(/^https:\/\//, "")}</span>. Each
        one is checked against Codehouse's release signature before anything is used.
      </p>
    </div>
  )
}

/**
 * FI-015 (owner, 28 Dec): install new versions by itself at a quiet moment, inside a window if one is set. Windows only:
 * the Mac app is updated by hand.
 */
function AutoInstall({ u }: { u: UpdateStatus }) {
  const on = u.settings.autoInstall === true
  const w = u.settings.autoWindow
  const startId = useId()
  const endId = useId()
  const [start, setStart] = useState(w?.start ?? "02:00")
  const [end, setEnd] = useState(w?.end ?? "06:00")
  const save = async (body: Record<string, unknown>, said: string) => {
    if (await updateCall("PUT", "/api/update/settings", body)) toast(said, { id: "settings" })
  }
  return (
    <div className="grid gap-2">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) =>
            void save(
              { autoInstall: e.target.checked },
              e.target.checked ? "Saved: new versions install by themselves at a quiet moment" : "Saved: new versions wait for you to choose Update",
            )
          }
        />
        Install new versions by themselves. Codehouse says so 5 minutes before, with Later and Cancel, then restarts at the
        first moment no session is working or waiting on you, and goes back to this version by itself if the new one does
        not start. Every notice and install is recorded.
      </label>
      {on ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={Boolean(w)}
              onChange={(e) =>
                void save(
                  { autoWindow: e.target.checked ? { start, end } : null },
                  e.target.checked ? `Saved: updates install only between ${start} and ${end}` : "Saved: updates install at any quiet moment",
                )
              }
            />
            Only between
          </label>
          <input id={startId} aria-label="From" className="field mono w-20" value={start} onChange={(e) => setStart(e.target.value)} />
          <span>and</span>
          <input id={endId} aria-label="Until" className="field mono w-20" value={end} onChange={(e) => setEnd(e.target.value)} />
          {w && (w.start !== start || w.end !== end) ? (
            <button type="button" className="btn" onClick={() => void save({ autoWindow: { start, end } }, `Saved: updates install only between ${start} and ${end}`)}>
              Save times
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
