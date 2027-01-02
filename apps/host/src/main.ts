/**
 * Starts Gatehouse: the Approver, the policy, the audit log and the Host server for the desktop UI.
 * Prints one JSON line with the address to open. The address carries the per-launch token in its fragment,
 * which a browser never sends to any server, and the UI keeps it only for this launch.
 */
import { AwakeWatch } from "./awake.js"
import path from "node:path"
import { createInterface } from "node:readline"
import { attentionDetail } from "./notify-mac.js"
import { redact } from "@gatehouse/policy"
import { offerNotice } from "./about-session.js"
import { generateToken } from "./approver-process.js"
import { gatehouseDataDir } from "@gatehouse/shared/node"
import { createHost, REPO_ROOT } from "./bootstrap.js"
import { fileLog } from "./host-log.js"
import { waitForPort } from "./port-wait.js"
import { ALREADY_RUNNING_EXIT, processAlive, startedBy, takeInstanceLock } from "./instance-lock.js"
import { applyStagedMove, STAGE_DIR } from "./move/move-service.js"
import fs from "node:fs"
import { HostServer } from "./server.js"
import { hqRelay } from "./hq-relay-file.js"

const env = process.env
// E-098: started as the rehearsal of an upgrade: nothing is started, the steps are checked, and the process ends.
if (env.GATEHOUSE_REHEARSE === "1") {
  const { rehearseAndReport } = await import("./rehearse-run.js")
  process.exit(await rehearseAndReport(env))
}
const logFile = fileLog(path.join(gatehouseDataDir(env), "host.log"))
const log = (line: string) => {
  process.stderr.write(`[host] ${line}\n`)
  logFile.write(line)
}

// Owner, 15 Dec: one Codehouse at a time. A second Host, however it was started, waits for the first to go (a restart or
// an update closes it within seconds) and otherwise stops before it starts anything, with its own exit code, which the
// window takes as "already running" rather than a crash to restart. Who started each Host is logged, to find the cause.
void startedBy(process.ppid).then((by) => log(`starting (process ${process.pid}, started by ${by})`))
const hostPort = Number(env.GATEHOUSE_HOST_PORT ?? 47820)
const instance = await takeInstanceLock(gatehouseDataDir(env), {
  pid: process.pid,
  alive: processAlive,
  portTaken: async () => hostPort !== 0 && !(await waitForPort(hostPort, 0)),
})
if (!instance.ok) {
  log(`another Codehouse is running (process ${instance.holder.pid}, since ${instance.holder.startedAt}), so this one stops`)
  process.stdout.write(JSON.stringify({ event: "already-running", pid: instance.holder.pid }) + "\n")
  process.exit(ALREADY_RUNNING_EXIT)
}
process.on("exit", () => instance.release())

// ADR 0089: a move from another computer, applied on its desktop, is put in place now, before anything is read.
{
  const data = gatehouseDataDir(env)
  const readRulesPath = (file: string) => {
    try {
      return (JSON.parse(fs.readFileSync(file, "utf8")) as { rulesPath?: unknown }).rulesPath
    } catch {
      return undefined
    }
  }
  const staged = readRulesPath(path.join(data, STAGE_DIR, "data", "config.json"))
  const rulesPath = env.GATEHOUSE_RULES_PATH ?? (typeof staged === "string" ? staged : undefined) ?? (readRulesPath(path.join(data, "config.json")) as string | undefined) ?? path.join(REPO_ROOT, "policy", "rules.yaml")
  const rules = path.dirname(rulesPath)
  try {
    applyStagedMove({ data, rules, overlay: env.GATEHOUSE_OVERLAY_DIR ?? path.join(rules, "projects"), packs: path.join(data, "rule-packs") }, log)
  } catch (e) {
    log(`move: the staged move could not be put in place: ${(e as Error).message}`)
  }
}

// The start-up picture shows these steps as they happen. This first one means the Host's own code has loaded.
const progress = (text: string) =>
  process.stdout.write(JSON.stringify({ event: "progress", text }) + "\n")
progress("Setting up")
const host = createHost({
  log,
  onHealthChanged: () => server.announceHealth(),
  onProgress: progress,
  keepOpenSessions: true,
  limitResources: true,
})
logFile.setTerms(() => host.config.redactTerms)
const token = generateToken()
// The window app shows a Windows notification from this line, so it works even while the page is hidden in the
// tray or minimised. The line carries no detail: what the request is stays inside the app. Mac fork (owner, 25 Nov):
// on a Mac it also carries the request's id, kind and risk band (notify-mac.ts), for the notification's Deny and
// Allow once, and "settled" takes a decided request's notification away.
const mac = process.platform === "darwin"
// O34: a chat's offer to its code session is the one request whose line says what it is (who offers it, to whom, its
// first line and why), redacted, so the tray and the Mac's notice can be judged from; it is still decided on the desktop.
host.app.broker.on("created", (view) => {
  const chat = host.app.manager.get(view.request.sessionId)
  const offered = offerNotice(view.request.toolName, view.request.input, chat ? { title: chat.info().title, about: chat.restartOptions().about } : undefined)
  // ADR 0086: so is a use of a secrets file under a secret exception: the exception and the files, redacted.
  const secretLine = view.request.verdict.ruleId === "secret-exception" ? view.request.verdict.reason.slice(0, 190) : undefined
  const summary = offered || secretLine ? redact((offered ?? secretLine)!, { terms: host.config.redactTerms }) : undefined
  process.stdout.write(JSON.stringify({ event: "attention", ...(mac ? attentionDetail(view) : {}), ...(summary ? { summary } : {}) }) + "\n")
})
if (mac) host.app.broker.on("resolved", ({ id }) => process.stdout.write(JSON.stringify({ event: "settled", id }) + "\n"))
// Keep the computer awake while a session works (owner, 4 Nov): the window app asks Windows not to sleep while this
// says on. Checked again each minute, so turning the setting off lets go without waiting for a session to change.
// Mac fork (owner, 25 Nov): not while the battery is low, so an unattended run does not drain it (power.ts).
// Owner, 25 Dec: and the screen kept on, so it does not lock, unless keepScreenOn is false. "screen" comes after "on",
// so a window app from before reads the line as it did.
const awake = new AwakeWatch(
  () => host.config.keepAwake !== false && !host.power.low,
  (on, screen) => process.stdout.write(JSON.stringify({ event: "awake", on, screen }) + "\n"),
  () => host.config.keepScreenOn !== false,
)
host.app.manager.on("session", (info) => awake.note(info))
setInterval(() => awake.check(), 60_000).unref()
// Restart now, after a setting that needs it. Only the window app can do it; the console launcher cannot.
if (env.GATEHOUSE_CAN_RESTART === "1")
  host.app.restart = () => process.stdout.write(JSON.stringify({ event: "restart" }) + "\n")
// Switching versions: the window app starts Codehouse-Update.exe with the plan, then closes Codehouse.
host.updates.on("apply", ({ updater, plan }) => {
  process.stdout.write(JSON.stringify({ event: "apply-update", updater, plan }) + "\n")
})
// N38 (Everworld FI-208): on a node Everworld manages, the HQ relay's own token, new at each start, for /node/v1/ only.
const relay = hqRelay(gatehouseDataDir(env), host.hqStream.epoch)
const server = new HostServer({
  app: host.app,
  token,
  port: Number(env.GATEHOUSE_HOST_PORT ?? 47820),
  staticDir: env.GATEHOUSE_UI_DIR ?? path.join(REPO_ROOT, "apps", "web", "dist"),
  ...(relay ? { hqStream: host.hqStream, hqInbox: host.hqInbox, nodeToken: relay.token } : {}),
})

let stopping = false
async function stop(code: number): Promise<void> {
  if (stopping) return
  stopping = true
  log("stopping")
  relay?.remove()
  await server.close().catch(() => undefined)
  await host.stop().catch(() => undefined)
  process.exit(code)
}
// scripts/start.ps1 asks for a clean stop by closing our input, which is the one signal that works the same everywhere.
if (env.GATEHOUSE_EXIT_ON_STDIN_CLOSE === "1") {
  process.stdin.on("end", () => void stop(0))
  process.stdin.resume()
  // Mac fork (owner, 25 Nov): Codehouse.app writes the screen locking, sleep, wake and power changes on this input,
  // one JSON line each (presence-mac.ts). After a power change, keep-awake is looked at again too.
  const presence = host.presence
  if (presence)
    createInterface({ input: process.stdin, crlfDelay: Infinity }).on("line", (line) => {
      void presence
        .take(line)
        .then((s) => (s === "power" || s === "wake" ? awake.check() : undefined))
        .catch((e: Error) => log(`presence: ${e.message}`))
    })
}
process.on("SIGINT", () => void stop(0))
process.on("SIGTERM", () => void stop(0))
process.on("unhandledRejection", (reason) => {
  log(`unhandled rejection: ${String(reason)}`)
  void stop(1)
})
process.on("uncaughtException", (e) => {
  log(`uncaught exception: ${e.message}`)
  void stop(1)
})

try {
  // Owner, 7 Dec: the port first, so a Host that cannot have it never brings sessions back only to stop them again.
  const wanted = Number(env.GATEHOUSE_HOST_PORT ?? 47820)
  if (wanted !== 0 && !(await waitForPort(wanted, 30_000)))
    throw new Error(`port 127.0.0.1:${wanted} is still in use after 30 s (an earlier Codehouse that has not closed?), so no session was started`)
  await host.start()
  progress("Opening the window")
  const port = await server.start()
  relay?.write(port)
  // E-047: workflows that were running go on from their last completed step.
  const resumed = server.resumeWorkflows()
  if (resumed) log(`workflows: ${resumed} resumed after the restart`)
  // O41: Neighbourhood Watch's commands join the server as clients, recorded with the channel cnw.
  void host.cnw
    .start(
      (socket, via) => server.attachRemote(socket as never, via),
      (req) => server.localHttp(req),
    )
    .catch((e: Error) => log(`neighbourhood watch did not start: ${e.message}`))
  // Refresh the sign-in state for the header in the background. A failure only leaves it unknown.
  void host.app.account
    .refresh()
    .then(() => server.announceHealth())
    .catch(() => undefined)
  process.stdout.write(
    JSON.stringify({
      event: "ready",
      port,
      url: `http://127.0.0.1:${port}/#token=${token}`,
      pid: process.pid,
    }) + "\n",
  )
  // Tells Codehouse-Update.exe, if it is waiting, that this version started.
  host.updates.markStarted(process.pid)
} catch (e) {
  log(`failed to start: ${(e as Error).message}`)
  await stop(1)
}
