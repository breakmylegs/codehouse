import { useState } from "react"
import { usePhone } from "../lib/phone"
import type { PrLink } from "../lib/prLinks"
import { PhoneSheet } from "./PhoneSheet"

/**
 * T-078: the pull requests a session opened, from its own gh pr create. Owner, 16 Nov ("These # numbers in the title are
 * annoying"): one small button beside the session's name that opens the list, newest first, not a link each under it.
 * Owner, 9 Dec (ADR 0087): on a phone the list is a sheet on top of the page, never a box under the button.
 */
export function PrLinksMenu({ prs }: { prs: readonly PrLink[] }) {
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  if (!prs.length) return null
  const label = prs.length === 1 ? "Pull request" : `Pull requests (${prs.length})`
  const links = [...prs].reverse().map((p) => (
    <a key={p.url} href={p.url} target="_blank" rel="noreferrer" title={p.url}>
      {p.repo.split("/")[1]} #{p.number}
    </a>
  ))
  if (phone)
    return (
      <>
        <button type="button" className="pr-links btn text-xs font-semibold" aria-expanded={open} onClick={() => setOpen(true)}>
          {label}
        </button>
        {open ? (
          <PhoneSheet label="Pull requests this session opened" title={label} onClose={() => setOpen(false)}>
            <div className="phone-actions grid gap-1">{links}</div>
          </PhoneSheet>
        ) : null}
      </>
    )
  return (
    <details className="pr-links relative text-xs">
      <summary className="cursor-pointer select-none font-semibold text-mut">{label}</summary>
      <span
        role="group"
        aria-label="Pull requests this session opened"
        className="absolute left-0 z-20 mt-1 grid max-h-64 min-w-48 gap-1 overflow-auto rounded border border-line bg-panel p-2 shadow"
      >
        {links}
      </span>
    </details>
  )
}
