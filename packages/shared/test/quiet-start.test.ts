// N36 (1 Jan): the Host's own short-lived helpers start with no console on Windows (a hidden one cost about 1.7 s a start
// inside spawn, on the event loop), and as before elsewhere.
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { describe, expect, it } from "vitest"
import { quietStart } from "../src/node/quiet-start.js"

describe("quietStart", () => {
  it("starts with no console on Windows, and hidden as before elsewhere", () => {
    expect(quietStart("win32")).toEqual({ detached: true })
    expect(quietStart("darwin")).toEqual({ windowsHide: true })
    expect(quietStart("linux")).toEqual({ windowsHide: true })
  })

  it("still gives a program's output back", async () => {
    const { stdout } = await promisify(execFile)("git", ["--version"], { encoding: "utf8", ...quietStart() })
    expect(stdout).toMatch(/^git version /)
  })
})
