import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createCheckpoint } from "@gatehouse/shared/node"
import { imageType, imageVersions, MAX_IMAGE_BYTES } from "../src/image-diff.js"

const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" }
let repo: string
const PNG_A = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const PNG_B = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9, 9, 9])

beforeEach(() => {
  repo = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "codeh-img-")))
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: repo, env })
  fs.writeFileSync(path.join(repo, "logo.png"), PNG_A)
  fs.writeFileSync(path.join(repo, "notes.txt"), "a\n")
  execFileSync("git", ["add", "-A"], { cwd: repo, env })
  execFileSync("git", ["commit", "-q", "-m", "base"], { cwd: repo, env })
})
afterEach(() => fs.rmSync(repo, { recursive: true, force: true }))

describe("E-038: a changed image shown as images", () => {
  it("gives the image as it was at the checkpoint and as it is now, with their sizes", async () => {
    const { ref } = await createCheckpoint({ cwd: repo, sessionId: "s1", label: "before" })
    fs.writeFileSync(path.join(repo, "logo.png"), PNG_B)
    fs.writeFileSync(path.join(repo, "icon.svg"), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    const v = await imageVersions(repo, ref, "logo.png")
    expect(v).toEqual({
      path: "logo.png",
      before: `data:image/png;base64,${PNG_A.toString("base64")}`,
      after: `data:image/png;base64,${PNG_B.toString("base64")}`,
      beforeBytes: PNG_A.length,
      afterBytes: PNG_B.length,
    })
    const added = await imageVersions(repo, ref, "icon.svg")
    expect(added.before).toBeUndefined()
    expect(added.after).toMatch(/^data:image\/svg\+xml;base64,/)
  })

  it("shows only an image the session changed, and nothing over 5 MB", async () => {
    const { ref } = await createCheckpoint({ cwd: repo, sessionId: "s1", label: "before" })
    fs.writeFileSync(path.join(repo, "notes.txt"), "b\n")
    await expect(imageVersions(repo, ref, "notes.txt")).rejects.toThrow(/not an image/)
    await expect(imageVersions(repo, ref, "logo.png")).rejects.toThrow(/not one this session changed/)
    fs.writeFileSync(path.join(repo, "big.png"), Buffer.alloc(MAX_IMAGE_BYTES + 1))
    expect((await imageVersions(repo, ref, "big.png")).after).toBeUndefined()
    expect([imageType("a.PNG"), imageType("a.jpeg"), imageType("a.svg"), imageType("a.bmp")]).toEqual(["image/png", "image/jpeg", "image/svg+xml", undefined])
  })
})
