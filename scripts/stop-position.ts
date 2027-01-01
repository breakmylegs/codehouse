// REV-047 H1 (QA-006): a real-browser check that arming Stop moves nothing where the second press goes. jsdom cannot lay
// out a page, so this opens apps/web/screens.html?view=stop-armed (a session working with four background tasks, sample
// data, no Host) in Edge without a window, at 320 px, 390 px and the desktop's width. At each it measures Stop, presses
// it once, measures again, and checks that the armed Stop still covers all of where Stop was (a second press there
// lands on Stop), and that Also stop does not reach into it.
//
// Usage: start the web dev server first (npx vite --port 5199 in apps/web), then
//   node node_modules/tsx/dist/cli.mjs scripts/stop-position.ts [http://localhost:5199]
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const base = process.argv[2] ?? "http://localhost:5199"
const edge = ["ProgramFiles(x86)", "ProgramFiles"]
  .map((v) => path.join(process.env[v] ?? "", "Microsoft", "Edge", "Application", "msedge.exe"))
  .find((p) => fs.existsSync(p))
if (!edge) throw new Error("Microsoft Edge was not found.")

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const port = 9300 + Math.floor(Math.random() * 500)
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "codeh-stop-"))
const browser = spawn(edge, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "about:blank"])

type Rect = { x: number; y: number; w: number; h: number }
const covers = (outer: Rect, inner: Rect) =>
  outer.x <= inner.x + 0.5 && outer.y <= inner.y + 0.5 && outer.x + outer.w >= inner.x + inner.w - 0.5 && outer.y + outer.h >= inner.y + inner.h - 0.5
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5

// In the page: the rectangle of the first visible button whose text is one of `names`, or null.
const rectOf = (names: string[]) => `(() => {
  const names = ${JSON.stringify(names)}
  const b = [...document.querySelectorAll("button")].find((x) => names.includes(x.textContent.trim()) && getComputedStyle(x).visibility !== "hidden" && x.offsetParent)
  if (!b) return null
  const r = b.getBoundingClientRect()
  return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height })
})()`

const problems: string[] = []
try {
  let pageWs: string | undefined
  for (let i = 0; i < 60 && !pageWs; i++) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as Array<{ type: string; webSocketDebuggerUrl: string }>
      pageWs = list.find((t) => t.type === "page")?.webSocketDebuggerUrl
    } catch {
      // not up yet
    }
    if (!pageWs) await sleep(250)
  }
  if (!pageWs) throw new Error("Edge did not start its DevTools endpoint.")
  const ws = new WebSocket(pageWs)
  await new Promise((r, j) => {
    ws.onopen = r
    ws.onerror = j
  })
  let next = 1
  const waiting = new Map<number, (v: unknown) => void>()
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data)) as { id?: number; result?: unknown }
    if (m.id && waiting.has(m.id)) {
      waiting.get(m.id)?.(m.result)
      waiting.delete(m.id)
    }
  }
  const send = <T>(method: string, params: Record<string, unknown> = {}) =>
    new Promise<T>((resolve) => {
      const id = next++
      waiting.set(id, resolve as (v: unknown) => void)
      ws.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async <T>(expression: string): Promise<T | undefined> =>
    (await send<{ result: { value?: T } }>("Runtime.evaluate", { expression, returnByValue: true })).result.value
  const waitFor = async (expression: string, what: string) => {
    for (let i = 0; i < 80; i++) {
      if (await evaluate<boolean>(expression)) return
      await sleep(250)
    }
    throw new Error(`${what} did not appear`)
  }

  await send("Page.enable")
  for (const width of [320, 390, 1440]) {
    const mobile = width < 600
    await send("Emulation.setDeviceMetricsOverride", { width, height: mobile ? 760 : 900, deviceScaleFactor: 1, mobile })
    await send("Page.navigate", { url: `${base}/screens.html?view=stop-armed&theme=light&w=${width}` })
    await waitFor("document.body.dataset.ready === '1'", `${width} px: the page`)
    await waitFor(`${rectOf(["Stop"])} !== null`, `${width} px: Stop`)
    const before = JSON.parse((await evaluate<string>(rectOf(["Stop"])))!) as Rect
    // Pressed where a person would: the middle of Stop.
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: before.x + before.w / 2, y: before.y + before.h / 2, button: "left", clickCount: 1 })
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: before.x + before.w / 2, y: before.y + before.h / 2, button: "left", clickCount: 1 })
    await waitFor(`${rectOf(["Press again to stop"])} !== null`, `${width} px: the armed Stop`)
    const armed = JSON.parse((await evaluate<string>(rectOf(["Press again to stop"])))!) as Rect
    const alsoRaw = await evaluate<string>(rectOf(["Also stop 4 background tasks"]))
    const also = alsoRaw ? (JSON.parse(alsoRaw) as Rect) : undefined
    const ok = covers(armed, before) && !(also && overlaps(also, before))
    console.log(`${width} px: Stop ${JSON.stringify(before)} -> armed ${JSON.stringify(armed)}; Also stop ${also ? JSON.stringify(also) : "not shown"}: ${ok ? "ok" : "MOVED"}`)
    if (!covers(armed, before)) problems.push(`${width} px: the armed Stop does not cover where Stop was`)
    if (also && overlaps(also, before)) problems.push(`${width} px: Also stop reaches into where Stop was`)
  }
} catch (e) {
  problems.push((e as Error).message)
} finally {
  if (browser.pid) spawnSync("taskkill", ["/pid", String(browser.pid), "/T", "/F"], { stdio: "ignore" })
  else browser.kill()
  for (let i = 0; i < 20; i++) {
    try {
      fs.rmSync(profile, { recursive: true, force: true })
      break
    } catch {
      await sleep(500)
    }
  }
}
if (problems.length) {
  console.error(`[stop-position] ${problems.join("; ")}`)
  process.exit(1)
}
console.log("[stop-position] Stop stays where the second press goes at every width")
