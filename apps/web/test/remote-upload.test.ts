// @vitest-environment jsdom
// R-140 (owner, 21 Dec): through Neighbourhood Watch a file goes in one message of at most 4 MB, so a picture is made
// smaller and anything still over 2.5 MB is refused with its name and size; at the computer every file goes as it is.
import { afterEach, describe, expect, it, vi } from "vitest"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

const file = (name: string, type: string, mb: number) => new File([new Uint8Array(Math.round(mb * 1024 * 1024))], name, { type })

describe("files sent through Neighbourhood Watch", () => {
  it("refuses a file over 2.5 MB, naming it, and sends a smaller one as it is", async () => {
    vi.stubEnv("VITE_CODEHOUSE_REMOTE", "cnw")
    const { readyToSend } = await import("../src/lib/remoteUpload")
    const r = await readyToSend([file("notes.pdf", "application/pdf", 0.5), file("video.mp4", "video/mp4", 6)])
    expect(r.ok.map((f) => f.name)).toEqual(["notes.pdf"])
    expect(r.tooBig).toEqual(["video.mp4 (6.0 MB)"])
  })

  it("leaves every file as it is at the computer itself", async () => {
    vi.stubEnv("VITE_CODEHOUSE_REMOTE", "")
    const { readyToSend } = await import("../src/lib/remoteUpload")
    const big = file("video.mp4", "video/mp4", 6)
    expect(await readyToSend([big])).toEqual({ ok: [big], tooBig: [] })
  })
})
