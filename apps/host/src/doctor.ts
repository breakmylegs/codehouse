/**
 * The Doctor (B07): what Codehouse needs to work safely on this computer, checked in one place, each with what to do
 * about it. The checks read facts the Host already has (the health it reports, the update status), plus Claude Code's
 * version, the listener's address and the free disk space. What it shows names no email address, token or path to a
 * file of yours, so the report can be copied into a message for help; the copy is redacted again before it leaves.
 */
import type { SnapshotState } from "./vuln-snapshot.js"
import { execFile } from "node:child_process"
import fs from "node:fs"
import type { FastifyInstance } from "fastify"
import { sanitiseEnv, type Health } from "@gatehouse/shared"
import { gatehouseDataDir, managedPolicyDir, type GatehouseConfig } from "@gatehouse/shared/node"
import { readItModels } from "./providers/it-models.js"
import { redactString } from "@gatehouse/policy"
import { checkRuntime, type LocalRuntimeConfig } from "./providers/local-runtime.js"
import { inClaudeRange, rangeText } from "./claude-range.js"
import { CANARY_FIX, type CanaryRun } from "./canaries.js"
import type { HostStalls } from "./host-stalls.js"

export type DoctorState = "ok" | "warn" | "fail"

export interface DoctorCheck {
  id: string
  label: string
  state: DoctorState
  /** What was found, in words. */
  detail: string
  /** What to do about it, when it is not ok. */
  fix?: string
}

export interface DoctorFacts {
  health: Health
  /** Claude Code as Codehouse starts it: whether it was found, and the version it reports. */
  claude: { found: boolean; version?: string }
  /** The address the Host listens on. */
  listener: { address?: string }
  /** Free bytes on the drive that holds Codehouse's data folder, when it could be read. */
  diskFree?: number
  updates?: { kind: "release" | "source"; checkError?: string }
  /** A model runtime on this computer, when one is switched on. */
  localRuntime?: { ok: boolean; reason?: string }
  /** D-057: the vulnerability snapshot in the managed folder. */
  vulnSnapshot?: SnapshotState
  /** O41: the connection to Codehouse Neighbourhood Watch. Never its address. */
  cnw?: { paired: boolean; on: boolean; state: "off" | "connecting" | "connected" | "refused" }
  /** E-100: the last run of the invariant canaries (undefined until the first, a few seconds after start). */
  canaries?: CanaryRun
  /** T-132: whether the Host has stalled or been slow to answer in the last hour. */
  responsiveness?: DoctorCheck
  /** D-095: what Group Policy set for Codehouse, and anything it ignored. */
  groupPolicy?: DoctorCheck
  /** D-097: PowerShell's language mode, and hints of AppLocker or WDAC. */
  powershellMode?: DoctorCheck
  /** E-027: the volume each project is on, and Defender's performance mode. */
  devDrive?: DoctorCheck
  /** E-026: container runs, on, off or unavailable. */
  containers?: DoctorCheck
  /** E-019: the price sheet, when there is one. */
  priceSheet?: DoctorCheck
}

/** E-100: whether this build's protections proved themselves at the last canary run; a failure stops new sessions. */
export function canaryCheck(run: CanaryRun | undefined): DoctorCheck {
  const label = "Safety checks"
  if (!run) return { id: "canaries", label, state: "warn", detail: "The safety checks have not finished their first run yet.", fix: "Wait a few seconds and look again." }
  const bad = run.results.filter((r) => !r.ok)
  if (!bad.length) return { id: "canaries", label, state: "ok", detail: `All ${run.passed} safety checks passed at ${run.at.slice(11, 16)}, in ${run.ms} ms.` }
  return {
    id: "canaries",
    label,
    state: "fail",
    detail: `${bad.map((r) => `${r.label}: ${r.detail}`).join(" ")} No session can start until every check passes.`,
    fix: bad.map((r) => CANARY_FIX[r.id]).join(" "),
  }
}

/** O41: how the connection to Neighbourhood Watch stands. Optional, so off is ok. */
export function cnwCheck(c: NonNullable<DoctorFacts["cnw"]>): DoctorCheck {
  const label = "Neighbourhood Watch"
  if (!c.paired || !c.on) return { id: "cnw", label, state: "ok", detail: c.paired ? "Paired, and switched off." : "Not set up. It is optional." }
  if (c.state === "connected") return { id: "cnw", label, state: "ok", detail: "Connected: this computer's sessions show in Neighbourhood Watch." }
  if (c.state === "refused")
    return {
      id: "cnw",
      label,
      state: "warn",
      detail: "Neighbourhood Watch no longer knows this computer (it was removed there, or its certificate changed), so it stopped trying.",
      fix: "Settings, Connectors, Neighbourhood Watch: pair again with a new code from Neighbourhood Watch.",
    }
  return {
    id: "cnw",
    label,
    state: "warn",
    detail: "Not connected yet. Codehouse keeps trying, and your sessions here work as usual.",
    fix: "Check that the Neighbourhood Watch server is running and that this computer can reach its address.",
  }
}

const GB = 1024 ** 3

/** Every check, in the order a person would fix them: what stops sessions first. */
export function doctorChecks(f: DoctorFacts): DoctorCheck[] {
  const h = f.health
  const out: DoctorCheck[] = []
  const add = (c: DoctorCheck) => out.push(c)

  add(
    !f.claude.found
      ? {
          id: "claude-code",
          label: "Claude Code",
          state: "fail",
          detail: "Claude Code was not found, so no session can start.",
          fix: "Install Codehouse again with Codehouse-Setup.exe from the newest release: it brings Claude Code with it.",
        }
      : f.claude.version && !inClaudeRange(f.claude.version)
        ? {
            id: "claude-code",
            label: "Claude Code",
            state: "fail",
            detail: `Claude Code ${f.claude.version} is here, and this Codehouse was checked with ${rangeText()}, so sessions do not start.`,
            fix: "Settings, Updates: update Codehouse, or install it again with Codehouse-Setup.exe from the newest release.",
          }
        : f.claude.version
          ? {
              id: "claude-code",
              label: "Claude Code",
              state: "ok",
              detail: `Claude Code ${f.claude.version}, the version this Codehouse was checked with.`,
            }
          : {
              id: "claude-code",
              label: "Claude Code",
              state: "warn",
              detail: "Claude Code is here but did not say which version it is.",
              fix: "Restart Codehouse. If this stays, install it again with Codehouse-Setup.exe.",
            },
  )
  // E-100: a failing safety check stops every session, so it comes straight after Claude Code itself.
  if ("canaries" in f) add(canaryCheck(f.canaries))
  if (f.responsiveness) add(f.responsiveness)
  if (f.groupPolicy) add(f.groupPolicy)
  if (f.powershellMode) add(f.powershellMode)
  if (f.devDrive) add(f.devDrive)
  if (f.containers) add(f.containers)
  if (f.priceSheet) add(f.priceSheet)

  const s = h.signin
  add(
    s.checked === false
      ? {
          id: "sign-in",
          label: "Sign-in",
          state: "warn",
          detail: "Still checking your sign-in (it takes about 20 seconds after Codehouse starts).",
          fix: "Run the checks again in a moment.",
        }
      : !s.signedIn
        ? {
            id: "sign-in",
            label: "Sign-in",
            state: "fail",
            detail: "Claude Code is not signed in, so no session can start.",
            fix: "Settings, Accounts: Sign in. Sign-in happens in Claude Code's own window, never in Codehouse.",
          }
        : {
            id: "sign-in",
            label: "Sign-in",
            state: "ok",
            detail: s.organization ? `Signed in, with ${s.organization}.` : "Signed in.",
          },
  )
  if (s.checked !== false && s.signedIn)
    add(
      s.orgOk
        ? {
            id: "organisation",
            label: "Organisation",
            state: "ok",
            detail: "The account belongs to the organisation Codehouse expects.",
          }
        : {
            id: "organisation",
            label: "Organisation",
            state: "fail",
            detail:
              s.orgMessage ??
              "The account does not belong to the organisation Codehouse expects, so sessions do not start.",
            fix: "Sign in with your organisation's account, or set the expected organisation in Settings, Accounts.",
          },
    )

  const a = h.approver
  add(
    a.state !== "up"
      ? {
          id: "approver",
          label: "Approver",
          state: "fail",
          detail: `The Approver is ${a.state}, so every request waits for you.`,
          fix: "Approver: Restart. If it does not stay up, restart Codehouse.",
        }
      : a.errors.length
        ? {
            id: "approver",
            label: "Approver",
            state: "warn",
            detail: `The Approver runs, but ${a.errors.length === 1 ? "a rule file has a problem" : `${a.errors.length} rule files have problems`}, so the last rules that loaded are used.`,
            fix: "What Claude may do: open the rules and fix what it points out.",
          }
        : {
            id: "approver",
            label: "Approver",
            state: "ok",
            detail: "The Approver runs, with every rule file loaded.",
          },
  )

  add(
    h.killSwitch.engaged
      ? {
          id: "kill-switch",
          label: "Kill switch",
          state: "warn",
          detail: "The kill switch is on: every request is denied and no session starts.",
          fix: "Re-arm it from the top bar when you are ready.",
        }
      : { id: "kill-switch", label: "Kill switch", state: "ok", detail: "Off." },
  )

  add(
    f.listener.address === "127.0.0.1"
      ? {
          id: "listener",
          label: "Local connection",
          state: "ok",
          detail:
            "Codehouse listens on this computer only (127.0.0.1), with a token for every request.",
        }
      : {
          id: "listener",
          label: "Local connection",
          state: "fail",
          detail: `Codehouse is listening on ${f.listener.address ?? "an unknown address"}, not on this computer only.`,
          fix: "Quit Codehouse and start it again from its shortcut. Tell whoever set this computer up.",
        },
  )

  add(
    h.pwsh.running
      ? {
          id: "powershell",
          label: "PowerShell checker",
          state: "ok",
          detail: "Runs, so PowerShell commands are read before they run.",
        }
      : {
          id: "powershell",
          label: "PowerShell checker",
          state: "warn",
          detail: "Not running, so every PowerShell command comes to you.",
          // Owner, 4 Nov: it uses PowerShell 7 when installed and the Windows PowerShell every Windows has otherwise,
          // so a checker that still does not run is almost always IT limiting PowerShell on this computer.
          fix: "Restart Codehouse. If it still does not run, PowerShell may be limited on this computer (Constrained Language Mode or an application control policy): ask whoever looks after it.",
        },
  )

  add(
    h.relay.state === "unreachable"
      ? {
          id: "phone",
          label: "Phone",
          state: "warn",
          detail: "The phone Relay cannot be reached, so requests do not reach your phone.",
          fix: "Phone and notifications: check the Relay's address, or start the Relay on this computer.",
        }
      : h.relay.state === "connected"
        ? {
            id: "phone",
            label: "Phone",
            state: "ok",
            detail: `Connected, with ${h.relay.devices === 1 ? "1 phone" : `${h.relay.devices} phones`} paired.`,
          }
        : { id: "phone", label: "Phone", state: "ok", detail: "Not set up. It is optional." },
  )
  if (f.cnw) add(cnwCheck(f.cnw))
  for (const p of h.push ?? [])
    add({
      id: `push-${p.channel}`,
      label: p.channel === "ntfy" ? "ntfy notifications" : "Slack notifications",
      state: p.ok ? "ok" : "warn",
      detail: p.ok
        ? "Working."
        : "Switched on, but not working now, so requests are not sent there.",
      ...(p.ok
        ? {}
        : { fix: "Phone and notifications: Test the channel and follow what it says." }),
    })

  if (f.localRuntime)
    add(
      f.localRuntime.ok
        ? {
            id: "local-models",
            label: "Models on this computer",
            state: "ok",
            detail: "The runtime answers, with the models you allowed.",
          }
        : {
            id: "local-models",
            label: "Models on this computer",
            state: "warn",
            detail: f.localRuntime.reason ?? "The runtime is switched on but not ready.",
            fix: "Settings, Models on this computer: start the runtime, then Save and check.",
          },
    )

  if (f.diskFree !== undefined)
    add(
      f.diskFree < 1 * GB
        ? {
            id: "disk",
            label: "Disk space",
            state: "fail",
            detail: `${(f.diskFree / GB).toFixed(1)} GB free on the drive Codehouse keeps its data on.`,
            fix: "Free some space: updates, checkpoints and the audit log need room, and an update stops without it.",
          }
        : f.diskFree < 5 * GB
          ? {
              id: "disk",
              label: "Disk space",
              state: "warn",
              detail: `${(f.diskFree / GB).toFixed(1)} GB free on the drive Codehouse keeps its data on.`,
              fix: "Free some space soon: an update needs about 1 GB.",
            }
          : {
              id: "disk",
              label: "Disk space",
              state: "ok",
              detail: `${Math.floor(f.diskFree / GB)} GB free.`,
            },
    )

  if (f.updates)
    add(
      f.updates.kind === "source"
        ? {
            id: "updates",
            label: "Updates",
            state: "ok",
            detail: "Runs from its source folder, so it is updated with git, not by itself.",
          }
        : f.updates.checkError
          ? {
              id: "updates",
              label: "Updates",
              state: "warn",
              detail: `The last check for a new version did not work: ${f.updates.checkError}`,
              fix: "Check that this computer can reach github.com, then Settings, Updates: Check now.",
            }
          : {
              id: "updates",
              label: "Updates",
              state: "ok",
              detail: "Checks for new versions by itself.",
            },
    )
  // D-057: only when a snapshot is there: none is shipped, and without one nothing changes.
  const vs = f.vulnSnapshot
  if (vs && vs.state === "refused")
    add({
      id: "vuln-snapshot",
      label: "Vulnerability snapshot",
      state: "fail",
      detail: `The vulnerability snapshot in the managed folder is not used, because ${vs.why}. Nothing is checked against it.`,
      fix: "Sign the snapshot again with the key in osv-key.json and put osv-snapshot.sig beside it, or remove the snapshot.",
    })
  else if (vs && vs.state === "ok")
    add({
      id: "vuln-snapshot",
      label: "Vulnerability snapshot",
      state: "ok",
      detail: `Signed and in use: ${vs.advisories.toLocaleString("en-GB")} advisories. A commit that adds a version it lists comes to you.`,
    })
  return out
}

/** The checks as plain text, for copying into a message. The caller redacts it. */
export function doctorReport(checks: DoctorCheck[], o: { version: string; at: string }): string {
  const mark = { ok: "OK  ", warn: "WARN", fail: "FAIL" } as const
  return [
    `Codehouse ${o.version}, checked ${o.at}`,
    "",
    ...checks.flatMap((c) => [
      `${mark[c.state]} ${c.label}: ${c.detail}`,
      ...(c.fix ? [`     What to do: ${c.fix}`] : []),
    ]),
    "",
  ].join("\n")
}

/** Claude Code's version, as `claude --version` reports it, with no credential in its environment. */
export async function claudeVersion(
  binary: () => string | undefined,
): Promise<DoctorFacts["claude"]> {
  const bin = binary()
  if (!bin) return { found: false }
  return await new Promise((resolve) => {
    execFile(
      bin,
      ["--version"],
      { timeout: 20_000, windowsHide: true, env: sanitiseEnv(process.env) },
      (_e, stdout) => {
        const v = /(\d+\.\d+\.\d+)/.exec(String(stdout ?? ""))?.[1]
        resolve(v ? { found: true, version: v } : { found: true })
      },
    )
  })
}

/** GET /api/doctor: every check, now, and the report to copy, redacted. */
export function registerDoctorRoutes(
  app: FastifyInstance,
  ctx: {
    health?: () => Health
    claude?: () => Promise<DoctorFacts["claude"]>
    updates?: { status: () => { current: string; kind: "release" | "source"; checkError?: string } }
    config: () => GatehouseConfig
    env: NodeJS.ProcessEnv
    /** D-057: how the vulnerability snapshot stands. */
    vulnSnapshot?: () => SnapshotState
    /** O41: how the connection to Neighbourhood Watch stands. */
    cnwStatus?: () => NonNullable<DoctorFacts["cnw"]>
    /** E-100: the last canary run. */
    canaries?: () => CanaryRun | undefined
    /** T-132: stalls and slow requests. */
    stalls?: HostStalls
    /** D-095: Group Policy's check. */
    groupPolicy?: () => DoctorCheck
    /** D-097: PowerShell's language mode, read once. */
    lockdown?: () => Promise<DoctorCheck>
    /** E-027: project volumes and Defender. */
    devDrive?: () => Promise<DoctorCheck>
    /** E-026: container runs. */
    containers?: () => DoctorCheck
    /** E-019: the price sheet. */
    priceSheet?: () => DoctorCheck | undefined
  },
): { report: () => Promise<string> } {
  // Claude Code is asked its version at most every ten minutes: starting it takes a moment.
  let claude: { at: number; value: DoctorFacts["claude"] } | undefined
  const stalls = ctx.stalls
  if (stalls) app.addHook("onResponse", async (req, reply) => stalls.request(req.method, req.routeOptions.url, reply.elapsedTime))
  app.get("/api/doctor", async (req, reply) => {
    if (!ctx.health) return reply.code(404).send({ error: "The checks are not available here." })
    return await run(req.server.server.address())
  })
  /** E-097: the checks and the report to share, for the crash bundle as for the page. */
  const run = async (where: ReturnType<FastifyInstance["server"]["address"]>) => {
    if (!ctx.health) throw new Error("The checks are not available here.")
    const status = ctx.updates?.status()
    const local = ctx.config().providers
    // UX audit, 18 Dec: the slow facts (each starts a program, and starting one is slow on a laptop with antivirus) are
    // gathered at once instead of one after another; the page waited 7.7 s on this laptop.
    const [claudeValue, diskFree, powershellMode, devDrive, localRuntime] = await Promise.all([
      !claude || Date.now() - claude.at > 600_000 ? ctx.claude?.().then((v) => v ?? { found: false as const }) : Promise.resolve(claude.value),
      fs.promises
        .statfs(gatehouseDataDir(ctx.env))
        .then((s) => s.bavail * s.bsize)
        .catch(() => undefined),
      ctx.lockdown?.(),
      ctx.devDrive?.(),
      local?.multi?.enabled && local.local
        ? checkRuntime(local.local as LocalRuntimeConfig, fetch, readItModels(managedPolicyDir(ctx.env))).then(
            (c) => (c.ok ? { ok: true } : { ok: false, reason: c.reason }),
            () => ({ ok: false, reason: "The runtime could not be checked." }),
          )
        : Promise.resolve(undefined),
    ])
    if (!claude || Date.now() - claude.at > 600_000) claude = { at: Date.now(), value: claudeValue ?? { found: false } }
    const facts: DoctorFacts = {
      health: ctx.health(),
      claude: claude.value,
      ...(ctx.vulnSnapshot ? { vulnSnapshot: ctx.vulnSnapshot() } : {}),
      ...(ctx.cnwStatus ? { cnw: ctx.cnwStatus() } : {}),
      ...(ctx.canaries ? { canaries: ctx.canaries() } : {}),
      ...(stalls ? { responsiveness: stalls.check() } : {}),
      ...(ctx.groupPolicy ? { groupPolicy: ctx.groupPolicy() } : {}),
      ...(powershellMode ? { powershellMode } : {}),
      ...(devDrive ? { devDrive } : {}),
      ...(ctx.containers ? { containers: ctx.containers() } : {}),
      ...((): { priceSheet?: DoctorCheck } => {
        const c = ctx.priceSheet?.()
        return c ? { priceSheet: c } : {}
      })(),
      listener: { ...(where && typeof where === "object" ? { address: where.address } : {}) },
      ...(diskFree !== undefined ? { diskFree } : {}),
      ...(status
        ? {
            updates: {
              kind: status.kind,
              ...(status.checkError ? { checkError: status.checkError } : {}),
            },
          }
        : {}),
      ...(localRuntime ? { localRuntime } : {}),
    }
    const checks = doctorChecks(facts)
    const at = new Date().toISOString()
    const version = status?.current ?? "unknown"
    return { version, at, checks, report: forSharing(doctorReport(checks, { version, at })) }
  }
  // UX audit, 18 Dec: the first look took 7 s, nearly all of it asking Claude Code its version; it is asked once in the
  // background shortly after the Host starts, so opening Doctor answers at once.
  if (ctx.health) {
    const warm = setTimeout(() => void run(app.server.address()).catch(() => undefined), 20_000)
    warm.unref()
  }
  return { report: async () => (await run(app.server.address())).report }
}

/** A report to send to someone: secrets redacted as everywhere, and email addresses taken out too. */
export const forSharing = (text: string): string =>
  redactString(text).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email address]")
