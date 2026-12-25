import { useEffect, useId, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useDialog } from "../lib/useDialog"
import { onReauth, reauthWithPasskey, reauthWithPassword, type ReauthAsk } from "../lib/reauth"

/**
 * Owner, 25 Dec: allowing a Severe request through Neighbourhood Watch needs a sign-in in the last five minutes. Asked
 * here, where the Allow is, rather than sending you back to sign in: your password (and a code, with a second factor)
 * or a passkey. The Allow is then sent again by itself (lib/decide.ts).
 */
export function ReauthDialog() {
  const [ask, setAsk] = useState<ReauthAsk>()
  useEffect(() => onReauth(setAsk), [])
  if (!ask) return null
  return (
    <ReauthBox
      ask={ask}
      done={(ok) => {
        ask.resolve(ok)
        setAsk(undefined)
      }}
    />
  )
}

function ReauthBox({ ask, done }: { ask: ReauthAsk; done: (ok: boolean) => void }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")
  const [why, setWhy] = useState<string>()
  const [busy, setBusy] = useState(false)
  const { onKeyDown } = useDialog(box, () => done(false))
  const attempt = async (how: () => Promise<string | undefined>) => {
    setBusy(true)
    const failed = await how()
    setBusy(false)
    if (failed) setWhy(failed)
    else done(true)
  }
  return createPortal(
    <div className="picture-viewer !cursor-default" onClick={() => done(false)}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-h`}
        aria-describedby={`${id}-d`}
        className="panel grid w-[min(440px,92vw)] gap-3 p-4"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <h2 id={`${id}-h`} className="m-0 text-[17px]">
          Confirm it is you
        </h2>
        <p id={`${id}-d`} className="m-0 text-[13.5px] text-mut">
          This request is Severe. Through Neighbourhood Watch, allowing one needs you to have signed in within the last
          five minutes, so someone at an unlocked phone or computer cannot. Once you confirm, it is allowed.
        </p>
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void attempt(() => reauthWithPassword(password, ask.totp ? code.trim() : undefined))
          }}
        >
          <label className="grid gap-1">
            <span>Your Neighbourhood Watch password</span>
            <input
              data-autofocus
              className="field"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {ask.totp ? (
            <label className="grid gap-1">
              <span>A code from your authenticator app</span>
              <input
                className="field"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          ) : null}
          {why ? (
            <p role="alert" className="m-0 text-[13px] text-sev">
              {why}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy || !password}>
              Confirm and allow
            </button>
            {ask.passkey ? (
              <button type="button" className="btn" disabled={busy} onClick={() => void attempt(reauthWithPasskey)}>
                Use a passkey
              </button>
            ) : null}
            <button type="button" className="btn" onClick={() => done(false)}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
