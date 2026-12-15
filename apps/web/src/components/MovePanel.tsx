import { useEffect, useState } from "react"
import { api } from "../lib/api"

/**
 * ADR 0089 (owner, 15 Dec): moving Codehouse to another computer through Neighbourhood Watch. On the old computer, Send
 * shows a one-time code (once); on the new one, Receive takes it and shows everything the move holds, each session with
 * its brief and each secret by name, before Apply. Secrets go only when ticked on both computers. Never the Claude
 * sign-in. Both computers must be paired with the same Neighbourhood Watch. At the computer only.
 */
type Summary = {
  from: string
  at: string
  settings: string[]
  mcpServers: string[]
  sessions: Array<{ id: string; title: string; cwd: string; state: string; brief: string; folderHere: boolean }>
  secrets: Array<{ name: string; kind: string }>
  skipped: string[]
  bytes: number
}
type Sent = { code: string; parts: number; files: number; sessions: number; secrets: string[]; skipped: string[] }
type Applied = { files: number; secrets: string[]; failed: string[]; sessionsWithoutFolder: string[] }

export function MovePanel() {
  const [withSecrets, setWithSecrets] = useState(false)
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const [sent, setSent] = useState<Sent>()
  const [code, setCode] = useState("")
  const [summary, setSummary] = useState<Summary>()
  const [ticked, setTicked] = useState<string[]>([])
  const [applied, setApplied] = useState<Applied>()
  const [canRestart, setCanRestart] = useState(false)

  useEffect(() => {
    void api<{ pending: Summary | null; canRestart: boolean }>("GET", "/api/move").then((r) => {
      if (r.ok && r.data) {
        if (r.data.pending) setSummary(r.data.pending)
        setCanRestart(r.data.canRestart)
      }
    })
  }, [])

  async function run<T>(what: string, call: () => Promise<{ ok: boolean; data?: T; error?: string }>, done: (d: T) => void) {
    setBusy(what)
    setError(undefined)
    const r = await call()
    setBusy(undefined)
    if (!r.ok || !r.data) return setError(r.error ?? "That did not work.")
    done(r.data)
  }

  return (
    <div className="grid gap-4">
      <p className="m-0 text-[13px] text-mut">
        Move this Codehouse to another computer, or take one in: your settings, rules, MCP servers, open sessions with
        their conversations and a brief of each, so the other computer carries on where this one left off. It travels
        through Neighbourhood Watch sealed end to end; both computers must be paired with it. Your Claude sign-in never
        moves: sign in on the other computer yourself.
      </p>

      <section aria-label="Send this Codehouse" className="grid gap-2">
        <h3 className="m-0 text-[14px]">Send this Codehouse to another computer</h3>
        <label className="flex items-start gap-2 text-[13px]">
          <input type="checkbox" checked={withSecrets} onChange={(e) => setWithSecrets(e.target.checked)} />
          <span>
            Include secrets: Slack, ntfy, the update and command line tokens, your GitHub command line sign-in, and the SSH
            keys your built MCP servers use. Sealed end to end; the other computer asks again before it takes them.
          </span>
        </label>
        <button
          type="button"
          className="btn btn-primary justify-self-start"
          disabled={busy !== undefined}
          onClick={() => void run<Sent>("send", () => api("POST", "/api/move/send", { secrets: withSecrets }), setSent)}
        >
          {busy === "send" ? "Sealing and sending..." : "Send"}
        </button>
        {sent ? (
          <div className="panel grid gap-1 p-3" role="status">
            <span className="text-[13px]">On the other computer, in Settings, System, Move to another computer, type this code. It is shown only now, and works for a day:</span>
            <strong className="mono text-[22px] tracking-wider" aria-label="The move code">
              {sent.code}
            </strong>
            <span className="text-[12.5px] text-mut">
              {sent.files} files, {sent.sessions} sessions{sent.secrets.length ? `, ${sent.secrets.length} secrets (${sent.secrets.join(", ")})` : ", no secrets"}.
              {sent.skipped.length ? ` Left out: ${sent.skipped.join("; ")}.` : ""}
            </span>
          </div>
        ) : null}
      </section>

      <section aria-label="Receive a Codehouse" className="grid gap-2">
        <h3 className="m-0 text-[14px]">Take in a Codehouse from another computer</h3>
        {!summary && !applied ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void run<Summary>("receive", () => api("POST", "/api/move/receive", { code }), (s) => {
                setSummary(s)
                setTicked([])
              })
            }}
          >
            <label className="grid gap-1 text-[13px]">
              The code the other computer shows
              <input className="field mono w-72" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-EFGH-JKLM-NPQR-STUV" autoComplete="off" spellCheck={false} />
            </label>
            <button type="submit" className="btn" disabled={busy !== undefined || !code.trim()}>
              {busy === "receive" ? "Collecting..." : "Collect"}
            </button>
          </form>
        ) : null}

        {summary && !applied ? (
          <div className="panel grid gap-3 p-3">
            <strong className="text-[13.5px]">
              From {summary.from}, {new Date(summary.at).toLocaleString()} ({Math.round(summary.bytes / 1048576)} MB)
            </strong>
            <span className="text-[13px]">{summary.settings.length} settings and rules files{summary.mcpServers.length ? `; MCP servers: ${summary.mcpServers.join(", ")}` : ""}</span>
            <div className="grid gap-1">
              <span className="text-[13px] font-semibold">Sessions ({summary.sessions.length})</span>
              <ul className="m-0 grid list-none gap-2 p-0">
                {summary.sessions.map((s) => (
                  <li key={s.id} className="grid gap-0.5 text-[12.5px]">
                    <span>
                      <strong>{s.title}</strong> <span className="mono text-mut">{s.cwd}</span>
                      {s.folderHere ? null : <span className="text-warn"> (that folder is not on this computer: clone the project there, then Resume)</span>}
                    </span>
                    {s.brief ? <span className="whitespace-pre-wrap text-mut">{s.brief.slice(0, 400)}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
            {summary.secrets.length ? (
              <fieldset className="grid gap-1 border-0 p-0">
                <legend className="text-[13px] font-semibold">Secrets: tick the ones to put on this computer</legend>
                {summary.secrets.map((s) => (
                  <label key={s.name} className="flex items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      checked={ticked.includes(s.name)}
                      onChange={(e) => setTicked((t) => (e.target.checked ? [...t, s.name] : t.filter((x) => x !== s.name)))}
                    />
                    {s.name}
                  </label>
                ))}
              </fieldset>
            ) : (
              <span className="text-[12.5px] text-mut">No secrets in this move.</span>
            )}
            {summary.skipped.length ? <span className="text-[12.5px] text-mut">Left out on the other computer: {summary.skipped.join("; ")}</span> : null}
            <span className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy !== undefined}
                onClick={() => void run<Applied>("apply", () => api("POST", "/api/move/apply", { secrets: ticked }), setApplied)}
              >
                {busy === "apply" ? "Applying..." : "Apply"}
              </button>
              <button type="button" className="btn" disabled={busy !== undefined} onClick={() => void api("POST", "/api/move/discard").then(() => setSummary(undefined))}>
                Don't apply
              </button>
            </span>
          </div>
        ) : null}

        {applied ? (
          <div className="panel grid gap-2 p-3" role="status">
            <span className="text-[13px]">
              {applied.files} files staged{applied.secrets.length ? `, and ${applied.secrets.join(", ")} sealed for this computer` : ""}. Codehouse puts them in place when it starts again.
            </span>
            {applied.failed.length ? <span className="text-[12.5px] text-sev">Not applied: {applied.failed.join("; ")}</span> : null}
            {applied.sessionsWithoutFolder.length ? (
              <span className="text-[12.5px] text-warn">Clone these projects to the same folders, then Resume them: {applied.sessionsWithoutFolder.join("; ")}</span>
            ) : null}
            {canRestart ? (
              <button type="button" className="btn btn-primary justify-self-start" onClick={() => void api("POST", "/api/move/restart")}>
                Restart Codehouse now
              </button>
            ) : (
              <span className="text-[13px]">Close Codehouse and open it again to take the move in.</span>
            )}
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="m-0 text-[13px] text-sev">
            {error}
          </p>
        ) : null}
      </section>
    </div>
  )
}
