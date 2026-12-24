// @vitest-environment jsdom
// Owner, 24 Dec: "I tried to add a video to a session through CNW and it says it needs to be under 2.5MB. That needs
// fixed." A file over 2 MB goes in parts, each small enough for one message through Neighbourhood Watch.
import { beforeEach, describe, expect, it, vi } from "vitest"

const sent: Array<{ url: string; body: Record<string, unknown> }> = []
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (_m: string, url: string, body: Record<string, unknown>) => {
    sent.push({ url, body })
    if (url === "/api/files/attach-part")
      return body.index === (body.total as number) - 1 ? { ok: true, status: 200, data: { rel: ".codehouse/attachments/ab12cd-clip.mp4" } } : { ok: true, status: 200, data: { received: body.index } }
    return { ok: true, status: 200, data: { rel: ".codehouse/attachments/ab12cd-note.txt" } }
  }),
}))

beforeEach(() => {
  sent.length = 0
})

const MB = 1024 * 1024

describe("sending a file to a session", () => {
  it("sends a 5 MB video in three parts of up to 2 MB, in order, naming it in the first, and says how far it has got", async () => {
    const { sendFile } = await import("../src/lib/sendFile")
    const done: number[] = []
    const r = await sendFile("s1", new File([new Uint8Array(5 * MB)], "clip.mp4", { type: "video/mp4" }), (d) => done.push(d))
    expect(r).toEqual({ rel: ".codehouse/attachments/ab12cd-clip.mp4" })
    expect(sent.map((s) => [s.url, s.body.index, s.body.total, s.body.name])).toEqual([
      ["/api/files/attach-part", 0, 3, "clip.mp4"],
      ["/api/files/attach-part", 1, 3, undefined],
      ["/api/files/attach-part", 2, 3, undefined],
    ])
    // Each part's bytes, as sent.
    expect(sent.map((s) => Buffer.from(s.body.data as string, "base64").length)).toEqual([2 * MB, 2 * MB, MB])
    expect(new Set(sent.map((s) => s.body.upload)).size).toBe(1)
    expect(done.map((d) => Math.round(d * 100))).toEqual([33, 67, 100])
  })

  it("sends a small file in one request, and refuses one over 250 MB without sending anything", async () => {
    const { sendFile } = await import("../src/lib/sendFile")
    expect(await sendFile("s1", new File(["hello"], "note.txt", { type: "text/plain" }))).toEqual({ rel: ".codehouse/attachments/ab12cd-note.txt" })
    expect(sent.map((s) => s.url)).toEqual(["/api/files/attach-data"])
    sent.length = 0
    const huge = new File([], "film.mp4")
    Object.defineProperty(huge, "size", { value: 251 * MB })
    expect(await sendFile("s1", huge)).toEqual({ error: "over 250 MB, so it was not attached" })
    expect(sent).toEqual([])
  })
})
