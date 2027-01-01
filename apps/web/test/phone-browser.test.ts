// @vitest-environment node
// O55 (owner, 25 Nov): the phone layout in a real browser. The demo screens (screens.html, sample data, no Host) open
// in Edge (or Chrome on a Mac) without a window, as a phone with a finger for a pointer, at 360x800, 390x844 and
// 430x932, upright and on its side, in light, dark and forced colours (high contrast). On every screen: the phone
// layout is on, nothing scrolls sideways or runs off the side, no sidebar or side column is drawn, every visible button
// is at least 44 px each way, and the tab bar and the page keep clear of the safe areas. The styles it checks are
// apps/web/src/phone.css, styles.css, mac-standard.css and mac.css, so the gate runs it when one of them changes.
// It skips where neither browser is installed.
import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const browserPath = [
  ...["ProgramFiles(x86)", "ProgramFiles"].map((v) =>
    path.join(process.env[v] ?? "", "Microsoft", "Edge", "Application", "msedge.exe"),
  ),
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((p) => p && fs.existsSync(p))

const SIZES = [
  [360, 800],
  [390, 844],
  [430, 932],
] as const
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Cdp = <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>

/** What the page finds wrong with itself at this size, as plain sentences. */
const PROBE = String.raw`(() => {
  const out = []
  const W = innerWidth, H = innerHeight
  const root = document.documentElement
  if (root.dataset.layout !== "phone") out.push("the phone layout is off")
  if (root.scrollWidth > W + 1) out.push("the page scrolls sideways: " + root.scrollWidth + " > " + W)
  if (document.body.scrollWidth > W + 1) out.push("the body scrolls sideways: " + document.body.scrollWidth)
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return false
    const cs = getComputedStyle(el)
    return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.01
  }
  const name = (el) => (el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : "") + (el.getAttribute("aria-label") ? "[" + el.getAttribute("aria-label") + "]" : "") + " " + (el.textContent || "").trim().slice(0, 30))
  // Inside a box that scrolls on its own (code, a table, the terminal) or is cut off, an element is not the page's.
  const boxed = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX
      if (o !== "visible") return p
    }
    return null
  }
  const allowed = (el) => el.closest("pre, table, .term-out, code, [data-scroll-x], .virtuoso-scroller, [data-test-id=virtuoso-scroller]")
  for (const el of document.querySelectorAll("body *")) {
    if (!shown(el) || el.closest("svg") !== null && el.tagName.toLowerCase() !== "svg") continue
    const cs = getComputedStyle(el)
    // A box of its own that scrolls sideways, other than code, tables and the terminal.
    if ((cs.overflowX === "auto" || cs.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1 && !allowed(el))
      out.push("scrolls sideways: " + name(el) + " (" + el.scrollWidth + " > " + el.clientWidth + ")")
    // Something running off the side of the screen.
    const r = el.getBoundingClientRect()
    if ((r.right > W + 1 || r.left < -1) && cs.position !== "fixed" && !allowed(el)) {
      const b = boxed(el)
      const br = b ? b.getBoundingClientRect() : null
      if (!br || br.right > W + 1 || br.left < -1) out.push("runs off the side: " + name(el) + " (" + Math.round(r.left) + " to " + Math.round(r.right) + ")")
    }
  }
  // The desktop's sidebar, its resizer, the help column and side panels: never on a phone.
  for (const sel of [".rail", ".rail-resizer", ".show-rail", ".section-pills", "aside.help-pane"])
    for (const el of document.querySelectorAll(sel)) if (shown(el)) out.push("desktop part shown: " + sel)
  // A side panel is drawn only in its sheet, on top of the page (ADR 0087), never as a column in the pane.
  for (const el of document.querySelectorAll(".pane-rail"))
    if (shown(el) && !el.closest("dialog:modal")) out.push("a side column is drawn: " + name(el))
  const panes = [...document.querySelectorAll(".pane-slot")].filter(shown)
  if (panes.length > 1) out.push(panes.length + " panes side by side")
  // Buttons a thumb can hit: 44 px each way (inline links in prose are not buttons).
  for (const el of document.querySelectorAll("button, [role=button], a.btn, [role=tab], [role=menuitem], select, summary")) {
    if (!shown(el) || el.closest("[aria-hidden=true], .sr-only, .reply")) continue
    const r = el.getBoundingClientRect()
    if (r.bottom < 0 || r.top > H) continue
    if (r.height < 43.5 || r.width < 43.5) out.push("too small to tap (" + Math.round(r.width) + "x" + Math.round(r.height) + "): " + name(el))
    // A label squeezed until its words break letter by letter.
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 20
    if ((el.textContent || "").trim().length > 2 && r.height > lh * 3.2 && r.width < 80) out.push("label squashed (" + Math.round(r.width) + "x" + Math.round(r.height) + "): " + name(el))
  }
  // Owner, 9 Dec (ADR 0087): a text box under 16 px makes iOS Safari zoom in when it is tapped.
  for (const el of document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=hidden]), textarea, select, [contenteditable=true]")) {
    if (!shown(el)) continue
    const fs = parseFloat(getComputedStyle(el).fontSize)
    if (fs < 15.9) out.push("a text box under 16 px (" + fs + "): " + name(el))
  }
  // Everything that opens is in the top layer, placed against the screen, never inside the page.
  for (const el of document.querySelectorAll(".phone-sheet-dialog[open]"))
    if (!el.matches(":modal")) out.push("a sheet not in the top layer: " + name(el))
  // The safe areas: the tab bar clear of the home indicator, the page clear of the notch.
  const tabs = document.querySelector(".phone-tabs")
  const inset = Number(getComputedStyle(root).getPropertyValue("--test-inset") || 0)
  if (tabs && shown(tabs) && inset) {
    const pad = parseFloat(getComputedStyle(tabs).paddingBottom)
    if (pad < inset) out.push("the tab bar sits on the home indicator: " + pad)
  }
  return [...new Set(out)]
})()`

describe.skipIf(!browserPath)("the phone layout in a browser (O55)", () => {
  let vite: { close: () => Promise<void>; url: string } | undefined
  let browser: ChildProcess | undefined
  let profile = ""
  let cdp: Cdp

  beforeAll(async () => {
    const { createServer } = await import("vite")
    const server = await createServer({
      configFile: path.join(web, "vite.config.ts"),
      root: web,
      logLevel: "silent",
      // The demo page's dependencies found from it before the browser opens, not discovered as each screen loads.
      optimizeDeps: { entries: ["screens.html"] },
      server: { host: "127.0.0.1", port: 9800 + Math.floor(Math.random() * 150), strictPort: false },
    })
    await server.listen()
    vite = { close: () => server.close(), url: server.resolvedUrls?.local[0] ?? "" }
    profile = fs.mkdtempSync(path.join(os.tmpdir(), "codeh-phone-"))
    const port = 9400 + Math.floor(Math.random() * 400)
    browser = spawn(
      browserPath!,
      ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "about:blank"],
      { stdio: "ignore", detached: process.platform !== "win32" },
    )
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
      const m = JSON.parse(String(e.data)) as { id?: number; result?: unknown; error?: { message: string } }
      const w = m.id ? waiting.get(m.id) : undefined
      if (!w) return
      waiting.delete(m.id!)
      if (m.error) w.no(new Error(m.error.message))
      else w.ok(m.result)
    }
    // A call the browser never answers (a page stuck in a loop) fails in 20 seconds with its name, not at the time limit.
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
    await cdp("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 })
  }, 120_000)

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
  const size = async (w: number, h: number) => {
    await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: true })
    await sleep(350)
  }
  const open = async (view: string, theme: "light" | "dark", w: number, h: number) => {
    // A blank page first, so nothing the last screen left running holds this one up.
    await cdp("Page.navigate", { url: "about:blank" })
    await sleep(200)
    await size(w, h)
    await cdp("Page.navigate", { url: `${vite!.url}screens.html?view=${view}&theme=${theme}&n=${Math.random()}` })
    // Up to a minute: the first page from a cold dev server is compiled as it loads.
    for (let i = 0; i < 240; i++) {
      await sleep(250)
      // Ready, and the page's parts loaded (a lazy page says Loading… until it is).
      if (
        (await value<string | undefined>("document.body && document.body.dataset.ready")) === "1" &&
        !(await value<boolean>('(document.querySelector("main")?.textContent ?? "").includes("Loading…")'))
      )
        return sleep(300)
    }
    throw new Error(`${view} did not finish loading`)
  }
  const clickNow = (selector: string, text?: string) =>
    value<boolean>(
      `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => ${text ? `e.textContent.includes(${JSON.stringify(text)})` : "true"}); if (!el) return false; el.click(); return true })()`,
    )
  // CODEH_PHONE_SHOTS=<folder> keeps a picture of each screen at 390x844, to look at by eye.
  const shoot = async (name: string) => {
    const dir = process.env.CODEH_PHONE_SHOTS
    if (!dir) return
    await sleep(400)
    const shot = await cdp<{ data: string }>("Page.captureScreenshot", { format: "png" })
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(shot.data, "base64"))
  }
  /** Waits for the button (a page loads its parts as it needs them), then clicks it; fails if it never comes. */
  const click = async (selector: string, text?: string) => {
    for (let i = 0; i < 60; i++) {
      if (await clickNow(selector, text)) return sleep(500)
      await sleep(250)
    }
    throw new Error(`nothing to click: ${selector} ${text ?? ""}`)
  }
  /** Every size, upright and on its side, with what is wrong at each. */
  const everySize = async (holds?: string) => {
    const found: string[] = []
    for (const [w, h] of SIZES)
      for (const [x, y] of [
        [w, h],
        [h, w],
      ] as const) {
        await size(x, y)
        await sleep(150)
        for (const p of await value<string[]>(PROBE)) found.push(`${x}x${y}: ${p}`)
        if (holds && !(await value<boolean>(holds))) found.push(`${x}x${y}: not as it should be: ${holds}`)
      }
    return found
  }

  const SCREENS: { view: string; label: string; then?: () => Promise<void>; holds?: string }[] = [
    // Owner, 13 Dec: hiding the column labels once emptied the list; a row can be seen and touched at every size.
    { view: "approvals", label: "the requests waiting", holds: `(() => { const rows = [...document.querySelectorAll(".board-row")].filter((r) => { const b = r.getBoundingClientRect(); const at = document.elementFromPoint(b.left + b.width / 2, b.top + 12); return b.height > 40 && b.top >= 0 && b.top + 12 <= innerHeight && at && r.contains(at) }); return rows.length >= 1 })()` },
    { view: "approvals", label: "a request opened", then: async () => void (await click(".board-row")) },
    { view: "sessions", label: "the session list" },
    { view: "workspace", label: "a session, chosen in two panes on a computer" },
    {
      view: "workspace-one",
      label: "a session with Changes open",
      then: async () => {
        await click(".phone-panels-btn")
        await click("dialog .pane-tool", "Changes")
      },
      // Changes is a sheet up from the foot, in the top layer, over the transcript, the full width of the screen.
      holds: `(() => { const r = document.querySelector("dialog:modal .pane-rail"); if (!r) return false; const d = r.closest("dialog").getBoundingClientRect(); return Math.abs(d.bottom - innerHeight) < 2 && d.width >= innerWidth - 2 && d.height > 100 })()`,
    },
    { view: "more", label: "More" },
    { view: "policy", label: "a page for a computer" },
    { view: "dashboard", label: "the dashboard" },
    { view: "usage", label: "usage" },
  ]

  for (const theme of ["light", "dark"] as const)
    for (const s of SCREENS)
      it(`${s.label}, ${theme}${theme === "light" ? " and high contrast" : ""}: one column, nothing sideways, big targets`, async () => {
        await open(s.view, theme, 390, 844)
        await s.then?.()
        await shoot(`${s.view}-${s.label.replace(/[^a-z0-9]+/gi, "-")}-${theme}`)
        const found = await everySize(s.holds)
        if (theme === "light") {
          await cdp("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] })
          found.push(...(await everySize(s.holds)).map((f) => `forced colours, ${f}`))
          await cdp("Emulation.setEmulatedMedia", { features: [] })
        }
        expect(found).toEqual([])
      }, 120_000)

  /**
   * Owner, 9 Dec (ADR 0087): "on a phone, nothing that opens changes the layout underneath". The transcript's box as it
   * is, so opening something can be checked against it.
   */
  const transcriptBox = `(() => { const t = document.querySelector(".pane-transcript"); if (!t) return null; const r = t.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(",") })()`
  /** What is wrong with the sheet that is open: not in the top layer, or not placed against the screen. */
  const SHEET = String.raw`(() => {
    const out = []
    const open = [...document.querySelectorAll("dialog[open]")]
    if (!open.length) return ["nothing opened as a sheet"]
    const d = open.at(-1)
    if (!d.matches(":modal")) out.push("the sheet is not in the top layer")
    const r = d.getBoundingClientRect()
    const W = innerWidth, H = innerHeight
    if (r.left < -1 || r.right > W + 1) out.push("the sheet runs off the side: " + Math.round(r.left) + " to " + Math.round(r.right))
    if (Math.abs(r.width - W) > 2) out.push("the sheet is not the screen's width: " + Math.round(r.width) + " of " + W)
    if (Math.abs(r.bottom - H) > 2) out.push("the sheet does not sit on the foot of the screen: its bottom is " + Math.round(r.bottom) + " of " + H)
    if (d.classList.contains("phone-sheet-full") && Math.abs(r.top) > 2) out.push("the full sheet does not start at the top: " + Math.round(r.top))
    if (r.height < 40) out.push("the sheet is " + Math.round(r.height) + " px tall")
    return out
  })()`
  const OPENERS: { label: string; open: () => Promise<unknown> }[] = [
    { label: "Panels", open: () => click(".phone-panels-btn") },
    {
      label: "a side panel (Changes)",
      open: async () => {
        await click(".phone-panels-btn")
        await click("dialog .pane-tool", "Changes")
      },
    },
    {
      label: "a file opened in the viewer",
      open: async () => {
        await click(".phone-panels-btn")
        await click("dialog .pane-tool", "Files")
        await click("dialog [role=treeitem] button", "README.md")
      },
    },
    { label: "the session's menu", open: () => click(".pane-title") },
    { label: "the + menu", open: () => click("button[aria-label^='Add files, a folder']") },
    {
      label: "prompt search (Ctrl+R)",
      open: async () => {
        await value(`(() => { const t = document.querySelector("textarea.composer-input"); t.focus(); t.dispatchEvent(new KeyboardEvent("keydown", { key: "r", ctrlKey: true, bubbles: true })); return true })()`)
        await sleep(500)
      },
    },
    // Owner, 12 Dec: in a session on a phone the deck draws nothing; its kill switch is in Panels.
    { label: "the kill switch's confirmation", open: async () => {
        await click(".phone-panels-btn")
        await click(".phone-panels-kill")
      } },
  ]
  for (const theme of ["light", "dark"] as const)
    for (const o of OPENERS)
      it(`${o.label}, ${theme}: opens on top of the page, against the screen, and leaves the transcript as it was`, async () => {
        const found: string[] = []
        for (const [w, h] of SIZES)
          for (const [x, y] of [
            [w, h],
            [h, w],
          ] as const) {
            await open("workspace-one", theme, x, y)
            const before = await value<string | null>(transcriptBox)
            await o.open()
            await sleep(400)
            const at = `${x}x${y}`
            const after = await value<string | null>(transcriptBox)
            if (before !== after) found.push(`${at}: the transcript changed from ${before} to ${after}`)
            for (const p of await value<string[]>(SHEET)) found.push(`${at}: ${p}`)
            for (const p of await value<string[]>(PROBE)) found.push(`${at}: ${p}`)
            if (theme === "light" && x === 390) {
              await cdp("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] })
              for (const p of await value<string[]>(SHEET)) found.push(`forced colours, ${at}: ${p}`)
              for (const p of await value<string[]>(PROBE)) found.push(`forced colours, ${at}: ${p}`)
              await cdp("Emulation.setEmulatedMedia", { features: [] })
            }
            if (x === 390 && y === 844) await shoot(`open-${o.label.replace(/[^a-z0-9]+/gi, "-")}-${theme}`)
          }
        expect(found).toEqual([])
      }, 300_000)

  // Owner, 12 Dec: the canvas and the prompt box first; the bar along the top "could be shrunk down a whole lot more", and
  // the controls under the prompt box took about a quarter of the screen.
  it("gives a session's transcript most of the screen: a slim bar on top, one row under the prompt box", async () => {
    await open("workspace-one", "light", 390, 844)
    const m = await value<{ head: number; sub: string; bar: number; transcript: number; request: number }>(`(() => {
      const h = document.querySelector(".pane-head").getBoundingClientRect().height
      const sub = document.querySelector(".pane-head .pane-sub")
      const bar = document.querySelector(".phone-session-bar")
      const t = document.querySelector(".pane-transcript").getBoundingClientRect().height
      const q = document.querySelector(".pane footer .session-request")
      return { head: Math.round(h), sub: sub ? getComputedStyle(sub).display : "none", bar: bar ? Math.round(bar.getBoundingClientRect().height) : -1, transcript: Math.round(t), request: q ? Math.round(q.getBoundingClientRect().height) : 0 }
    })()`)
    expect(m.head).toBeLessThanOrEqual(48)
    // Nothing above the session's own bar: it starts at the top of the frame.
    expect(await value<number>(`Math.round(document.querySelector(".pane-head").getBoundingClientRect().top)`)).toBeLessThanOrEqual(2)
    expect(m.sub).toBe("none")
    expect(m.bar).toBeGreaterThan(0)
    expect(m.bar).toBeLessThanOrEqual(56)
    // The prompt box and the row under it are on screen, a request waiting or not.
    expect(await value<boolean>(`(() => { const b = document.querySelector(".phone-session-bar").getBoundingClientRect(); const c = document.querySelector("textarea.composer-input").getBoundingClientRect(); return b.bottom <= innerHeight + 1 && c.top >= 0 && c.bottom <= innerHeight })()`)).toBe(true)
    // A request waiting keeps its room (never folded), inside the foot's half of the screen; the transcript keeps the rest.
    expect(m.transcript).toBeGreaterThanOrEqual(844 / 3)
  }, 60_000)

  // R-496 (owner FI-149): "I want the codehouse app to show me what's going on in this session as a priority". With the
  // programme session's HQ panel open over 80 worker runs, the session's own text keeps most of its place, the list
  // scrolls within itself, and Close stays where it can be pressed; on a phone and on the desktop.
  it("keeps the programme session's text on screen with its HQ panel open", async () => {
    for (const [w, h, mobile] of [
      [390, 844, true],
      [1440, 900, false],
    ] as const) {
      await open("hq-programme", "light", w, h)
      if (!mobile) {
        await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false })
        await sleep(500)
      }
      // With the panel closed first: the founder's case. Its button alone took the text's row before, leaving it none.
      const closed = await value<number>(`Math.round(document.querySelector(".pane-transcript").getBoundingClientRect().height)`)
      expect(closed, `${w} px, panel closed: transcript ${closed}`).toBeGreaterThanOrEqual(h / 3)
      await click("button", "HQ-managed sessions (80)")
      const m = await value<{ transcript: number; list: number; listScrolls: boolean; closeOnScreen: boolean }>(`(() => {
        const t = document.querySelector(".pane-transcript").getBoundingClientRect().height
        const l = document.querySelector("[data-hq-list]")
        const c = [...document.querySelectorAll(".hq-panel button")].find((b) => b.textContent.trim() === "Close").getBoundingClientRect()
        return { transcript: Math.round(t), list: Math.round(l.getBoundingClientRect().height), listScrolls: l.scrollHeight > l.clientHeight, closeOnScreen: c.top >= 0 && c.bottom <= innerHeight }
      })()`)
      expect(m.list, `${w} px`).toBeLessThanOrEqual(Math.ceil(h * 0.35) + 1)
      expect(m.listScrolls, `${w} px`).toBe(true)
      expect(m.closeOnScreen, `${w} px`).toBe(true)
      // The session's own text keeps a real share of the pane: a quarter of the screen at least.
      expect(m.transcript, `${w} px: transcript ${m.transcript}`).toBeGreaterThanOrEqual(h / 4)
    }
  }, 120_000)

  // R-479, REV-047 H1 (QA-006): the second press of Stop lands where the first did. jsdom cannot lay out a page, so this
  // presses Stop for real on a session working with four background tasks, at a small phone, a large phone and the
  // desktop, and checks the armed Stop still covers all of where Stop was and Also stop does not reach into it.
  it("keeps Stop where the second press goes when it is armed, on a phone and on the desktop", async () => {
    type Rect = { x: number; y: number; w: number; h: number }
    const rectOf = (label: string) =>
      value<Rect | null>(`(() => {
        const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === ${JSON.stringify(label)} && getComputedStyle(x).visibility !== "hidden" && x.offsetParent)
        if (!b) return null
        const r = b.getBoundingClientRect()
        return { x: r.x, y: r.y, w: r.width, h: r.height }
      })()`)
    for (const [w, h, mobile] of [
      [320, 700, true],
      [390, 844, true],
      [1440, 900, false],
    ] as const) {
      await open("stop-armed", "light", w, h)
      if (!mobile) {
        await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false })
        await sleep(500)
      }
      let before: Rect | null = null
      for (let i = 0; i < 40 && !before; i++) {
        before = await rectOf("Stop")
        if (!before) await sleep(250)
      }
      expect(before, `${w} px: Stop`).not.toBeNull()
      const at = { x: before!.x + before!.w / 2, y: before!.y + before!.h / 2 }
      await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", clickCount: 1 })
      await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", clickCount: 1 })
      await sleep(300)
      const armed = await rectOf("Press again to stop")
      const also = await rectOf("Also stop 4 background tasks")
      expect(armed, `${w} px: the armed Stop`).not.toBeNull()
      // Covers where Stop was, to half a pixel, so a second press there lands on it.
      expect(armed!.x <= before!.x + 0.5 && armed!.y <= before!.y + 0.5 && armed!.x + armed!.w >= before!.x + before!.w - 0.5 && armed!.y + armed!.h >= before!.y + before!.h - 0.5, `${w} px: ${JSON.stringify(before)} -> ${JSON.stringify(armed)}`).toBe(true)
      if (also)
        expect(also.x < before!.x + before!.w - 0.5 && before!.x < also.x + also.w - 0.5 && also.y < before!.y + before!.h - 0.5 && before!.y < also.y + also.h - 0.5, `${w} px: Also stop ${JSON.stringify(also)}`).toBe(false)
    }
  }, 120_000)

  it("keeps the tab bar off the home indicator", async () => {
    await open("approvals", "light", 390, 844)
    // A stand-in for the home indicator's inset: what env(safe-area-inset-bottom) gives on an iPhone.
    await value(`(() => { document.documentElement.style.setProperty("--safe-bottom", "34px"); document.documentElement.style.setProperty("--test-inset", "34"); return true })()`)
    expect(await value<string[]>(PROBE)).toEqual([])
    const pad = await value<number>(`parseFloat(getComputedStyle(document.querySelector(".phone-tabs")).paddingBottom)`)
    expect(pad).toBeGreaterThanOrEqual(34)
  }, 60_000)

  it("leaves a computer's window as it was: the sidebar, no tab bar", async () => {
    await open("approvals", "light", 1280, 800)
    await cdp("Emulation.setTouchEmulationEnabled", { enabled: false })
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
    await sleep(400)
    expect(
      await value<{ layout: string | null; rail: boolean; tabs: boolean }>(
        `({ layout: document.documentElement.dataset.layout ?? null, rail: !!document.querySelector(".rail"), tabs: !!document.querySelector(".phone-tabs") })`,
      ),
    ).toEqual({ layout: null, rail: true, tabs: false })
    await cdp("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 })
  }, 60_000)
})
