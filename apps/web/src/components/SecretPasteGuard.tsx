import { kindsText, type SecretHold } from "../lib/promptSecrets"

/**
 * E-009 (ADR 0043): above the prompt box when what you were sending holds a secret. Nothing was sent. Take them out
 * puts the redacted text back in the box for you to read and send; Send as it is sends it unchanged, once.
 */
export function SecretPasteGuard({ hold, onClean, onSendAnyway, onEdit }: { hold: SecretHold; onClean: () => void; onSendAnyway: () => void; onEdit: () => void }) {
  return (
    <div role="alert" className="panel grid gap-2 p-3" aria-label="A secret in what you were sending">
      <p className="m-0">
        <strong>This looks like it holds {kindsText(hold.kinds)}.</strong> Nothing was sent. What you send goes to Claude
        and into the conversation, so a key pasted here is as good as shared.
      </p>
      {!hold.canClean ? <p className="m-0 text-[13px] text-mut">Codehouse could not take it all out by itself: edit it out, or send it as it is.</p> : null}
      <div className="flex flex-wrap gap-2">
        {hold.canClean ? (
          <button type="button" className="btn btn-primary" onClick={onClean}>
            Take them out
          </button>
        ) : null}
        <button type="button" className="btn" onClick={onSendAnyway}>
          Send as it is
        </button>
        <button type="button" className="btn" onClick={onEdit}>
          Keep editing
        </button>
      </div>
    </div>
  )
}
