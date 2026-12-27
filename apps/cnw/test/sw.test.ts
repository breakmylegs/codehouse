// O56, 2b: the service worker shows Approve and Deny only with their codes, sends a button's code and nothing else, and
// opens only a path on CNW or a pull request's https address (ADR 0024), never another site.
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))
const source = fs.readFileSync(path.join(here, "../public/sw.js"), "utf8")

function load() {
  const listeners: Record<string, (e: unknown) => void> = {}
  const shown: Array<{ title: string; options: Record<string, unknown> }> = []
  const opened: string[] = []
  const self = {
    addEventListener: (type: string, fn: (e: unknown) => void) => void (listeners[type] = fn),
    registration: { showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }) },
    clients: { matchAll: async () => [], openWindow: async (u: string) => void opened.push(u) },
    location: { origin: "https://cnw.home.arpa" },
  }
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ sent: "Approved on Laptop. Its own rules decide." }) }))
  new Function("self", "fetch", source)(self, fetch)
  const run = async (type: string, e: Record<string, unknown>) => {
    let wait: Promise<unknown> = Promise.resolve()
    listeners[type]!({ ...e, waitUntil: (p: Promise<unknown>) => void (wait = p) })
    await wait
  }
  return { run, shown, opened, fetch }
}

const pushOf = (data: unknown) => ({ data: { json: () => data } })

describe("the service worker (O56, 2b)", () => {
  it("shows the buttons that came with codes, and sends a button's code alone", async () => {
    const w = load()
    await w.run("push", pushOf({ title: "Laptop needs you", body: "Bash in billing, Moderate 50", tag: "c1/r1", actions: [{ action: "allow" }, { action: "deny" }, { action: "rm -rf" }], codes: { allow: "A".repeat(32), deny: "D".repeat(32) } }))
    expect(w.shown[0]!.options.actions).toEqual([
      { action: "allow", title: "Approve" },
      { action: "deny", title: "Deny" },
    ])
    // A button without its code is not shown.
    await w.run("push", pushOf({ title: "x", actions: [{ action: "allow" }], codes: { deny: "D".repeat(32) } }))
    expect(w.shown[1]!.options.actions).toBeUndefined()
    const n = { close: () => undefined, tag: "c1/r1", data: w.shown[0]!.options.data }
    await w.run("notificationclick", { action: "allow", notification: n })
    expect(w.fetch).toHaveBeenCalledWith("/api/push/act", expect.objectContaining({ method: "POST", body: JSON.stringify({ code: "A".repeat(32) }) }))
    expect(w.shown.at(-1)).toMatchObject({ options: { body: "Approved on Laptop. Its own rules decide." } })
    expect(w.opened).toEqual([])
  })

  it("opens a path on CNW or a pull request, and nothing else", async () => {
    const w = load()
    for (const url of ["/#fleet", "https://github.com/acme/billing/pull/42", "https://evil.example/", "//evil.example/x", "javascript:alert(1)"]) {
      await w.run("push", pushOf({ title: "t", url }))
      await w.run("notificationclick", { notification: { close: () => undefined, tag: "t", data: w.shown.at(-1)!.options.data } })
    }
    expect(w.opened).toEqual(["/#fleet", "https://github.com/acme/billing/pull/42", "/#inbox", "/#inbox", "/#inbox"])
  })
})

// Owner, 27 Dec: CNW as an iPhone Home Screen app. Opened with no connection it says so; a push sets the number on its
// icon. Still nothing is kept: only the app's own pages, only when the network fails.
describe("the service worker for the Home Screen app", () => {
  function app(online: boolean) {
    const listeners: Record<string, (e: unknown) => void> = {}
    const badges: Array<number | "clear"> = []
    const self = {
      addEventListener: (type: string, fn: (e: unknown) => void) => void (listeners[type] = fn),
      registration: { showNotification: async () => undefined },
      clients: { matchAll: async () => [], openWindow: async () => undefined, claim: async () => undefined },
      skipWaiting: () => undefined,
      location: { origin: "https://cnw.home.arpa" },
      navigator: { setAppBadge: async (n: number) => void badges.push(n), clearAppBadge: async () => void badges.push("clear") },
    }
    const fetch = vi.fn(async () => {
      if (!online) throw new TypeError("offline")
      return new Response("the page")
    })
    new Function("self", "fetch", source)(self, fetch)
    const answer = async (request: { mode: string; url: string }) => {
      let r: Promise<Response> | undefined
      listeners.fetch!({ request, respondWith: (p: Promise<Response>) => void (r = p) })
      return r ? await (await r).text() : undefined
    }
    const push = async (data: unknown) => {
      let wait: Promise<unknown> = Promise.resolve()
      listeners.push!({ data: { json: () => data }, waitUntil: (p: Promise<unknown>) => void (wait = p) })
      await wait
    }
    return { answer, push, badges, fetch }
  }

  it("shows that it is offline for its own pages, and leaves every other request alone", async () => {
    const off = app(false)
    expect(await off.answer({ mode: "navigate", url: "https://cnw.home.arpa/#board" })).toMatch(/You are offline/)
    expect(await off.answer({ mode: "cors", url: "https://cnw.home.arpa/api/board" })).toBeUndefined()
    expect(await off.answer({ mode: "navigate", url: "https://other.example/" })).toBeUndefined()
    const on = app(true)
    expect(await on.answer({ mode: "navigate", url: "https://cnw.home.arpa/#board" })).toBe("the page")
  })

  it("sets the number on the icon from a push, and clears it at nought", async () => {
    const w = app(true)
    await w.push({ title: "Laptop needs you", badge: 3 })
    await w.push({ title: "x", badge: 0 })
    await w.push({ title: "x", badge: "lots" })
    expect(w.badges).toEqual([3, "clear"])
  })
})
