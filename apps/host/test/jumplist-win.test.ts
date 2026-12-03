// E-041: the taskbar button's jump list. packaging/JumpList.cs is built with the compiler that ships with Windows: once
// as it goes into Codehouse.exe (with the shell's COM interfaces), and once as a small command line, run for real, that
// reads the page's "jumplist:" message and the "--menu" actions. The Mac's Dock menu reads the same message
// (dock-menu-mac.test.ts).
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const REPO = path.resolve(import.meta.dirname, "../../..")
const csc = [
  `${process.env.windir}\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe`,
  `${process.env.windir}\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe`,
].find((p) => process.platform === "win32" && fs.existsSync(p))
let dir: string
let exe: string
let folder: string
const run = (...args: string[]) => execFileSync(exe, args, { windowsHide: true }).toString().trim().split(/\r?\n/)

beforeAll(() => {
  if (!csc) return
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-jumplist-"))
  folder = path.join(dir, "shop")
  fs.mkdirSync(folder)
  exe = path.join(dir, "JumpList.exe")
  const src = path.join(REPO, "packaging", "JumpList.cs")
  execFileSync(csc, ["/nologo", "/target:library", `/out:${path.join(dir, "JumpList.dll")}`, src])
  execFileSync(csc, ["/nologo", "/target:exe", "/define:JUMPLIST_CLI", `/out:${exe}`, src])
}, 120_000)
afterAll(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
})

describe.skipIf(!csc)("the jump list (Windows only: the Mac has its Dock menu)", () => {
  it("lists the folders that are there and the profiles, each starting Codehouse.exe with what it needs", () => {
    const m = `jumplist:folder\\t${folder}\\tshop\\nfolder\\t${path.join(dir, "gone")}\\tgone\\nprofile\\tnightly-1\\tNightly checks`
    expect(run(m)).toEqual([`folder|shop|"${folder}"`, "profile|Nightly checks|--menu profile:nightly-1"])
  })

  it("leaves out what could become another argument, a share or a control character, and keeps eight of each", () => {
    const bad = [
      `folder\\t${folder}" --check\\tx`,
      "folder\\t\\\\\\\\server\\\\share\\tshare",
      "folder\\trelative\\\\path\\trel",
      "profile\\tnightly --check\\tx",
      "profile\\tp1\\t",
      `profile\\tp2\\t${"n".repeat(81)}`,
    ]
    expect(run(`jumplist:${bad.join("\\n")}`)).toEqual([""])
    const many = Array.from({ length: 10 }, (_, i) => `profile\\tp${i}\\tP${i}`).join("\\n")
    expect(run(`jumplist:${many}`)).toHaveLength(8)
    expect(run("badge:3")).toEqual(["none"])
  })

  it("takes only the actions it knows from --menu", () => {
    for (const a of ["new", "next", "pause", "profile:nightly-1"]) expect(run("--action", a)).toEqual(["valid"])
    for (const a of ["allow", "profile:", "profile:a b", "new ", "pause;allow"]) expect(run("--action", a)).toEqual(["invalid"])
  })

  it("is built into Codehouse.exe, and the window hands the page its actions", () => {
    expect(fs.readFileSync(path.join(REPO, "scripts", "package.mjs"), "utf8")).toContain('pk("JumpList.cs")')
    const app = fs.readFileSync(path.join(REPO, "packaging", "CodehouseApp.cs"), "utf8")
    expect(app).toContain('m.StartsWith("jumplist:", StringComparison.Ordinal)) SetJumpList(m)')
    expect(app).toContain("if (!JumpMenu.ValidAction(action)) return;")
    expect(app).toContain('if (!JumpMenu.ValidAction(menuAction)) { Console.WriteLine("[gatehouse] That is not a menu action."); return 2; }')
  })
})
