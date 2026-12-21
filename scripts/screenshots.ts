// Saves the README pictures into docs/images: opens each view of apps/web/screens.html (realistic sample data, no
// Host) in Edge without a window, through the DevTools protocol, and captures it at 1440 x 900.
//
// Usage: start the web dev server first (the gatehouse-web-demo launch entry, or npx vite in apps/web), then
//   node node_modules/tsx/dist/cli.mjs scripts/screenshots.ts [http://localhost:5199] [board.png,guide.png]
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const base = process.argv[2] ?? "http://localhost:5199"
const out = path.join(root, "docs", "images")
const edge = ["ProgramFiles(x86)", "ProgramFiles"]
  .map((v) => path.join(process.env[v] ?? "", "Microsoft", "Edge", "Application", "msedge.exe"))
  .find((p) => fs.existsSync(p))
if (!edge) throw new Error("Microsoft Edge was not found.")

// The chat pages last: the sidebar keeps the mode of the page before it.
const SHOTS = [
  { file: "workspace-one.png", view: "workspace-one", theme: "light" },
  { file: "workspace.png", view: "workspace", theme: "dark" },
  { file: "working.png", view: "working", theme: "light" },
  { file: "home.png", view: "home", theme: "light" },
  { file: "approvals.png", view: "approvals", theme: "light" },
  { file: "approvals-dark.png", view: "approvals", theme: "dark" },
  { file: "dashboard.png", view: "dashboard", theme: "light" },
  { file: "sessions.png", view: "sessions", theme: "light" },
  { file: "policy.png", view: "policy", theme: "light" },
  { file: "usage.png", view: "usage", theme: "light" },
  { file: "audit.png", view: "audit", theme: "light" },
  { file: "doctor.png", view: "doctor", theme: "light" },
  { file: "mcp.png", view: "mcp", theme: "light" },
  { file: "marketplace.png", view: "marketplace", theme: "light" },
  { file: "settings.png", view: "settings", theme: "light" },
  { file: "update.png", view: "update", theme: "light" },
  // Documentation round, 21 Dec: the pages that had no picture yet.
  { file: "board.png", view: "board", theme: "light" },
  { file: "guide.png", view: "guide", theme: "light" },
  { file: "prompts.png", view: "prompts", theme: "light" },
  { file: "devices.png", view: "devices", theme: "light" },
  { file: "approver.png", view: "approver", theme: "light" },
  { file: "projects.png", view: "projects", theme: "light" },
  { file: "memory.png", view: "memory", theme: "light" },
  { file: "chat.png", view: "chat", theme: "light" },
]

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const port = 9300 + Math.floor(Math.random() * 500)
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "codeh-shots-"))
const browser = spawn(edge, [
  "--headless=new",
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  "--no-first-run",
  "--hide-scrollbars",
  "--window-size=1440,900",
  "about:blank",
])

/**
 * Ends Edge and every process it started, then deletes its profile. Killing only the first process left the others
 * running and holding the folder, so each run leaked a profile of up to 900 MB in %TEMP% (owner, 1 Nov).
 */
async function closeEdge(): Promise<void> {
  if (browser.pid)
    spawnSync("taskkill", ["/pid", String(browser.pid), "/T", "/F"], { stdio: "ignore" })
  else browser.kill()
  for (let i = 0; i < 20; i++) {
    try {
      fs.rmSync(profile, { recursive: true, force: true })
      return
    } catch {
      await sleep(500)
    }
  }
  console.warn(`[screenshots] could not remove ${profile}; delete it by hand`)
}

try {
  let pageWs: string | undefined
  for (let i = 0; i < 60 && !pageWs; i++) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as Array<{
        type: string
        webSocketDebuggerUrl: string
      }>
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
    const m = JSON.parse(String(e.data)) as {
      id?: number
      result?: unknown
      error?: { message: string }
    }
    if (m.id && waiting.has(m.id)) {
      waiting.get(m.id)?.(m.error ? Promise.reject(new Error(m.error.message)) : m.result)
      waiting.delete(m.id)
    }
  }
  const send = <T>(method: string, params: Record<string, unknown> = {}) =>
    new Promise<T>((resolve) => {
      const id = next++
      waiting.set(id, resolve as (v: unknown) => void)
      ws.send(JSON.stringify({ id, method, params }))
    })

  await send("Page.enable")
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  })
  fs.mkdirSync(out, { recursive: true })
  // An optional list of file names (board.png,guide.png) retakes only those.
  const only = process.argv[3]?.split(",")
  for (const s of SHOTS.filter((x) => !only || only.includes(x.file))) {
    // A view that does not say it is ready is loaded once more: the same page twice in a row sometimes kept the old one.
    let ready = false
    for (let attempt = 0; attempt < 2 && !ready; attempt++) {
      await send("Page.navigate", { url: `${base}/screens.html?view=${s.view}&theme=${s.theme}&n=${attempt}` })
      for (let i = 0; i < 80 && !ready; i++) {
        await sleep(250)
        const r = await send<{ result: { value?: string } }>("Runtime.evaluate", {
          expression: "document.body.dataset.ready",
          returnByValue: true,
        })
        ready = r.result.value === "1"
      }
    }
    if (!ready) throw new Error(`${s.view} did not finish loading`)
    // A page loaded on its own (the workspace, say) first says Loading...: wait until it is drawn and the fonts are in.
    for (let i = 0; i < 80; i++) {
      const r = await send<{ result: { value?: boolean } }>("Runtime.evaluate", {
        expression: "!/Loading\\.\\.\\.|Loading…|Working it out|Reading the/.test(document.body.innerText) && document.fonts.status === 'loaded'",
        returnByValue: true,
      })
      if (r.result.value) break
      await sleep(250)
    }
    // Let the pictures settle, and any opening animation finish.
    await sleep(900)
    const shot = await send<{ data: string }>("Page.captureScreenshot", { format: "png" })
    fs.writeFileSync(path.join(out, s.file), Buffer.from(shot.data, "base64"))
    console.log(`[screenshots] ${s.file}`)
  }
  ws.close()
} finally {
  await closeEdge()
}
