/**
 * O64 (owner, 30 Nov; ADR 0046): telling pairings apart, and the stale ones. A computer paired again leaves its old
 * pairing behind, with the same name. Each pairing keeps when it was paired, when it first and last connected, and, from
 * a Codehouse that sends one, its machine's identity (a random id it keeps in its data folder, so it survives a new
 * pairing). Two pairings are of the same computer when both carry that identity and it matches, or, without it, when
 * they have the same name.
 */
import type { Computer } from "./pairing.js"

const DAY_MS = 24 * 60 * 60_000

export interface StaleSetting {
  /** On unless switched off. */
  on: boolean
  days: number
}
export const STALE_DEFAULT: StaleSetting = { on: true, days: 7 }

/** Whether two pairings are of the same computer: by machine identity when both have one, else by name. */
export function sameComputer(a: Computer, b: Computer): boolean {
  return a.machine && b.machine ? a.machine === b.machine : a.label.trim().toLowerCase() === b.label.trim().toLowerCase()
}

/** Another pairing of the same computer made after this one, if any. */
export function newerOf(c: Computer, all: Computer[]): Computer | undefined {
  return all.filter((p) => p.id !== c.id && sameComputer(p, c) && p.pairedAt > c.pairedAt).sort((a, b) => b.pairedAt.localeCompare(a.pairedAt))[0]
}

/**
 * A pairing that has never connected while a newer pairing of the same computer has: since when (the newer one's first
 * connection), and whether the setting's days have passed. Undefined when it is not stale.
 */
export function staleSince(c: Computer, all: Computer[], now: number, days: number): { since: number; due: boolean } | undefined {
  if (c.firstSeenAt || c.lastSeenAt) return undefined
  const connected = all.filter((p) => p.id !== c.id && sameComputer(p, c) && p.pairedAt > c.pairedAt && p.firstSeenAt)
  if (!connected.length) return undefined
  const since = Math.min(...connected.map((p) => Date.parse(p.firstSeenAt!)))
  return { since, due: now - since >= days * DAY_MS }
}

/** The pairings to remove by themselves now, under the setting. */
export function duePairings(all: Computer[], now: number, s: StaleSetting): Computer[] {
  if (!s.on) return []
  return all.filter((c) => staleSince(c, all, now, s.days)?.due)
}

/** A stored setting, checked; the default for anything else. */
export function readStale(v: unknown): StaleSetting {
  const o = v as Partial<StaleSetting> | undefined
  return {
    on: o?.on !== false,
    days: typeof o?.days === "number" && Number.isInteger(o.days) && o.days >= 1 && o.days <= 365 ? o.days : STALE_DEFAULT.days,
  }
}
