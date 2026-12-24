// @vitest-environment jsdom
// R-140 (owner, 21 Dec): through Neighbourhood Watch a picture is made smaller first; at the computer every file goes
// as it is. Owner, 24 Dec: a larger file now goes in parts (lib/sendFile), so only one over 250 MB is refused.
import { afterEach, describe, expect, it, vi } from "vitest"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

const file = (name: string, type: string, mb: number) => new File([new Uint8Array(Math.round(mb * 1024 * 1024))], name, { type })

describe("files sent through Neighbourhood Watch", () => {
  it("takes a 6 MB video (sent in parts), and refuses one over 250 MB, naming it", async () => {
    vi.stubEnv("VITE_CODEHOUSE_REMOTE", "cnw")
    const { readyToSend, fitsOneMessage } = await import("../src/lib/remoteUpload")
    const huge = file("film.mp4", "video/mp4", 0)
    Object.defineProperty(huge, "size", { value: 300 * 1024 * 1024 })
    const r = await readyToSend([file("notes.pdf", "application/pdf", 0.5), file("video.mp4", "video/mp4", 6), huge])
    expect(r.ok.map((f) => f.name)).toEqual(["notes.pdf", "video.mp4"])
    expect(r.tooBig).toEqual(["film.mp4 (300.0 MB)"])
    // Too big for one message through CNW, so it goes in parts rather than as a thumbnail.
    expect(fitsOneMessage(file("video.mp4", "video/mp4", 6))).toBe(false)
    expect(fitsOneMessage(file("notes.pdf", "application/pdf", 0.5))).toBe(true)
  })

  it("leaves every file as it is at the computer itself", async () => {
    vi.stubEnv("VITE_CODEHOUSE_REMOTE", "")
    const { readyToSend } = await import("../src/lib/remoteUpload")
    const big = file("video.mp4", "video/mp4", 6)
    expect(await readyToSend([big])).toEqual({ ok: [big], tooBig: [] })
  })
})
