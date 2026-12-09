import clsx from "clsx"
import { useState } from "react"
import { isMac } from "../lib/platform-mac"
import { searchPrompts } from "../lib/promptRecall"
import { usePhone } from "../lib/phone"
import { PhoneSheet } from "./PhoneSheet"

/**
 * Ctrl+R in the prompt box: search the prompts you sent and said, newest first. Enter puts the one chosen in the box
 * for you to send or change; Ctrl+R again or Up and Down move through the matches; Esc leaves the box as it was.
 */
export function HistorySearch({
  older,
  onPick,
  onClose,
}: {
  /** What you said in the conversations open now, oldest first. */
  older: readonly string[]
  onPick: (text: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState("")
  const [at, setAt] = useState(0)
  const found = searchPrompts(query, older)
  const move = (by: number) => found.length && setAt((a) => (a + by + found.length) % found.length)
  // Owner, 9 Dec (ADR 0087): on a phone a sheet on top of the page, which putting the keyboard away does not close.
  const phone = usePhone()
  const body = (
    <>
      <label className="flex items-center gap-2 px-2 py-1 text-[13px]">
        <span className="text-mut">Search your prompts</span>
        <input
          autoFocus
          className="min-w-0 flex-1 border-0 bg-transparent text-tx outline-none"
          value={query}
          role="combobox"
          aria-expanded={found.length > 0}
          aria-controls="history-search-list"
          aria-activedescendant={found.length ? `history-search-${at}` : undefined}
          onChange={(e) => {
            setQuery(e.target.value)
            setAt(0)
          }}
          onBlur={phone ? undefined : onClose}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault()
              onClose()
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault()
              const pick = found[at]
              if (pick !== undefined) onPick(pick)
              else onClose()
            } else if (e.key === "ArrowUp" || (e.key === "r" && (e.ctrlKey || (isMac() && e.metaKey)))) {
              e.preventDefault()
              move(1)
            } else if (e.key === "ArrowDown") {
              e.preventDefault()
              move(-1)
            }
          }}
        />
      </label>
      {found.length ? (
        <ul id="history-search-list" role="listbox" aria-label="Your prompts" className="m-0 list-none p-0">
          {found.map((p, i) => (
            <li key={p} id={`history-search-${i}`} role="option" aria-selected={i === at}>
              <button
                type="button"
                tabIndex={-1}
                className={clsx(
                  "w-full truncate rounded border-0 bg-transparent px-2 py-1 text-left text-[13px]",
                  i === at && "bg-s2",
                )}
                onMouseDown={(e) => {
                  e.preventDefault()
                  onPick(p)
                }}
              >
                {p.replace(/\s+/g, " ")}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 px-2 py-1 text-[13px] text-mut">{query ? "No prompt of yours has those words." : "Nothing sent yet."}</p>
      )}
    </>
  )
  return phone ? (
    <PhoneSheet label="Search your prompts" title="Search your prompts" onClose={onClose}>
      {body}
    </PhoneSheet>
  ) : (
    <div className="panel absolute bottom-full left-0 z-10 mb-1 w-[520px] max-w-full p-1">{body}</div>
  )
}
