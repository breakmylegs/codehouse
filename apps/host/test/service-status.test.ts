import { describe, expect, it, vi } from "vitest"
import { readSummary, statusChecker, statusUrlOk } from "../src/service-status.js"

const page = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as unknown as typeof fetch

describe("E-016: the service status connector", () => {
  it("asks nothing until it is switched on and named", async () => {
    const f = page({ status: { indicator: "none" } })
    const check = statusChecker({ fetch: f })
    expect(await check(undefined)).toEqual({ on: false })
    expect(await check({ enabled: true })).toEqual({ on: false })
    expect(await check({ url: "https://status.example.com/api/v2/status.json" })).toEqual({ on: false })
    expect(f).not.toHaveBeenCalled()
  })

  it("asks only https, or http to this computer, and never an address with a password in it", async () => {
    expect(statusUrlOk("https://status.example.com/api/v2/status.json")).toBe(true)
    expect(statusUrlOk("http://127.0.0.1:8080/status.json")).toBe(true)
    expect(statusUrlOk("http://status.example.com/status.json")).toBe(false)
    expect(statusUrlOk("https://me:secret@status.example.com/")).toBe(false)
    expect(statusUrlOk("file:///C:/x.json")).toBe(false)
    const f = page({})
    const r = await statusChecker({ fetch: f })({ enabled: true, url: "http://status.example.com/" })
    expect(r).toMatchObject({ on: true, error: expect.stringContaining("https") })
    expect(f).not.toHaveBeenCalled()
  })

  it("reads a Statuspage summary, and keeps it two minutes", async () => {
    let now = 0
    const f = page({ status: { indicator: "major", description: "Elevated errors" } })
    const check = statusChecker({ fetch: f, now: () => now })
    const setting = { enabled: true, url: "https://status.example.com/api/v2/status.json" }
    expect(await check(setting)).toMatchObject({ on: true, indicator: "major", description: "Elevated errors" })
    now = 119_000
    await check(setting)
    expect(f).toHaveBeenCalledTimes(1)
    now = 121_000
    await check(setting)
    expect(f).toHaveBeenCalledTimes(2)
    const init = (f as unknown as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls[0]![1]
    expect(init).toMatchObject({ redirect: "error", credentials: "omit" })
  })

  it("says it could not read the page, rather than failing", async () => {
    expect(await statusChecker({ fetch: page("nope", 503) })({ enabled: true, url: "https://s.example.com/" })).toMatchObject({
      on: true,
      error: expect.stringContaining("503"),
    })
    expect(await statusChecker({ fetch: page("{not json") })({ enabled: true, url: "https://s.example.com/" })).toMatchObject({
      on: true,
      error: expect.stringContaining("could not be read"),
    })
  })

  it("takes anything it does not know as unknown, and keeps the page's words short and plain", () => {
    expect(readSummary({ status: { indicator: "on fire" } })).toEqual({ indicator: "unknown" })
    expect(readSummary(null)).toEqual({ indicator: "unknown" })
    expect(readSummary({ status: { indicator: "minor", description: `a\u0007b${"x".repeat(300)}` } }).description).toHaveLength(200)
  })
})
