// Keep the computer awake while a session works (owner, 4 Nov).
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { AwakeWatch } from "../src/awake.js"

it("prints the line the window app reads, so the two cannot drift apart", () => {
  const cs = fs.readFileSync(
    path.resolve(import.meta.dirname, "../../../packaging/Common.cs"),
    "utf8",
  )
  const verbatim = /AwakeLine = new Regex\(@"((?:[^"]|"")*)"\)/.exec(cs)?.[1]
  expect(verbatim).toBeTruthy()
  const re = new RegExp(verbatim!.replace(/""/g, '"'))
  const on = re.exec(JSON.stringify({ event: "awake", on: true, screen: true }))
  const off = re.exec(JSON.stringify({ event: "awake", on: false, screen: false }))
  expect(on?.[1]).toBe("true")
  expect(off?.[1]).toBe("false")
  expect(re.test(JSON.stringify({ event: "attention" }))).toBe(false)
  // Owner, 25 Dec: the screen field, which a window app from before passes over.
  const screen = /AwakeScreen = new Regex\(@"((?:[^"]|"")*)"\)/.exec(cs)?.[1]
  const sr = new RegExp(screen!.replace(/""/g, '"'))
  expect(sr.test(JSON.stringify({ event: "awake", on: true, screen: true }))).toBe(true)
  expect(sr.test(JSON.stringify({ event: "awake", on: true, screen: false }))).toBe(false)
})

describe("keeping the computer awake", () => {
  it("asks while any session works or waits on you, and lets go when none does", () => {
    const told: boolean[] = []
    const w = new AwakeWatch(
      () => true,
      (on) => told.push(on),
    )
    w.note({ id: "a", state: "running" })
    w.note({ id: "b", state: "waiting" })
    w.note({ id: "a", state: "idle" })
    expect(w.on).toBe(true)
    w.note({ id: "b", state: "ended" })
    expect(told).toEqual([true, false])
  })

  it("never asks while the setting is off, and lets go as soon as it is turned off", () => {
    let enabled = false
    const told: boolean[] = []
    const w = new AwakeWatch(
      () => enabled,
      (on) => told.push(on),
    )
    w.note({ id: "a", state: "running" })
    expect(told).toEqual([])
    enabled = true
    w.check()
    expect(told).toEqual([true])
    enabled = false
    w.check()
    expect(told).toEqual([true, false])
  })

  // Owner, 25 Dec: "When a codehouse session is running keep the device codehouse is running on from locking the screen."
  it("keeps the screen on while a session works unless that is switched off, and says so when it changes", () => {
    let screen = true
    const told: Array<[boolean, boolean]> = []
    const w = new AwakeWatch(
      () => true,
      (on, s) => told.push([on, s]),
      () => screen,
    )
    w.note({ id: "a", state: "running" })
    expect([w.on, w.screen]).toEqual([true, true])
    screen = false
    w.check()
    screen = true
    w.check()
    w.note({ id: "a", state: "idle" })
    expect(told).toEqual([
      [true, true],
      [true, false],
      [true, true],
      [false, false],
    ])
  })
})
