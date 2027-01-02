// N35 (Everworld R-442, R-450): which sessions HQ manages, from a file in Codehouse's data folder that Everworld sets
// (this node's default for now, N26 later), never a Settings field; nothing on a computer without Everworld's folder.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { hqKind, readHqManaged, seedHqManaged, within } from "../src/hq-managed.js"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-hq-"))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

describe("HQ-managed sessions (N35)", () => {
  it("writes this node's default once, only where Everworld's folder is, and nothing on any other computer", () => {
    const here = path.join(root, "here")
    // N38 (2 Jan 2027): Home Services is in this node's default too, so HQ shows it.
    expect(seedHqManaged(here, () => true)).toEqual({ hqFolder: "C:\\ClaudeDev\\EverworldGames", acquired: ["C:\\ClaudeDev\\Codehouse", "C:\\ClaudeDev\\HomeServices"] })
    // Kept as it is from then on (HQ may change it later; a reseed never overwrites).
    fs.writeFileSync(path.join(here, "hq-managed.json"), JSON.stringify({ hqFolder: "D:/hq", acquired: [] }))
    expect(seedHqManaged(here, () => true)).toEqual({ hqFolder: "D:/hq", acquired: [] })
    const elsewhere = path.join(root, "elsewhere")
    expect(seedHqManaged(elsewhere, () => false)).toEqual({ acquired: [] })
    expect(fs.existsSync(path.join(elsewhere, "hq-managed.json"))).toBe(false)
    expect(readHqManaged(path.join(root, "nothing"))).toEqual({ acquired: [] })
  })

  it("says how a session belongs to HQ, by its folder and how it started, never by its name", () => {
    const m = { hqFolder: "C:\\ClaudeDev\\EverworldGames", acquired: ["C:\\ClaudeDev\\Codehouse"] }
    expect(hqKind({ cwd: "C:\\ClaudeDev\\EverworldGames" }, m)).toBe("programme")
    expect(hqKind({ cwd: "C:\\ClaudeDev\\EverworldGames\\work\\t1", unattended: true }, m)).toBe("worker")
    expect(hqKind({ cwd: "C:\\ClaudeDev\\EverworldGames\\studio" }, m)).toBe("hq")
    expect(hqKind({ cwd: "C:\\ClaudeDev\\Codehouse\\gatehouse" }, m)).toBe("acquired")
    expect(hqKind({ cwd: "C:\\ClaudeDev\\Proscenia" }, m)).toBeUndefined()
    // A folder that only starts with the same letters is not inside.
    expect(within("C:\\ClaudeDev\\EverworldGamesOld", m.hqFolder)).toBe(false)
  })
})
