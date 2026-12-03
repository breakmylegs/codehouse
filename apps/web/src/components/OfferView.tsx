import { useState } from "react"
import { isRedacted, offerNames, type Offer } from "../lib/offer"
import { useStore } from "../store"
import { CopyButton } from "./CopyButton"

/** Longer than this many lines, the block starts at a fixed height (it scrolls) with Show all beside it. */
const TALL_LINES = 18

/**
 * O34: the offer on the approval card, in full: which chat offers it to which code session, why, and the whole prompt
 * in a block that scrolls. Nothing is cut: a long prompt is all there, and Show all opens the block to its full height.
 * Where redaction took something out, it says so.
 */
export function OfferView({ offer, chatId }: { offer: Offer; chatId: string }) {
  const sessions = useStore((s) => s.sessions)
  const [all, setAll] = useState(false)
  const names = offerNames(chatId, sessions)
  const lines = offer.prompt.split(/\r?\n/).length
  const tall = lines > TALL_LINES || offer.prompt.length > 2000
  return (
    <div className="pass-cmd grid gap-2">
      <h3 className="m-0 text-[16px]">
        {names.from.charAt(0).toUpperCase() + names.from.slice(1)} offers this prompt to {names.to}
      </h3>
      <p className="m-0 text-[14px]">
        <span className="font-semibold">Why: </span>
        {offer.why || <span className="text-mut">The chat gave no reason.</span>}
      </p>
      <div className="pass-cmd-head">
        <span>
          The prompt ({lines === 1 ? "1 line" : `${lines} lines`}, {offer.prompt.length.toLocaleString("en-GB")} characters)
        </span>
        <span className="flex items-center gap-2">
          <CopyButton text={offer.prompt} what="the offered prompt" />
          {tall ? (
            <button type="button" className="pane-tool" aria-expanded={all} onClick={() => setAll((a) => !a)}>
              {all ? "Show less" : "Show all"}
            </button>
          ) : null}
        </span>
      </div>
      <pre
        className="cmd m-0 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere]"
        style={tall && !all ? { maxHeight: "22em" } : undefined}
        tabIndex={0}
        aria-label="The prompt offered to the code session"
      >
        {offer.prompt}
      </pre>
      {isRedacted(offer.prompt) || isRedacted(offer.why) ? (
        <p role="note" className="m-0 text-[13px] font-semibold">
          Redacted: parts are marked [REDACTED] where something was taken out. The code session gets exactly the text
          shown here.
        </p>
      ) : null}
      <p className="m-0 text-[13px] text-mut">
        If you allow it, the code session gets it as your message. Only you, here on the desktop, can approve it.
      </p>
    </div>
  )
}
