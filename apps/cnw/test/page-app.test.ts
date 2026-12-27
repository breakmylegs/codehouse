// @vitest-environment jsdom
// Owner, 27 Dec: "CNW can be added as an iPhone Home Screen app and have all the benefits that comes with that."
// Opened from the Home Screen, a computer opens in the app (a new tab would leave it for the browser), and the app's
// icon shows how many requests wait on you.
import fs from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))
const badges: number[] = []

beforeAll(async () => {
  const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, "")
  // Running as an app: the display mode an installed web app has.
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(display-mode: standalone)", addEventListener: () => undefined }))
  Object.assign(navigator, { setAppBadge: async (n: number) => void badges.push(n), clearAppBadge: async () => undefined })
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/me") return json({ access: "user", user: "ana@example.com", email: "ana@example.com", role: "owner", csrf: "t", passkeys: true })
      if (url === "/api/board") {
        const w = { computer: "c1", computerLabel: "Laptop", requestId: "r1", tool: "Bash", project: "billing", risk: 40, since: new Date().toISOString() }
        return json({ board: [{ id: "c1", label: "Laptop", tags: [], online: true, sessions: { total: 1, working: 0, waiting: 1 }, waiting: [w, { ...w, requestId: "r2" }] }], inbox: [w, { ...w, requestId: "r2" }] })
      }
      return json({})
    }),
  )
  const page = "../public/cnw.js"
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("Board"))
})

describe("CNW as a Home Screen app", () => {
  it("opens a computer in the app rather than a new tab, and puts the number waiting on the icon", async () => {
    const link = document.querySelector<HTMLAnchorElement>('a.item[href="/app/?computer=c1"]')!
    expect(link.getAttribute("target")).toBeNull()
    expect(link.getAttribute("aria-label")).not.toMatch(/new tab/)
    await vi.waitFor(() => expect(badges.at(-1)).toBe(2))
  })

  it("names itself for the Home Screen: its icon, its short name, full screen", () => {
    const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
    expect(html).toMatch(/rel="apple-touch-icon" href="\/icons\/apple-touch-icon.png"/)
    expect(html).toMatch(/name="apple-mobile-web-app-title" content="CNW"/)
    const m = JSON.parse(fs.readFileSync(path.join(here, "../public/manifest.webmanifest"), "utf8")) as { display: string; icons: Array<{ src: string; purpose: string }> }
    expect(m.display).toBe("standalone")
    for (const i of m.icons) expect(fs.existsSync(path.join(here, "../public", i.src))).toBe(true)
    expect(m.icons.some((i) => i.purpose === "maskable")).toBe(true)
  })
})
