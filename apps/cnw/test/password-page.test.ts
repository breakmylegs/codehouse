// @vitest-environment jsdom
// Owner, 11 Dec: You has a Password panel: the password now, the new one twice (checked alike before anything is
// sent) and, with a second factor, a code; on success the boxes are cleared and it says other devices were signed out.
import fs from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))
const sent: Array<{ method: string; url: string; body?: Record<string, unknown> }> = []

beforeAll(async () => {
  const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, "")
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "")
  }
  const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : undefined
      sent.push({ method: init?.method ?? "GET", url, ...(body ? { body } : {}) })
      if (url === "/api/me") return json({ access: "user", user: "ana@example.com", email: "ana@example.com", role: "owner", csrf: "t", passkeys: true, totp: true })
      if (url === "/api/board") return json({ board: [], inbox: [] })
      if (url === "/api/account/password") return body?.current === "right password now" ? json({ ok: true }) : json({ error: "That is not your password, or the code is not right." }, 403)
      return json({})
    }),
  )
  location.hash = "#you"
  const page = "../public/cnw.js"
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("You"))
})

const panel = () => [...document.querySelectorAll("main section.panel")].find((s) => s.querySelector("h2")?.textContent === "Password")!
const box = (label: string) => [...panel().querySelectorAll("label")].find((l) => l.textContent?.startsWith(label))!.querySelector("input")!
const fill = (now: string, next: string, again: string, code = "123456") => {
  box("Your password now").value = now
  box("New password (").value = next
  box("New password again").value = again
  box("A code from your app").value = code
  panel().querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }))
}
const status = () => panel().querySelector('[role="status"]')!.textContent

describe("changing your password on You (owner, 11 Dec)", () => {
  it("has the boxes, a code among them with a second factor, with the browser's password hints", async () => {
    const p = await vi.waitFor(() => panel())
    expect(p).toBeTruthy()
    expect(box("Your password now").getAttribute("autocomplete")).toBe("current-password")
    expect(box("New password (").getAttribute("autocomplete")).toBe("new-password")
    expect(box("A code from your app").getAttribute("autocomplete")).toBe("one-time-code")
    // Persona round, 20 Dec: what the page leaves out (cond ? el : null) is not written as the word "null".
    const d = document.createElement("div")
    d.append("a", null as never, undefined as never, false as never, "b")
    expect(d.textContent).toBe("ab")
  })

  it("sends nothing when the two new passwords differ or are short", () => {
    const before = sent.length
    fill("right password now", "a new long password", "a different one!!")
    expect(status()).toBe("The two new passwords are not the same.")
    fill("right password now", "short", "short")
    expect(status()).toBe("A new password of 12 characters or more.")
    expect(sent.slice(before).some((s) => s.url === "/api/account/password")).toBe(false)
  })

  it("says what the server said when refused, and on success clears the boxes", async () => {
    fill("wrong", "a new long password", "a new long password")
    await vi.waitFor(() => expect(status()).toBe("That is not your password, or the code is not right."))
    fill("right password now", "a new long password", "a new long password", "654321")
    await vi.waitFor(() => expect(status()).toMatch(/^Changed\. Every other device was signed out/))
    expect(sent.at(-1)).toMatchObject({ method: "POST", url: "/api/account/password", body: { current: "right password now", password: "a new long password", code: "654321" } })
    expect(box("Your password now").value).toBe("")
    expect(box("New password (").value).toBe("")
  })
})
