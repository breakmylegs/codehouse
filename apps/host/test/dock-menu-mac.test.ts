// Mac fork. E-041 on a Mac: the Dock icon's menu reads the page's "jumplist:" message as Windows' jump list does
// (jumplist-win.test.ts). MacEvents.swift is built with swiftc and run for real through packaging/mac/test/main.swift.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const REPO = path.resolve(import.meta.dirname, "../../..")
const swiftc = process.platform === "darwin" ? "/usr/bin/swiftc" : undefined
const can = swiftc !== undefined && fs.existsSync(swiftc)
let dir: string
let exe: string
let folder: string
const run = (...args: string[]) => execFileSync(exe, args).toString().trim().split(/\r?\n/)

beforeAll(() => {
  if (!can) return
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "gh-dock-mac-")))
  folder = path.join(dir, "shop")
  fs.mkdirSync(folder)
  exe = path.join(dir, "dock")
  const mac = path.join(REPO, "packaging", "mac")
  execFileSync(swiftc!, ["-O", "-o", exe, ...["NavGuard.swift", "Shortcut.swift", "Host.swift", "MacEvents.swift", path.join("test", "main.swift")].map((f) => path.join(mac, f))])
}, 180_000)
afterAll(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
})

describe.skipIf(!can)("the Dock icon's menu (Mac only: Windows has its jump list)", () => {
  it("lists the folders that are there and the profiles", () => {
    const m = `jumplist:folder\\t${folder}\\tshop\\nfolder\\t${path.join(dir, "gone")}\\tgone\\nprofile\\tnightly-1\\tNightly checks`
    expect(run("--jumplist", m)).toEqual([`folder|shop|${folder}`, "profile|Nightly checks|nightly-1"])
  })

  it("leaves out relative folders, bad ids and names, and keeps eight of each", () => {
    expect(run("--jumplist", "jumplist:folder\\trelative/path\\trel\\nprofile\\tnightly --check\\tx\\nprofile\\tp1\\t")).toEqual([""])
    const many = Array.from({ length: 10 }, (_, i) => `profile\\tp${i}\\tP${i}`).join("\\n")
    expect(run("--jumplist", `jumplist:${many}`)).toHaveLength(8)
    expect(run("--jumplist", "badge:3")).toEqual(["none"])
  })

  it("takes only the actions it knows", () => {
    for (const a of ["new", "next", "pause", "profile:nightly-1"]) expect(run("--menu-action", a)).toEqual(["valid"])
    for (const a of ["allow", "profile:", "profile:a b", "new "]) expect(run("--menu-action", a)).toEqual(["invalid"])
  })
})
