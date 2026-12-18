import { useEffect, useState } from "react"
import { api } from "../lib/api"

interface Outbound {
  id: string
  name: string
  on: boolean
  sends: string
  to: string
  change: string
}

/**
 * UX audit, 18 Dec (personas 18, 3): what leaves this computer, where to, and whether it is on, worked out by the Host
 * from the settings as they are. Read only: each line says where it is changed.
 */
export function WhatLeaves() {
  const [items, setItems] = useState<Outbound[]>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    let gone = false
    void api<{ items: Outbound[] }>("GET", "/api/what-leaves").then((r) => {
      if (gone) return
      if (r.ok && Array.isArray(r.data?.items)) setItems(r.data.items)
      // An older Host has no such page: nothing is shown rather than a guess.
      else setError(r.status === 404 ? undefined : (r.error ?? "It could not be read."))
    })
    return () => {
      gone = true
    }
  }, [])
  if (error) return <p className="m-0 text-[13px] text-sev">{error}</p>
  if (!items) return null
  return (
    <ul aria-label="What leaves this computer" className="m-0 grid list-none gap-2 p-0">
      {items.map((i) => (
        <li key={i.id} className="grid gap-0.5 rounded border border-line p-2.5">
          <span className="flex flex-wrap items-center gap-2">
            <strong className="text-[13.5px]">{i.name}</strong>
            <span className={i.on ? "text-[12.5px] font-semibold text-warn" : "text-[12.5px] text-mut"}>{i.on ? "On" : "Off"}</span>
            <span className="text-[12.5px] text-mut">to {i.to}</span>
          </span>
          <span className="text-[13px]">{i.sends}</span>
          <span className="text-[12px] text-mut">{i.change}</span>
        </li>
      ))}
    </ul>
  )
}
