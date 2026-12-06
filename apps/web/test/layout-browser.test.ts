// @vitest-environment node
// Owner, 6 Dec (a regression in 2.0.776): on Windows, Soft look, a wide window, about eight session tabs, pages were
// pushed right and ran off the window, with a sideways scrollbar, and the top bar's tabs ran off too. The desktop layout
// in a real browser (the demo screens, sample data, no Host, in Edge or Chrome without a window): with many sessions
// with long titles, at 1280 and 1920 wide, in the Soft and Apple looks, the canvas and the page stay inside the window,
// the tab strip scrolls inside its own area, the MCP page is centred in the canvas, and nothing scrolls sideways.
// It skips where neither browser is installed.
import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const browserPath = [
  ...["ProgramFiles(x86)", "ProgramFiles"].map((v) => path.join(process.env[v] ?? "", "Microsoft", "Edge", "Application", "msedge.exe")),
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((p) => p && fs.existsSync(p))
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
type Cdp = <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>

/** What is wrong with the layout at this size, as plain sentences. */
const PROBE = String.raw`(() => {
  const out = []
  const W = document.documentElement.clientWidth
  const root = document.documentElement
  if (root.scrollWidth > W + 1) out.push("the document scrolls sideways: " + root.scrollWidth + " > " + W)
  if (document.body.scrollWidth > W + 1) out.push("the body scrolls sideways: " + document.body.scrollWidth + " > " + W)
  const box = (sel) => { const el = document.querySelector(sel); return el ? el.getBoundingClientRect() : null }
  const main = box("#main")
  if (!main) out.push("no canvas")
  else {
    if (main.width > W + 1) out.push("the canvas is wider than the window: " + Math.round(main.width) + " > " + W)
    if (main.right > W + 1) out.push("the canvas runs off the right: " + Math.round(main.right) + " > " + W)
  }
  for (const sel of [".deck", ".deck-tabs"]) {
    const r = box(sel)
    if (r && r.right > W + 1) out.push(sel + " runs off the right: " + Math.round(r.right) + " > " + W)
  }
  const section = box("#main section[aria-labelledby='mcp-title']")
  if (section && main) {
    if (section.width > W + 1) out.push("the MCP page is wider than the window: " + Math.round(section.width))
    if (section.right > main.right + 1) out.push("the MCP page runs past the canvas: " + Math.round(section.right) + " > " + Math.round(main.right))
    const left = section.left - main.left
    const right = main.right - section.right
    if (Math.abs(left - right) > 20) out.push("the MCP page is not centred in the canvas: " + Math.round(left) + " left, " + Math.round(right) + " right")
  }
  return out
})()`

describe.skipIf(!browserPath)("the desktop layout with many sessions, in a browser (owner, 6 Dec)", () => {
  let vite: { close: () => Promise<void>; url: string } | undefined
  let browser: ChildProcess | undefined
  let profile = ""
  let cdp: Cdp
  /** What the page threw, for a failure's message. */
  const errors: string[] = []

  beforeAll(async () => {
    const { createServer } = await import("vite")
    const server = await createServer({
      configFile: path.join(web, "vite.config.ts"),
      root: web,
      logLevel: "silent",
      optimizeDeps: { entries: ["screens.html"] },
      server: { host: "127.0.0.1", port: 9600 + Math.floor(Math.random() * 150), strictPort: false },
    })
    await server.listen()
    vite = { close: () => server.close(), url: server.resolvedUrls?.local[0] ?? "" }
    profile = fs.mkdtempSync(path.join(os.tmpdir(), "codeh-layout-"))
    const port = 9200 + Math.floor(Math.random() * 180)
    browser = spawn(browserPath!, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], {
      stdio: "ignore",
      detached: process.platform !== "win32",
    })
    let ws: string | undefined
    for (let i = 0; i < 80 && !ws; i++) {
      try {
        const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[]
        ws = list.find((t) => t.type === "page")?.webSocketDebuggerUrl
      } catch {
        // not up yet
      }
      if (!ws) await sleep(250)
    }
    if (!ws) throw new Error("the browser did not start its DevTools endpoint")
    const sock = new WebSocket(ws)
    await new Promise((r, j) => {
      sock.onopen = r
      sock.onerror = j
    })
    let next = 1
    const waiting = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>()
    sock.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as { id?: number; method?: string; params?: { exceptionDetails?: { text?: string; exception?: { description?: string } } }; result?: unknown; error?: { message: string } }
      if (m.method === "Runtime.exceptionThrown") errors.push(String(m.params?.exceptionDetails?.exception?.description ?? m.params?.exceptionDetails?.text ?? "").slice(0, 1500))
      const w = m.id ? waiting.get(m.id) : undefined
      if (!w) return
      waiting.delete(m.id!)
      if (m.error) w.no(new Error(m.error.message))
      else w.ok(m.result)
    }
    cdp = <T,>(method: string, params: Record<string, unknown> = {}) =>
      new Promise<T>((ok, no) => {
        const id = next++
        const timer = setTimeout(() => {
          waiting.delete(id)
          no(new Error(`the browser did not answer ${method} in 20 seconds`))
        }, 20_000)
        waiting.set(id, { ok: (v) => (clearTimeout(timer), (ok as (v: unknown) => void)(v)), no: (e) => (clearTimeout(timer), no(e)) })
        sock.send(JSON.stringify({ id, method, params }))
      })
    await cdp("Page.enable")
    await cdp("Runtime.enable")
    // Every screen once first, so the dev server has compiled each page before any is measured.
    for (const view of ["mcp", "workspace", "policy"])
      for (const look of ["soft", "apple"]) {
        await cdp("Page.navigate", { url: `${vite.url}screens.html?view=${view}&theme=light&look=${look}&tabs=10` })
        await sleep(4000)
      }
  }, 300_000)

  afterAll(async () => {
    if (browser?.pid) {
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(browser.pid), "/T", "/F"], { stdio: "ignore" })
      else {
        try {
          process.kill(-browser.pid, "SIGKILL")
        } catch {
          browser.kill("SIGKILL")
        }
      }
    }
    await vite?.close()
    for (let i = 0; i < 20 && profile; i++) {
      try {
        fs.rmSync(profile, { recursive: true, force: true })
        break
      } catch {
        await sleep(300)
      }
    }
  })

  const value = async <T,>(expression: string): Promise<T> =>
    (await cdp<{ result: { value: T } }>("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value
  /**
   * Opens a screen, and again if the dev server reloaded it while a page's parts were first compiled (it reloads once
   * when it finds a dependency it had not prepared): ready only when the canvas is there and stays there.
   */
  const open = async (view: string, look: "soft" | "apple", w: number) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await openOnce(view, look, w)
      } catch {
        continue
      }
      await sleep(1500)
      if (await value<boolean>("!!document.querySelector('#main') && document.body.dataset.ready === '1'")) return
    }
    throw new Error(`${view} kept reloading: ${await value<string>("(document.body?.innerText ?? '').slice(0, 400) + ' | ' + location.href")} | errors: ${errors.slice(-3).join(' || ')}`)
  }
  const openOnce = async (view: string, look: "soft" | "apple", w: number) => {
    await cdp("Page.navigate", { url: "about:blank" })
    await sleep(200)
    await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false })
    await cdp("Page.navigate", { url: `${vite!.url}screens.html?view=${view}&theme=light&look=${look}&tabs=10&n=${Math.random()}` })
    for (let i = 0; i < 240; i++) {
      await sleep(250)
      if (
        (await value<string | undefined>("document.body && document.body.dataset.ready")) === "1" &&
        !(await value<boolean>('(document.querySelector("main")?.textContent ?? "").includes("Loading…")')) &&
        (view !== "mcp" || (await value<boolean>("!!document.querySelector(\"#main section[aria-labelledby='mcp-title']\")")))
      )
        return sleep(500)
    }
    const state = await value<string>("JSON.stringify({ ready: document.body?.dataset.ready, look: document.documentElement.dataset.look, layout: document.documentElement.dataset.layout, main: (document.querySelector('main')?.textContent ?? 'none').slice(0, 160), w: innerWidth })")
    throw new Error(`${view} did not finish loading: ${state}`)
  }
  // CODEH_LAYOUT_SHOTS=<folder> keeps a picture of each, to look at by eye.
  const shoot = async (name: string) => {
    const dir = process.env.CODEH_LAYOUT_SHOTS
    if (!dir) return
    const shot = await cdp<{ data: string }>("Page.captureScreenshot", { format: "png" })
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(shot.data, "base64"))
  }

  for (const look of ["soft", "apple"] as const)
    for (const w of [1280, 1920])
      it(`keeps the canvas, the tabs and the MCP page inside a ${w} px window, ${look} look, with many sessions`, async () => {
        await open("mcp", look, w)
        await shoot(`mcp-${look}-${w}`)
        expect(await value<string>("document.documentElement.dataset.look")).toBe(look)
        expect(await value<boolean>("!!document.querySelector(\"#main section[aria-labelledby='mcp-title']\")")).toBe(true)
        if (look === "soft") expect(await value<number>("document.querySelectorAll('.deck-tabs .deck-now').length")).toBeGreaterThanOrEqual(8)
        expect(await value<string[]>(PROBE)).toEqual([])
      }, 120_000)

  // The owner saw it on other pages too (Marketplace, the chat pane): the same shell, so the same check without the MCP page.
  for (const view of ["workspace", "policy"])
    it(`keeps ${view} inside a 1280 px window, Soft look, with many sessions`, async () => {
      await open(view, "soft", 1280)
      await shoot(`${view}-soft-1280`)
      expect(await value<string[]>(PROBE)).toEqual([])
    }, 120_000)
})
