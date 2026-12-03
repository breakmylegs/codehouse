// E-025: the taskbar button's count of waiting decisions. packaging/Taskbar.cs is built with the compiler that ships
// with Windows: once as it goes into Codehouse.exe (with the window's references), and once as a small command line,
// run for real, that reads the page's messages and says what the overlay would show.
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
const show = (m: string) => execFileSync(exe, [m], { windowsHide: true }).toString().trim()

beforeAll(() => {
  if (!csc) return
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-taskbar-"))
  exe = path.join(dir, "Taskbar.exe")
  const src = path.join(REPO, "packaging", "Taskbar.cs")
  execFileSync(csc, ["/nologo", "/target:library", "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll", `/out:${path.join(dir, "Taskbar.dll")}`, src])
  execFileSync(csc, ["/nologo", "/target:exe", "/define:TASKBAR_CLI", `/out:${exe}`, src])
}, 120_000)
afterAll(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
})

describe.skipIf(!csc)("the taskbar button (Windows only: the Mac's Dock has its own)", () => {
  it("shows the number waiting, up to 9 and then 9+, and clears at none", () => {
    expect(show("badge:3")).toBe("3")
    expect(show("badge:9")).toBe("9")
    expect(show("badge:12")).toBe("9+")
    expect(show("badge:0")).toBe("clear")
  })

  it("takes only a plain count: anything else is not a badge", () => {
    for (const m of ["badge:", "badge:-1", "badge:1e3", "badge:1000", "badge:3 ", "attention", "progress:on"]) expect(show(m)).toBe("none")
  })

  // O34: the tray's balloon for a chat's offer reads the redacted summary on the Host's attention line.
  it("reads a chat offer's summary from the Host's line for the tray balloon, on one line and short", () => {
    const sum = (o: Record<string, unknown>) => execFileSync(exe, ["--summary", JSON.stringify(o)], { windowsHide: true }).toString().trim()
    expect(sum({ event: "attention", summary: 'The chat "Login" offers a prompt to "shop": "Add an index". Why: a \\ path' })).toBe(
      'The chat "Login" offers a prompt to "shop": "Add an index". Why: a \\ path',
    )
    expect(sum({ event: "attention", summary: "line one\nline two" })).toBe("line one line two")
    expect(sum({ event: "attention", summary: "x".repeat(300) })).toBe(`${"x".repeat(197)}...`)
    expect(sum({ event: "attention" })).toBe("none")
    const app = fs.readFileSync(path.join(REPO, "packaging", "CodehouseApp.cs"), "utf8")
    expect(app).toContain("string summary = TaskbarMessage.Summary(ev.Data);")
    expect(app).toContain('tray.ShowBalloonTip(8000, "Codehouse: a chat offers a prompt", summary')
  })

  it("is built into Codehouse.exe, and the window acts on the page's messages", () => {
    const pkg = fs.readFileSync(path.join(REPO, "scripts", "package.mjs"), "utf8")
    expect(pkg).toContain('pk("Taskbar.cs")')
    const app = fs.readFileSync(path.join(REPO, "packaging", "CodehouseApp.cs"), "utf8")
    expect(app).toContain("taskbar.SetCount(TaskbarMessage.Badge(m))")
    expect(app).toContain('taskbar.SetBusy(m == "progress:on")')
  })
})
