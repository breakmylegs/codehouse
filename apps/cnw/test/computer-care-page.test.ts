// @vitest-environment jsdom
// O56, 3: an out-of-date computer on the board has Get the update ready and Update and restart now, for an owner or an
// admin; the first sends the update request at once, the second asks first.
import fs from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))
const sent: Array<{ url: string; body: unknown }> = []

beforeAll(async () => {
  // jsdom has no modal dialogs: the confirmation simply opens.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true
  }
  const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, "")
  history.replaceState(null, "", "/#board")
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === "POST") {
        sent.push({ url, body: JSON.parse(init.body ?? "{}") })
        return json({ ok: true, sent: "Laptop is getting 2.0.700 ready; it switches when someone there chooses Update." })
      }
      if (url === "/api/me") return json({ access: "user", user: "ana@example.com", email: "ana@example.com", role: "owner", csrf: "t", passkeys: true })
      if (url === "/api/board")
        return json({
          board: [
            { id: "c1", label: "Laptop", online: true, waiting: [], version: "2.0.645", needsUpdate: "codehouse" },
            { id: "c2", label: "Desktop", online: true, waiting: [], version: "2.0.700" },
          ],
          inbox: [],
          fleet: [],
        })
      return { ok: false, status: 404, json: async () => ({ error: "Not here." }) }
    }),
  )
  const page = "../public/cnw.js"
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => expect(document.body.textContent).toContain("Laptop"), { timeout: 10_000 })
})

describe("telling a computer to update, on the board (O56, 3)", () => {
  it("offers it only under the computer that needs it, and sends the request", async () => {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>(".update-actions button")]
    expect(buttons.map((b) => b.textContent)).toEqual(["Get the update ready", "Update and restart now"])
    buttons[0]!.click()
    await vi.waitFor(() => expect(sent).toEqual([{ url: "/api/computers/c1/update", body: { now: false } }]))
    await vi.waitFor(() => expect(document.querySelector(".update-actions [role=status]")?.textContent).toMatch(/getting 2\.0\.700 ready/))
    // Update now asks first: nothing more is sent until it is confirmed.
    buttons[1]!.click()
    await new Promise((r) => setTimeout(r, 50))
    expect(sent).toHaveLength(1)
  })
})
