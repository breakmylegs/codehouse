// Owner, 12 Dec: Choose a folder... did nothing through CNW (it opened Windows' folder window on a screen nobody
// watches). The page browses folders itself: folder names only, from the places sessions work in, never outside them.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify from "fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { folderRoots, listFolders, registerFolderRoutes } from "../src/folders-api.js"

let base: string
let dev: string
beforeAll(() => {
  base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "codeh-folders-")))
  dev = path.join(base, "dev")
  for (const d of ["dev/shop/src", "dev/blog", "dev/.hidden", "dev/node_modules/x", "secret/keys"]) fs.mkdirSync(path.join(base, d), { recursive: true })
  fs.writeFileSync(path.join(dev, "notes.txt"), "a file, never listed")
  // A link out of the root must not be a way out.
  try {
    fs.symlinkSync(path.join(base, "secret"), path.join(dev, "escape"), "junction")
  } catch {
    // no links on this machine: the check below still runs on the rest
  }
})
afterAll(() => fs.rmSync(base, { recursive: true, force: true }))

describe("browsing folders to start a session in (owner, 12 Dec)", () => {
  it("starts from the places sessions work in, each once, without one inside another", () => {
    expect(folderRoots([dev, path.join(dev, "shop"), dev, path.join(base, "gone"), ""])).toEqual([dev])
  })

  it("lists folders only, never files, hidden folders, dependencies or a link leading outside", () => {
    const r = listFolders(dev, [dev])
    if ("error" in r) throw new Error(r.error)
    expect(r.folders.map((f) => f.name)).toEqual(["blog", "shop"])
    expect(r.parent).toBeUndefined()
    const shop = listFolders(path.join(dev, "shop"), [dev])
    expect(shop).toMatchObject({ folders: [{ name: "src" }], parent: dev })
  })

  it("refuses anything outside them, by path, by .., or through a link", () => {
    expect(listFolders(path.join(base, "secret"), [dev])).toMatchObject({ status: 403 })
    expect(listFolders(path.join(dev, "..", "secret"), [dev])).toMatchObject({ status: 403 })
    if (fs.existsSync(path.join(dev, "escape"))) expect(listFolders(path.join(dev, "escape"), [dev])).toMatchObject({ status: 403 })
    expect(listFolders(path.join(dev, "nope"), [dev])).toMatchObject({ status: 404 })
  })

  it("answers over the API: the roots first, then a folder's folders, and a refusal outside", async () => {
    const app = Fastify()
    registerFolderRoutes(app, { roots: () => [dev, path.join(dev, "shop")] })
    expect((await app.inject({ url: "/api/folders" })).json()).toEqual({ roots: [{ name: "dev", path: dev }] })
    expect((await app.inject({ url: `/api/folders?path=${encodeURIComponent(dev)}` })).json().folders.map((f: { name: string }) => f.name)).toEqual(["blog", "shop"])
    expect((await app.inject({ url: `/api/folders?path=${encodeURIComponent(path.join(base, "secret"))}` })).statusCode).toBe(403)
    await app.close()
  })
})
