import { LooseningConfirm, LooseningList, looseningIn, type LooseningAsk } from "../components/LooseningConfirm"
import { WhatLeaves } from "../components/WhatLeaves"
import { ApprovalDrillsSetting } from "../components/ApprovalDrill"
import { SecretHoldsPanel } from "../components/SecretHoldsPanel"
import { PriceSheetImport } from "../components/PriceSheetImport"
import { ClaudeImport } from "../components/ClaudeImport"
import { ManagedNote } from "../components/ManagedNote"
import { ShortcutSettings } from "../components/ShortcutSettings"
import { NeighbourhoodWatchPanel } from "../components/NeighbourhoodWatchPanel"
import { MovePanel } from "../components/MovePanel"
import { TransferPanel } from "../components/TransferPanel"
import { SECTION_KEY } from "../lib/settingsSection"
import { createContext, useContext, useEffect, useId, useRef, useState } from "react"
import { UpdatesPanel } from "../components/UpdatesPanel"
import { ChangelogPanel } from "../components/ChangelogPanel"
import { ViewerSetting } from "../components/ViewerSetting"
import {
  AppearancePanel,
  GoTo,
  NotifyKindsSetting,
  SoundCuesSetting,
  UsageLimitsPanel,
} from "../components/SettingsPanels"
import { TempFilesPanel } from "../components/TempFilesPanel"
import { QuickKeyPanel } from "../components/QuickKeyPanel"
import { VoiceSetting } from "../components/VoiceButton"
import { setScreenReaderMode, useScreenReaderMode } from "../lib/screenReader"

/** Settings: screen reader mode (B40). */
function ScreenReaderSetting() {
  const on = useScreenReaderMode()
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => setScreenReaderMode(e.target.checked)}
        />
        <span>Show each conversation as one plain list, for a screen reader</span>
      </label>
      <p className="m-0 text-xs text-mut">
        Normally only the messages on screen are drawn, which keeps long conversations quick but
        hides the rest from a screen reader. With this on, every message is there, in order, so you
        can move through all of it and find text. Very long conversations may scroll more slowly.
      </p>
    </>
  )
}
import { ProvidersPanel } from "../components/ProvidersPanel"
import { RoutinesPanel } from "../components/RoutinesPanel"
import { CliAccessPanel } from "../components/CliAccessPanel"
import { AutonomyPanel } from "../components/AutonomyPanel"
import { toast } from "sonner"
import { api } from "../lib/api"
import { modelsText, parseModels, setCustomModels } from "../lib/models"
import { useSendKey } from "../lib/sendKey"
import { parsePricing, pricingText, type ModelPrice } from "../lib/pricing"
import { EFFORTS } from "../lib/modes"
import { isMac, onMac } from "../lib/platform-mac" // Mac fork
import { send, useStore } from "../store"
import { TeamLists } from "../components/TeamLists"

interface Config {
  redactTerms: string[]
  /** E-086 (absent: UK spelling and no dashes). */
  redactionListKeys?: string[]
  rulePackKeys?: string[]
  writingRules?: { ukSpelling?: boolean; noDashes?: boolean; terms?: Array<{ use: string; not: string[] }>; banned?: string[] }
  expectedOrg?: string
  workspaceRoots?: string[]
  /** R-398: folders whose sessions come back first after a restart. */
  restorePriority?: string[]
  projectsFolder?: string
  digestTime?: string | null
  noticeBatchMinutes?: number
  reviewCapacityMinutes?: number
  egress?: { strict?: boolean; allowHosts?: string[] }
  quietHours?: { start: string; end: string; tz: string; phone?: boolean }
  /** E-094: minutes the phone and the push channels wait before they are told; absent, all at once. */
  escalationLadder?: { phoneAfterMinutes?: number; pushAfterMinutes?: number; onlyWhenHere?: boolean }
  /** O42: false turns off the ten-minute summaries. */
  timelineSummaries?: boolean
  /** E-089: true pauses Extreme sessions on battery. */
  pauseExtremeOnBattery?: boolean
  /** O57: true slows approvals given faster than they could be read. */
  slowFastApprovals?: boolean
  /** O58: true makes a prompt-injection flag hold network commands. */
  holdNetworkAfterInjection?: boolean
  honeytokens?: { enabled?: boolean }
  twoPerson?: { projects?: string[] }
  remoteStart?: boolean
  onePassword?: boolean
  /** T-020: false turns off the suggested next prompt. */
  promptSuggestions?: boolean
  /** T-016: models of your own, with their names. */
  customModels?: Array<{ id: string; label: string }>
  /** T-024: days before a finished session settles; 0 for never. */
  settleAfterDays?: number
  /** T-128: your own prices and counted-as, for the Usage report. */
  modelPricing?: ModelPrice[]
  phoneExpiryMs: number
  hardTimeoutMs: number
  checkpoints: { beforeEscalation: boolean; editBursts: boolean; burstWindowMs: number }
  rulesPath?: string
  extremeCarryOn?: { turns: number; usd: number; noTurnLimit?: boolean; noSpendLimit?: boolean }
  planLimitPause?: { percent: number; off?: boolean; noAutoResume?: boolean }
  effortCap?: string
  maxSessions?: number
  spendCapUsd?: number
  memoryGovernor?: { percent: number; off?: boolean; on?: boolean }
  testIntegrity?: { strictAll?: boolean; strictProjects?: string[] }
  riskBudget?: { points: number; off?: boolean }
  stormBrake?: { off?: boolean; limit?: number }
  allowedLicences?: string[]
  evidence?: { retentionDays: number }
  dataClassification?: { default?: string; projects?: Record<string, string> }
  outputStyle?: string
  worktreeLocation?: { where: "beside" | "inside" | "folder"; folder?: string }
  pullRequests?: { branchPrefix?: string; create?: boolean; draft?: boolean; fixChecks?: boolean }
  browserTools?: boolean
  telemetry?: { file?: boolean; endpoint?: string }
  globalInstructions?: string
  profile?: { callMe?: string; work?: string }
  keepAwake?: boolean
  keepScreenOn?: boolean
  phoneAlerts?: "all" | "decisions" // Mac fork
  recapByClaude?: boolean
  extremeRiskLimit?: number
  logRetentionDays?: number
  traceReceiver?: { enabled?: boolean; port?: number }
  sandbox?: { egressProxy?: boolean; allow?: string[]; upstream?: string }
  languageServers?: Array<{ name: string; command: string; args?: string[]; extensions: string[] }>
  debugAdapters?: Array<{ name: string; kind: "python" | "node" | "dotnet" | "other"; command: string; args?: string[] }>
  publishHosts?: Array<{ name: string; command: string; args?: string[] }>
  titleByClaude?: boolean
  forges?: { github?: boolean }
  containerRuns?: { enabled?: boolean; image?: string }
  serviceStatus?: { enabled?: boolean; url?: string }
  titleInstructions?: string
  chatHandoff?: { target?: "edge" | "browser" | "app"; edgeProfile?: string; appLink?: boolean }
}

/** Extreme approval's limits after each message of yours. No limit keeps the highest number for an older version. */
const CARRY_TURNS = ["25", "50", "100", "200", "500", "none"] as const
/** Where sessions pause for the plan's 5-hour limit (owner): a percentage, or never. */
const PAUSE_AT = ["80", "85", "90", "95", "99", "off"] as const
const CARRY_USD = ["25", "50", "100", "250", "500", "1000", "none"] as const
/** The choices, with a value saved by hand or by another version among them, in order. */
const withCurrent = (list: readonly string[], v: string) =>
  list.includes(v)
    ? [...list]
    : [...list.filter((n) => /^\d+$/.test(n)), v]
        .sort((a, b) => Number(a) - Number(b))
        .concat(list.filter((n) => !/^\d+$/.test(n)))
interface SettingsData {
  path: string
  saved: Partial<Config>
  running: Config
  workspaceRootsInEffect: string[]
  quietHoursInPolicy: { start: string; end: string; tz: string; phone?: boolean } | null
}

const lines = (t: string) =>
  t
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)

/** E-086: "Codehouse = CodeHouse, Code house" lines, each the way to write a term and the ways not to. */
const termLines = (t: string) =>
  lines(t)
    .map((l) => {
      const [use = "", not = ""] = l.split("=")
      return { use: use.trim(), not: not.split(",").map((n) => n.trim()).filter(Boolean) }
    })
    .filter((x) => x.use && x.not.length)

/** What the form shows, as typed. Saved as a whole: the Host checks every field each time. */
interface Values {
  org: string
  roots: string
  projects: string
  quiet: boolean
  qStart: string
  qEnd: string
  qTz: string
  qPhone: boolean
  phoneMin: number
  hardMin: number
  digestOn: boolean
  digestAt: string
  /** D-087: minutes between summaries of non-urgent notices; "" sends each at once. */
  batchMinutes: string
  /** D-089: minutes of review an hour; "" for no warning. */
  reviewCapacity: string
  /** D-094: stop a session that connects outside its list, and hosts a Claude session may also reach. */
  egressStrict: boolean
  egressHosts: string
  /** R-398: folders whose sessions come back first after a restart, one to a line, first first. */
  restoreFirst: string
  terms: string
  writeUk: boolean
  writeDashes: boolean
  /** E-080: the trusted keys for team redaction lists, PEM blocks one after another. */
  teamKeys: string
  packKeys: string
  writeTerms: string
  writeBanned: string
  cpEsc: boolean
  cpBurst: boolean
  /** A number, or "none" for no limit. */
  ecTurns: string
  plPause: string
  plResume: boolean
  /** C-004: a percentage, or "off". */
  memPoint: string
  /** E-094: minutes before the phone, and before ntfy and Slack, are told; "0" for at once. */
  ladPhone: string
  ladPush: string
  ladHere: boolean // Mac fork
  /** O42: the ten-minute summaries for each session's timeline. */
  tlOn: boolean
  /** E-089: Extreme approval pauses on battery. */
  batPause: boolean
  /** O57: Slow down fast approvals. */
  slowFast: boolean
  /** O58: Hold network commands after a prompt-injection flag. */
  holdNet: boolean
  /** E-018: decoy credentials planted in projects, with a tripwire. */
  decoys: boolean
  /** E-032: projects whose Severe allows need the desktop and the phone's passkey, one a line. */
  twoPerson: string
  remoteStart: boolean
  onePassword: boolean
  /** T-020: a suggested next prompt after each turn. */
  psOn: boolean
  /** T-016: your own models, "id = Display name" one to a line. */
  cmText: string
  /** T-024: days as typed, "0" for never. */
  settleDays: string
  /** T-128: one to a line. */
  priceText: string
  /** D-001: every project strict about its tests, or these, one to a line. */
  tiAll: boolean
  /** D-018: points of the risk budget, or "" for none. */
  rbPoints: string
  /** E-017: requests to you in five minutes that pause a session, or off. */
  storm: string
  tiProjects: string
  /** D-055: the licences allowed without asking, one to a line; empty is the permissive default. */
  licences: string
  /** D-003: the days evidence packs are kept. */
  evDays: string
  /** D-085: each project's classification, one "folder: level" to a line, and the default. */
  dcProjects: string
  dcDefault: string
  effortCap: string
  maxSessions: string
  spendCap: string
  /** The output style new coding sessions start with, by name; "" for Claude Code's default. */
  style: string
  /** Where new worktrees go, and the folder when it is one you choose. */
  wtWhere: "beside" | "inside" | "folder"
  wtFolder: string
  /** Pull requests from a session in a worktree. */
  prPrefix: string
  prCreate: boolean
  prDraft: boolean
  prFix: boolean
  /** Browser tools: a coding session may look at a page on this computer. */
  browser: boolean
  telFile: boolean
  telEndpoint: string
  ecUsd: string
  /** E-038: days the log viewer keeps a project's lines. */
  logDays: string
  /** E-040: the local trace receiver, and its port. */
  traces: boolean
  tracePort: string
  /** G26: the outgoing-connection proxy, its allow list (a host to a line) and an upstream proxy. */
  egress: boolean
  egressAllow: string
  egressUpstream: string
  /** G34: language servers, one to a line: name | endings | command and arguments. */
  lsp: string
  /** G37: debug adapters, one to a line: name | kind | command and arguments. */
  dap: string
  /** G40: publish commands, one to a line: name | command and arguments. */
  pub: string
  /** What every session is told at its start. */
  instr: string
  /** What Claude should call you, and your work (Profile). */
  callMe: string
  work: string
  /** Keep the computer awake while a session works. */
  awake: boolean
  /** And the screen on, so it does not lock (owner, 25 Dec). */
  screenOn: boolean
  /** Mac fork: what the phone is told through the Relay. */
  phoneAlerts: "all" | "decisions"
  /** While you were away, written by Claude. */
  recap: boolean
  /** T-018, T-019: sessions named by Claude, and how. */
  titles: boolean
  /** T-061: read-only GitHub through gh. */
  github: boolean
  /** E-026: heavy checks in a Podman container. */
  containers: boolean
  containerImage: string
  /** E-016: a service status page, asked while a session's request is being retried. */
  statusOn: boolean
  statusUrl: string
  titleInstr: string
  /** Open in Claude (CH-06). */
  handoff: "edge" | "browser" | "app"
  edgeProfile: string
  appLink: boolean
}

/** Exported for tests. */
/** G34: a language server as its Settings line. */
export function lspLine(s: { name: string; command: string; args?: string[]; extensions: string[] }): string {
  const q = (w: string) => (/\s/.test(w) ? `"${w}"` : w)
  return [s.name, s.extensions.join(", "), [s.command, ...(s.args ?? [])].map(q).join(" ")].join(" | ")
}

/** G40: a publish command as its Settings line. */
export function pubLine(p: { name: string; command: string; args?: string[] }): string {
  const q = (w: string) => (/\s/.test(w) ? `"${w}"` : w)
  return `${p.name} | ${[p.command, ...(p.args ?? [])].map(q).join(" ")}`
}

/** G40: the Settings lines as publish commands: name | command; a line without both is left out. */
export function parsePubLines(text: string): Array<{ name: string; command: string; args?: string[] }> {
  return text.split(/\r?\n/).flatMap((l) => {
    const at = l.indexOf("|")
    if (at < 0) return []
    const name = l.slice(0, at).trim()
    const words = l.slice(at + 1).trim().match(/"[^"]*"|\S+/g)?.map((w) => w.replace(/^"|"$/g, "")) ?? []
    if (!name || !words.length) return []
    return [{ name, command: words[0]!, ...(words.length > 1 ? { args: words.slice(1) } : {}) }]
  })
}

/** G37: the Settings lines as debug adapters: name | kind | command; a line without all three, or another kind, is left out. */
export function parseDapLines(text: string): Array<{ name: string; kind: "python" | "node" | "dotnet" | "other"; command: string; args?: string[] }> {
  return parseLspLines(text).flatMap((s) => {
    const kind = s.extensions.length === 1 ? s.extensions[0]!.toLowerCase() : ""
    if (kind !== "python" && kind !== "node" && kind !== "dotnet" && kind !== "other") return []
    return [{ name: s.name, kind, command: s.command, ...(s.args ? { args: s.args } : {}) }]
  })
}

/** G34: the Settings lines as language servers; a line without all three parts is left out. */
export function parseLspLines(text: string): Array<{ name: string; command: string; args?: string[]; extensions: string[] }> {
  return text.split(/\r?\n/).flatMap((l) => {
    const [name, ends, cmd] = l.split("|").map((p) => p.trim())
    const words = (cmd ?? "").match(/"[^"]*"|\S+/g)?.map((w) => w.replace(/^"|"$/g, "")) ?? []
    const extensions = (ends ?? "").split(/[,\s]+/).map((e) => e.replace(/^\./, "")).filter(Boolean)
    if (!name || !words.length || !extensions.length) return []
    return [{ name, command: words[0]!, ...(words.length > 1 ? { args: words.slice(1) } : {}), extensions }]
  })
}

export function valuesOf(d: SettingsData): Values {
  const c = { ...d.running, ...d.saved } as Config
  const q = d.saved.quietHours ?? d.quietHoursInPolicy
  return {
    org: c.expectedOrg ?? "",
    roots: (d.saved.workspaceRoots ?? []).join("\n"),
    projects: d.saved.projectsFolder ?? "",
    quiet: Boolean(q),
    qStart: q?.start ?? "22:00",
    qEnd: q?.end ?? "07:00",
    qTz: q?.tz ?? "Europe/London",
    qPhone: q?.phone === true,
    phoneMin: Math.round(c.phoneExpiryMs / 60_000),
    hardMin: Math.round(c.hardTimeoutMs / 60_000),
    digestOn: c.digestTime !== null,
    digestAt: c.digestTime ?? "08:00",
    batchMinutes: c.noticeBatchMinutes ? String(c.noticeBatchMinutes) : "",
    reviewCapacity: c.reviewCapacityMinutes ? String(c.reviewCapacityMinutes) : "",
    egressStrict: c.egress?.strict === true,
    egressHosts: (c.egress?.allowHosts ?? []).join("\n"),
    restoreFirst: (c.restorePriority ?? []).join("\n"),
    terms: c.redactTerms.join("\n"),
    teamKeys: (c.redactionListKeys ?? []).join("\n"),
    packKeys: (c.rulePackKeys ?? []).join("\n"),
    writeUk: c.writingRules?.ukSpelling ?? true,
    writeDashes: c.writingRules?.noDashes ?? true,
    writeTerms: (c.writingRules?.terms ?? []).map((t) => `${t.use} = ${t.not.join(", ")}`).join("\n"),
    writeBanned: (c.writingRules?.banned ?? []).join("\n"),
    cpEsc: c.checkpoints.beforeEscalation,
    cpBurst: c.checkpoints.editBursts,
    ecTurns: c.extremeCarryOn?.noTurnLimit ? "none" : String(c.extremeCarryOn?.turns ?? 200),
    plPause: c.planLimitPause?.off ? "off" : String(c.planLimitPause?.percent ?? 95),
    plResume: c.planLimitPause?.noAutoResume !== true,
    memPoint: c.memoryGovernor?.on === true && !c.memoryGovernor.off ? String(c.memoryGovernor.percent) : "off",
    ladPhone: String(c.escalationLadder?.phoneAfterMinutes ?? 0),
    ladPush: String(c.escalationLadder?.pushAfterMinutes ?? 0),
    ladHere: c.escalationLadder?.onlyWhenHere === true,
    tlOn: c.timelineSummaries === true,
    batPause: c.pauseExtremeOnBattery === true,
    slowFast: c.slowFastApprovals === true,
    holdNet: c.holdNetworkAfterInjection === true,
    decoys: c.honeytokens?.enabled === true,
    twoPerson: (c.twoPerson?.projects ?? []).join("\n"),
    // Owner, 21 Dec: on unless switched off.
    remoteStart: c.remoteStart !== false,
    onePassword: c.onePassword === true,
    psOn: c.promptSuggestions !== false,
    cmText: modelsText(c.customModels ?? []),
    settleDays: String(c.settleAfterDays ?? 3),
    priceText: pricingText(c.modelPricing ?? []),
    tiAll: c.testIntegrity?.strictAll === true,
    rbPoints: c.riskBudget && !c.riskBudget.off ? String(c.riskBudget.points) : "",
    storm: c.stormBrake?.off ? "off" : String(c.stormBrake?.limit ?? 8),
    tiProjects: (c.testIntegrity?.strictProjects ?? []).join("\n"),
    licences: (c.allowedLicences ?? []).join("\n"),
    evDays: String(c.evidence?.retentionDays ?? 90),
    dcProjects: Object.entries(c.dataClassification?.projects ?? {})
      .map(([k, v]) => `${k}: ${v}`)
      .join("\n"),
    dcDefault: c.dataClassification?.default ?? "internal",
    effortCap: c.effortCap ?? "",
    maxSessions: c.maxSessions ? String(c.maxSessions) : "",
    spendCap: c.spendCapUsd ? String(c.spendCapUsd) : "",
    style: c.outputStyle ?? "",
    wtWhere: c.worktreeLocation?.where ?? "beside",
    wtFolder: c.worktreeLocation?.folder ?? "",
    prPrefix: c.pullRequests?.branchPrefix ?? "codehouse/",
    prCreate: c.pullRequests?.create === true,
    prDraft: c.pullRequests?.draft !== false,
    prFix: c.pullRequests?.fixChecks === true,
    browser: c.browserTools === true,
    telFile: c.telemetry?.file === true,
    telEndpoint: c.telemetry?.endpoint ?? "",
    ecUsd: c.extremeCarryOn?.noSpendLimit ? "none" : String(c.extremeCarryOn?.usd ?? 500),
    logDays: String(c.logRetentionDays ?? 7),
    traces: c.traceReceiver?.enabled === true,
    tracePort: String(c.traceReceiver?.port ?? 4318),
    egress: c.sandbox?.egressProxy === true,
    egressAllow: (c.sandbox?.allow ?? []).join("\n"),
    egressUpstream: c.sandbox?.upstream ?? "",
    lsp: (c.languageServers ?? []).map(lspLine).join("\n"),
    pub: (c.publishHosts ?? []).map(pubLine).join("\n"),
    dap: (c.debugAdapters ?? []).map((a) => lspLine({ name: a.name, command: a.command, ...(a.args ? { args: a.args } : {}), extensions: [a.kind] })).join("\n"),
    instr: c.globalInstructions ?? "",
    callMe: c.profile?.callMe ?? "",
    work: c.profile?.work ?? "",
    awake: c.keepAwake !== false,
    screenOn: c.keepScreenOn !== false,
    phoneAlerts: c.phoneAlerts === "decisions" ? "decisions" : "all", // Mac fork
    recap: c.recapByClaude !== false,
    titles: c.titleByClaude !== false,
    github: c.forges?.github === true,
    containers: c.containerRuns?.enabled === true,
    containerImage: c.containerRuns?.image ?? "",
    statusOn: c.serviceStatus?.enabled === true,
    statusUrl: c.serviceStatus?.url ?? "",
    titleInstr: c.titleInstructions ?? "",
    handoff: c.chatHandoff?.target ?? "edge",
    edgeProfile: c.chatHandoff?.edgeProfile ?? "Default",
    appLink: c.chatHandoff?.appLink === true,
  }
}

/** The settings file as the Host wants it, keeping anything this page does not show. */
/** Exported for tests. */
export function bodyOf(d: SettingsData, v: Values): Record<string, unknown> {
  const body: Record<string, unknown> = {
    ...d.saved,
    redactTerms: lines(v.terms),
    phoneExpiryMs: Math.round(v.phoneMin * 60_000),
    hardTimeoutMs: Math.round(v.hardMin * 60_000),
    checkpoints: { ...d.running.checkpoints, beforeEscalation: v.cpEsc, editBursts: v.cpBurst },
  }
  if (v.org.trim()) body.expectedOrg = v.org.trim()
  else delete body.expectedOrg
  // E-080: each PEM block in the box is one trusted key; none, no setting.
  const keysIn = v.teamKeys.match(/-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----/g) ?? []
  if (keysIn.length) body.redactionListKeys = keysIn.map((k) => k.trim())
  else delete body.redactionListKeys
  // C-055: the keys trusted to sign shared rule packs, one PEM block each.
  const packKeysIn = v.packKeys.match(/-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----/g) ?? []
  if (packKeysIn.length) body.rulePackKeys = packKeysIn.map((k) => k.trim())
  else delete body.rulePackKeys
  const rl = lines(v.roots)
  if (rl.length) body.workspaceRoots = rl
  else delete body.workspaceRoots
  if (v.projects.trim()) body.projectsFolder = v.projects.trim().replace(/[\\/]+$/, "")
  else delete body.projectsFolder
  if (v.instr.trim()) body.globalInstructions = v.instr.trim()
  else delete body.globalInstructions
  // Anything a newer version keeps beside the profile stays.
  const { callMe: _c, work: _w, ...profileKeep } = d.saved.profile ?? {}
  const profile = {
    ...profileKeep,
    ...(v.callMe.trim() ? { callMe: v.callMe.trim() } : {}),
    ...(v.work.trim() ? { work: v.work.trim() } : {}),
  }
  if (Object.keys(profile).length) body.profile = profile
  else delete body.profile
  // Mac fork: absent is every notification, so the file only says so when you choose decisions only.
  if (v.phoneAlerts === "decisions") body.phoneAlerts = "decisions"
  else delete body.phoneAlerts
  if (v.awake) delete body.keepAwake
  else body.keepAwake = false
  if (v.screenOn) delete body.keepScreenOn
  else body.keepScreenOn = false
  if (v.recap) delete body.recapByClaude
  else body.recapByClaude = false
  // E-086: the house style (UK spelling, no dashes, no lists) is saved as no setting; a newer version's fields stay.
  {
    const { ukSpelling: _u, noDashes: _n, terms: _t, banned: _b, ...keep } = (d.saved.writingRules as Record<string, unknown> | undefined) ?? {}
    const terms = termLines(v.writeTerms)
    const banned = lines(v.writeBanned)
    const rules = {
      ...keep,
      ...(v.writeUk ? {} : { ukSpelling: false }),
      ...(v.writeDashes ? {} : { noDashes: false }),
      ...(terms.length ? { terms } : {}),
      ...(banned.length ? { banned } : {}),
    }
    if (Object.keys(rules).length) body.writingRules = rules
    else delete body.writingRules
  }
  // T-061: anything else kept in forges by a newer version stays.
  {
    const { github: _g, ...rest } = (d.saved.forges as Record<string, unknown> | undefined) ?? {}
    const forges = { ...rest, ...(v.github ? { github: true } : {}) }
    if (Object.keys(forges).length) body.forges = forges
    else delete body.forges
  }
  // E-026: anything else kept in containerRuns by a newer version stays.
  {
    const { enabled: _e, image: _i, ...rest } = (d.saved.containerRuns as Record<string, unknown> | undefined) ?? {}
    const runs = { ...rest, ...(v.containers ? { enabled: true } : {}), ...(v.containerImage.trim() ? { image: v.containerImage.trim() } : {}) }
    if (Object.keys(runs).length) body.containerRuns = runs
    else delete body.containerRuns
  }
  // E-016: anything else kept in serviceStatus by a newer version stays.
  {
    const { enabled: _e, url: _u, ...rest } = (d.saved.serviceStatus as Record<string, unknown> | undefined) ?? {}
    const url = v.statusUrl.trim()
    const st = { ...rest, ...(v.statusOn ? { enabled: true } : {}), ...(url ? { url } : {}) }
    if (Object.keys(st).length) body.serviceStatus = st
    else delete body.serviceStatus
  }
  if (v.titles) delete body.titleByClaude
  else body.titleByClaude = false
  if (v.titleInstr.trim()) body.titleInstructions = v.titleInstr.trim().slice(0, 300)
  else delete body.titleInstructions
  // Open in Claude: what this page sets, over anything else kept there (the address templates).
  const handoff: Record<string, unknown> = {
    ...((d.saved.chatHandoff as Record<string, unknown> | undefined) ?? {}),
  }
  delete handoff.target
  delete handoff.edgeProfile
  delete handoff.appLink
  if (v.handoff !== "edge") handoff.target = v.handoff
  if (v.edgeProfile !== "Default") handoff.edgeProfile = v.edgeProfile
  if (v.appLink) handoff.appLink = true
  if (Object.keys(handoff).length) body.chatHandoff = handoff
  else delete body.chatHandoff
  body.digestTime = v.digestOn ? v.digestAt : null
  if (v.batchMinutes) body.noticeBatchMinutes = Number(v.batchMinutes)
  else delete body.noticeBatchMinutes
  if (v.reviewCapacity) body.reviewCapacityMinutes = Number(v.reviewCapacity)
  else delete body.reviewCapacityMinutes
  const hosts = v.egressHosts.split(/[\s,]+/).map((h) => h.trim().toLowerCase()).filter((h) => /^[a-z0-9.-]{1,253}$/.test(h))
  if (v.egressStrict || hosts.length) body.egress = { ...(v.egressStrict ? { strict: true } : {}), ...(hosts.length ? { allowHosts: hosts } : {}) }
  else delete body.egress
  const first = lines(v.restoreFirst).slice(0, 20)
  if (first.length) body.restorePriority = first
  else delete body.restorePriority
  if (v.quiet) body.quietHours = { start: v.qStart, end: v.qEnd, tz: v.qTz, phone: v.qPhone }
  else delete body.quietHours
  // Anything a newer version keeps beside the limits stays.
  const { noTurnLimit: _t, noSpendLimit: _s, ...keep } = d.saved.extremeCarryOn ?? {}
  body.extremeCarryOn = {
    ...keep,
    turns: v.ecTurns === "none" ? 500 : Number(v.ecTurns),
    usd: v.ecUsd === "none" ? 1000 : Number(v.ecUsd),
    ...(v.ecTurns === "none" ? { noTurnLimit: true } : {}),
    ...(v.ecUsd === "none" ? { noSpendLimit: true } : {}),
  }
  // O36: 80 is what an absent setting means, so the file only says so when you choose another.
  // E-038: 7 days is what an absent setting means.
  // E-040: anything else a newer version keeps in traceReceiver stays.
  {
    const { enabled: _e, port: _p, ...rest } = (d.saved.traceReceiver as Record<string, unknown> | undefined) ?? {}
    const port = Number(v.tracePort)
    const tr = { ...rest, ...(v.traces ? { enabled: true } : {}), ...(Number.isInteger(port) && port >= 1024 && port <= 65535 && port !== 4318 ? { port } : {}) }
    if (Object.keys(tr).length) body.traceReceiver = tr
    else delete body.traceReceiver
  }
  // G40: name | command.
  {
    const hosts = parsePubLines(v.pub)
    if (hosts.length) body.publishHosts = hosts
    else delete body.publishHosts
  }
  // G37: name | kind | command, the kind one of python, node, dotnet or other.
  {
    const adapters = parseDapLines(v.dap)
    if (adapters.length) body.debugAdapters = adapters
    else delete body.debugAdapters
  }
  // G34: a line that does not read as name | endings | command is left out (the field says so).
  {
    const servers = parseLspLines(v.lsp)
    if (servers.length) body.languageServers = servers
    else delete body.languageServers
  }
  // G26: anything else a newer version keeps in sandbox stays.
  {
    const { egressProxy: _e, allow: _a, upstream: _u, ...rest } = (d.saved.sandbox as Record<string, unknown> | undefined) ?? {}
    const allow = v.egressAllow
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    const sb = {
      ...rest,
      ...(v.egress ? { egressProxy: true } : {}),
      ...(allow.length ? { allow } : {}),
      ...(v.egressUpstream.trim() ? { upstream: v.egressUpstream.trim() } : {}),
    }
    if (Object.keys(sb).length) body.sandbox = sb
    else delete body.sandbox
  }
  if (v.logDays === "7") delete body.logRetentionDays
  else body.logRetentionDays = Number(v.logDays)
  if (v.effortCap) body.effortCap = v.effortCap
  else delete body.effortCap
  if (v.maxSessions) body.maxSessions = Number(v.maxSessions)
  else delete body.maxSessions
  if (v.spendCap) body.spendCapUsd = Number(v.spendCap)
  else delete body.spendCapUsd
  // C-004: absent is 85%, so the default is not written; a percentage is kept beside off for an older reader.
  // D-018: absent is no budget; off is kept beside the points for an older reader.
  // E-017: on at 8 unless you choose otherwise; anything else a newer version keeps there stays.
  {
    const { off: _o, limit: _l, ...rest } = (d.saved.stormBrake as Record<string, unknown> | undefined) ?? {}
    const sb = { ...rest, ...(v.storm === "off" ? { off: true } : v.storm !== "8" ? { limit: Number(v.storm) } : {}) }
    if (Object.keys(sb).length) body.stormBrake = sb
    else delete body.stormBrake
  }
  if (!v.rbPoints && !d.saved.riskBudget) delete body.riskBudget
  else
    body.riskBudget = v.rbPoints
      ? { ...(d.saved.riskBudget ?? {}), points: Number(v.rbPoints), off: undefined }
      : { ...(d.saved.riskBudget ?? { points: 10 }), off: true }
  // D-085: absent is every project internal, so nothing is written until a project or the default is set.
  const dcProjects = Object.fromEntries(
    lines(v.dcProjects)
      .map((l) => /^(.+?)\s*:\s*(public|internal|confidential|restricted)$/i.exec(l))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => [m[1]!.trim(), m[2]!.toLowerCase()]),
  )
  if (!Object.keys(dcProjects).length && v.dcDefault === "internal" && !d.saved.dataClassification) delete body.dataClassification
  else body.dataClassification = { ...(d.saved.dataClassification ?? {}), default: v.dcDefault, projects: dcProjects }
  // D-055: absent is the permissive default, so nothing is written until the list is changed.
  const licences = lines(v.licences)
  if (licences.length) body.allowedLicences = licences
  else delete body.allowedLicences
  // D-003: absent is 90 days, so nothing is written until it is changed.
  const evDays = Math.round(Number(v.evDays))
  if (Number.isFinite(evDays) && evDays >= 1 && evDays <= 3650 && (evDays !== 90 || d.saved.evidence))
    body.evidence = { ...(d.saved.evidence ?? {}), retentionDays: evDays }
  // D-001: absent is no project strict, so nothing is written until one is.
  const strictProjects = v.tiProjects
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
  if (!v.tiAll && !strictProjects.length && !d.saved.testIntegrity) delete body.testIntegrity
  else
    body.testIntegrity = {
      ...(d.saved.testIntegrity ?? {}),
      strictAll: v.tiAll,
      strictProjects,
    }
  // Off unless switched on (owner, 16 Nov); off is saved as off: true too, so an older copy stays off.
  if (v.memPoint === "off" && !d.saved.memoryGovernor) delete body.memoryGovernor
  else
    body.memoryGovernor = {
      ...(d.saved.memoryGovernor ?? {}),
      percent: v.memPoint === "off" ? (d.saved.memoryGovernor?.percent ?? 85) : Number(v.memPoint),
      ...(v.memPoint === "off" ? { off: true, on: undefined } : { on: true, off: undefined }),
    }
  // O42: on unless turned off, so only off is saved.
  // T-128: saved only when every line is right; otherwise what was saved stays.
  {
    const pr = parsePricing(v.priceText)
    if (!pr.errors.length) {
      if (pr.prices.length) body.modelPricing = pr.prices
      else delete body.modelPricing
    }
  }
  // T-024: three days is no setting at all.
  if (v.settleDays === "3") delete body.settleAfterDays
  else body.settleAfterDays = Number(v.settleDays)
  // T-016: saved only when every line is a model; otherwise what was saved stays.
  {
    const cm = parseModels(v.cmText)
    if (!cm.errors.length) {
      if (cm.models.length) body.customModels = cm.models
      else delete body.customModels
    }
  }
  if (v.psOn) delete body.promptSuggestions
  else body.promptSuggestions = false
  // Owner, 30 Nov: summaries are off unless you switch them on.
  if (v.tlOn) body.timelineSummaries = true
  else delete body.timelineSummaries
  if (v.onePassword) body.onePassword = true
  else delete body.onePassword
  if (v.batPause) body.pauseExtremeOnBattery = true
  else delete body.pauseExtremeOnBattery
  // O57: off is no setting at all.
  if (v.slowFast) body.slowFastApprovals = true
  else delete body.slowFastApprovals
  // O58: off is no setting at all.
  if (v.holdNet) body.holdNetworkAfterInjection = true
  else delete body.holdNetworkAfterInjection
  // E-032: anything else a newer version keeps in twoPerson stays.
  {
    const { projects: _p, ...rest } = (d.saved.twoPerson as Record<string, unknown> | undefined) ?? {}
    const projects = [...new Set(v.twoPerson.split(/\r?\n/).map((p) => p.trim()).filter(Boolean))].slice(0, 50)
    const tp = { ...rest, ...(projects.length ? { projects } : {}) }
    if (Object.keys(tp).length) body.twoPerson = tp
    else delete body.twoPerson
  }
  // E-018: anything else a newer version keeps in honeytokens stays.
  {
    const { enabled: _e, ...rest } = (d.saved.honeytokens as Record<string, unknown> | undefined) ?? {}
    const ht = { ...rest, ...(v.decoys ? { enabled: true } : {}) }
    if (Object.keys(ht).length) body.honeytokens = ht
    else delete body.honeytokens
  }
  if (v.remoteStart) delete body.remoteStart
  else body.remoteStart = false
  // E-094: saved only when a channel waits; all at once is no setting at all.
  if (v.ladPhone === "0" && v.ladPush === "0") delete body.escalationLadder
  else
    body.escalationLadder = {
      ...(d.saved.escalationLadder ?? {}),
      phoneAfterMinutes: Number(v.ladPhone),
      pushAfterMinutes: Number(v.ladPush),
      ...(v.ladHere ? { onlyWhenHere: true } : { onlyWhenHere: undefined }),
    }
  // A name the Host accepts, or none: half-typed or odd names are not saved.
  if (STYLE_NAME.test(v.style.trim())) body.outputStyle = v.style.trim()
  else delete body.outputStyle
  // Pull requests: only what differs from the defaults is written; anything a newer version keeps there stays.
  const { branchPrefix: _bp, create: _cr, draft: _dr, fixChecks: _fc, ...prKeep } =
    d.saved.pullRequests ?? {}
  const prefix = v.prPrefix.trim()
  const pr = {
    ...prKeep,
    ...(prefix && prefix !== "codehouse/" && BRANCH_PREFIX.test(prefix)
      ? { branchPrefix: prefix }
      : {}),
    ...(v.prCreate ? { create: true } : {}),
    ...(v.prDraft ? {} : { draft: false }),
    ...(v.prFix ? { fixChecks: true } : {}),
  }
  if (Object.keys(pr).length) body.pullRequests = pr
  else delete body.pullRequests
  if (v.browser) body.browserTools = true
  else delete body.browserTools
  // Beside the project is the default and is not written; anything a newer version keeps there stays.
  const { where: _w2, folder: _f2, ...wtKeep } = d.saved.worktreeLocation ?? { where: "beside" }
  const folder = v.wtFolder.trim().replace(/[\\/]+$/, "")
  if (v.wtWhere === "beside" && !Object.keys(wtKeep).length) delete body.worktreeLocation
  else if (v.wtWhere === "folder" && !folder) delete body.worktreeLocation
  else
    body.worktreeLocation = {
      ...wtKeep,
      where: v.wtWhere,
      ...(v.wtWhere === "folder" ? { folder } : {}),
    }
  if (v.telFile || v.telEndpoint.trim())
    body.telemetry = {
      ...(d.saved.telemetry ?? {}),
      file: v.telFile,
      ...(v.telEndpoint.trim() ? { endpoint: v.telEndpoint.trim() } : {}),
    }
  else delete body.telemetry
  if (body.telemetry && !v.telEndpoint.trim())
    delete (body.telemetry as { endpoint?: string }).endpoint
  // Absent is 95%, so the default is not written; a percentage is kept beside off for an older reader.
  const { off: _o, ...pauseKeep } = d.saved.planLimitPause ?? { percent: 95 }
  const { noAutoResume: _r, ...pauseRest } = pauseKeep as {
    noAutoResume?: boolean
    percent: number
  }
  if (v.plPause === "95" && v.plResume && !d.saved.planLimitPause) delete body.planLimitPause
  else
    body.planLimitPause = {
      ...pauseRest,
      ...(v.plPause === "off" ? { off: true } : { percent: Number(v.plPause) }),
      ...(v.plResume ? {} : { noAutoResume: true }),
    }
  return body
}

const same = (a: Values, b: Values) => JSON.stringify(a) === JSON.stringify(b)

/** What each setting is until you change it: the Host's own defaults, so a changed group can say so. */
export const DEFAULT_VALUES: Values = {
  org: "",
  roots: "",
  projects: "",
  quiet: false,
  qStart: "22:00",
  qEnd: "07:00",
  qTz: "Europe/London",
  qPhone: false,
  phoneMin: 10,
  hardMin: 30,
  digestOn: true,
  digestAt: "08:00",
  batchMinutes: "",
  reviewCapacity: "",
  egressStrict: false,
  egressHosts: "",
  restoreFirst: "",
  terms: "",
  writeUk: true,
  writeDashes: true,
  teamKeys: "",
  packKeys: "",
  writeTerms: "",
  writeBanned: "",
  cpEsc: true,
  cpBurst: true,
  ecTurns: "200",
  plPause: "95",
  plResume: true,
  memPoint: "off",
  ladPhone: "0",
  ladPush: "0",
  ladHere: false,
  tlOn: false,
  batPause: false,
  slowFast: false,
  holdNet: false,
  decoys: false,
  twoPerson: "",
  remoteStart: true,
  onePassword: false,
  psOn: true,
  cmText: "",
  settleDays: "3",
  priceText: "",
  tiAll: false,
  rbPoints: "",
  storm: "8",
  tiProjects: "",
  licences: "",
  evDays: "90",
  dcProjects: "",
  dcDefault: "internal",
  effortCap: "",
  maxSessions: "",
  spendCap: "",
  style: "",
  wtWhere: "beside",
  wtFolder: "",
  prPrefix: "codehouse/",
  prCreate: false,
  prDraft: true,
  prFix: false,
  browser: false,
  telFile: false,
  telEndpoint: "",
  ecUsd: "500",
  logDays: "7",
  traces: false,
  tracePort: "4318",
  egress: false,
  egressAllow: "",
  egressUpstream: "",
  lsp: "",
  dap: "",
  pub: "",
  instr: "",
  callMe: "",
  work: "",
  awake: true,
  screenOn: true,
  phoneAlerts: "all", // Mac fork
  recap: true,
  titles: true,
  github: false,
  containers: false,
  containerImage: "",
  statusOn: false,
  statusUrl: "",
  titleInstr: "",
  handoff: "edge",
  edgeProfile: "Default",
  appLink: false,
}
const differs = (v: Values, keys: Array<keyof Values>) =>
  keys.some((k) => v[k] !== DEFAULT_VALUES[k])

/**
 * The sections, in groups and in order, as in Claude's desktop app (owner, 4 Nov): your preferences, this computer,
 * and what you add. The one you last used is kept.
 */
export const SECTION_GROUPS = [
  [
    "Preferences",
    [
      ["general", "General"],
      ["account", "Account and plan"],
      ["privacy", "Privacy"],
      ["safety", "Safety"],
      ["usage", "Usage"],
      ["capabilities", "Capabilities"],
      ["sessions", "Sessions"],
      ["phone", "Phone and notifications"],
    ],
  ],
  [
    "This computer",
    [
      ["system", "System"],
      ["updates", "Updates"],
      ["changelog", "Changelog"],
      ["developer", "Developer"],
    ],
  ],
  [
    // Persona round, 20 Dec: UK spelling (the Mac's grouping, in the house's words).
    "Customise",
    [
      ["skills", "Skills"],
      ["connectors", "Connectors"],
      ["plugins", "Plugins"],
    ],
  ],
] as const
type SectionEntry = (typeof SECTION_GROUPS)[number][1][number]
export const SECTIONS: readonly SectionEntry[] = SECTION_GROUPS.flatMap(
  ([, list]) => list as readonly SectionEntry[],
)
type SectionId = SectionEntry[0]
function readSection(): SectionId {
  try {
    const k = localStorage.getItem(SECTION_KEY)
    return SECTIONS.find(([id]) => id === k)?.[0] ?? "general"
  } catch {
    return "general"
  }
}

/** Which section is open and what is typed in the search box, for the groups to follow. */
const SettingsView = createContext<{
  query: string
  section: SectionId
  /** A group says whether it matches the search, so the page can say when none does. */
  report: (group: string, hit: boolean) => void
}>({
  query: "",
  section: "general",
  report: () => undefined,
})

/**
 * One group of settings. It shows while its section is open, or, while you search, when anything in it matches by
 * its title, a label or its help text. A group that differs from its defaults says so.
 */
function Group({
  section,
  title,
  gap,
  changed,
  keywords,
  children,
}: {
  section: SectionId
  title: string
  gap: string
  changed?: boolean
  /**
   * Persona round, 20 Dec: words search finds the group by besides its text, for a part that loads after the page
   * (the local models card), whose words were not there when the group was checked.
   */
  keywords?: string
  children: React.ReactNode
}) {
  const { query, section: open, report } = useContext(SettingsView)
  const ref = useRef<HTMLFieldSetElement>(null)
  const [hit, setHit] = useState(true)
  // N25 (owner, 30 Dec: "Accessing codehouse settings pages is slow and shows loading quite often"): every group's parts
  // were made at once, hidden, so opening Settings asked the Host about twenty things together, some of them slow (a
  // PowerShell query, CNW and GitHub over the network, unsealing files). A group's parts are now made the first time its
  // section opens, or while you search (search reads their words), and kept from then on.
  const wanted = Boolean(query) || section === open
  const [made, setMade] = useState(wanted)
  useEffect(() => {
    if (wanted) setMade(true)
  }, [wanted])
  // Persona round, 22 Dec: each group reports under its own id. By title, the two groups called Memory overwrote each
  // other's answer whenever a search matched one and not the other, and the page drew itself again without end.
  const id = useId()
  useEffect(() => {
    const now = !query || `${ref.current?.textContent ?? ""} ${keywords ?? ""}`.toLowerCase().includes(query)
    setHit(now)
    report(id, now)
  })
  // Persona round, 20 Dec: a part that loads after the page (updates, pairing, local models) is checked again when its
  // words arrive, while you search.
  useEffect(() => {
    const el = ref.current
    if (!query || !el || typeof MutationObserver === "undefined") return
    const watch = new MutationObserver(() => {
      const now = `${el.textContent ?? ""} ${keywords ?? ""}`.toLowerCase().includes(query)
      setHit(now)
      report(id, now)
    })
    watch.observe(el, { childList: true, subtree: true, characterData: true })
    return () => watch.disconnect()
  }, [query, keywords, id, report])
  return (
    <fieldset
      ref={ref}
      hidden={query ? !hit : section !== open}
      // Persona round, 20 Dec: while searching, a group whose title has the words comes before one that only mentions
      // them in its help ("leaves" found Output style before What leaves this computer).
      style={query && title.toLowerCase().includes(query) ? { order: -1 } : undefined}
      className={`m-0 grid ${gap} border-0 p-0`}
    >
      <legend className="mb-1 text-sm font-semibold">
        {title}
        {changed ? (
          <span className="ml-2 text-xs font-normal text-acc">Changed from the default</span>
        ) : null}
      </legend>
      {made || wanted ? children : null}
    </fieldset>
  )
}

/** How long a switch waits before saving, so a few quick clicks make one save and one toast. */
const SETTLE_MS = 300

/**
 * Settings save as you change them (owner, 29 Oct): a switch or a choice at once, a typed field when you leave it
 * or press Enter. Each save says so in a toast; the newest replaces the last.
 */
export function Settings() {
  const [data, setData] = useState<SettingsData>()
  const [error, setError] = useState<string>()
  const [errors, setErrors] = useState<string[]>()
  // D-024: a save that stops a project being strict about its tests asks for its phrase, then applies after the wait.
  const [looseAsk, setLooseAsk] = useState<{ ask: LooseningAsk; what: string }>()
  const [looseWaiting, setLooseWaiting] = useState(0)
  const [restart, setRestart] = useState(false)
  const [restarting, setRestarting] = useState<{ busy: boolean; error?: string }>({ busy: false })

  /** Restart Codehouse now: the window app closes and opens it again. Open sessions stop, as with an update. */
  async function restartNow() {
    setRestart(true)
    setRestarting({ busy: true })
    const r = await send({ type: "restart" })
    if (!r.ok)
      setRestarting({
        busy: false,
        error: r.error?.message ?? "Codehouse could not restart itself.",
      })
  }
  const [v, setV] = useState<Values>()
  // The last values the Host accepted, and the latest on screen, for saves that run after a render.
  const saved = useRef<Values>(undefined)
  const latest = useRef<Values>(undefined)
  const dataRef = useRef<SettingsData>(undefined)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const notify = useStore((s) => s.notify)
  const appVersion = useStore((s) => s.update?.current)
  const setNotify = useStore((s) => s.setNotify)
  const [section, setSectionState] = useState<SectionId>(readSection)
  const [search, setSearch] = useState("")
  const query = search.trim().toLowerCase()
  // Which groups match the search, as they report it.
  const hits = useRef(new Map<string, boolean>())
  const [, bump] = useState(0)
  const report = (group: string, hit: boolean) => {
    if (hits.current.get(group) === hit) return
    hits.current.set(group, hit)
    bump((n) => n + 1)
  }
  const nothing = Boolean(query) && ![...hits.current.values()].some(Boolean)
  const setSection = (id: SectionId) => {
    setSectionState(id)
    setSearch("")
    try {
      localStorage.setItem(SECTION_KEY, id)
    } catch {
      // storage blocked: the section lasts until the window closes
    }
  }

  useEffect(() => {
    void (async () => {
      const r = await api<SettingsData>("GET", "/api/settings")
      if (!r.ok || !r.data) return setError(r.error ?? "Settings could not be read")
      const start = valuesOf(r.data)
      dataRef.current = r.data
      saved.current = start
      latest.current = start
      setData(r.data)
      setV(start)
    })()
    return () => clearTimeout(timer.current)
  }, [])

  /** Saves what is on screen now, if it changed. Saves run one at a time, in order. */
  function save(what: string, loosen?: string) {
    queue.current = queue.current.then(async () => {
      const d = dataRef.current
      const now = latest.current
      if (!d || !now || (saved.current && same(now, saved.current))) return
      const body = bodyOf(d, now)
      const r = await api<{ restartRequired: boolean; pending?: unknown }>("PUT", `/api/settings${loosen ? `?loosen=${encodeURIComponent(loosen)}` : ""}`, body)
      const loose = looseningIn(r.detail)
      if (loose) {
        setLooseAsk({ ask: loose, what })
        return
      }
      setLooseAsk(undefined)
      if (r.data?.pending) {
        setLooseWaiting((n) => n + 1)
        toast("A project stops being strict about its tests in 10 minutes, unless you cancel it", { id: "loosening" })
      }
      if (!r.ok) {
        const why = r.errors ?? [r.error ?? "The settings were not saved"]
        setErrors(why)
        toast.error(`${what} not saved: ${why[0]}`, { id: "settings" })
        return
      }
      // T-016: the pickers offer your own models at once.
      setCustomModels(body.customModels)
      saved.current = now
      dataRef.current = { ...d, saved: body as Partial<Config> }
      setErrors(undefined)
      const needsRestart = r.data?.restartRequired === true
      if (needsRestart) setRestart(true)
      if (needsRestart)
        toast(`${what} saved. It takes effect when Codehouse restarts.`, {
          id: "settings",
          action: { label: "Restart now", onClick: () => void restartNow() },
        })
      else toast(`${what} saved`, { id: "settings" })
    })
  }

  /** Changes the form without saving: typing in a field. */
  function edit(patch: Partial<Values>) {
    const next = { ...(latest.current as Values), ...patch }
    latest.current = next
    setV(next)
  }
  /** Changes the form and saves it shortly: a switch, a choice or a time. */
  function change(patch: Partial<Values>, what: string) {
    edit(patch)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => save(what), SETTLE_MS)
  }
  /** Saves a typed field now: when you leave it or press Enter. */
  function commit(what: string) {
    clearTimeout(timer.current)
    save(what)
  }
  const typed = (what: string) => ({
    onBlur: () => commit(what),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault()
        commit(what)
      }
    },
  })

  if (error)
    return (
      <p role="alert" className="p-6 font-semibold text-sev">
        {error}
      </p>
    )
  if (!data || !v) return <p className="p-6 text-mut">Loading…</p>

  const orgChanged = differs(v, ["org", "roots", "projects"])
  const phoneChanged = v.quiet || differs(v, ["phoneMin", "hardMin"])
  const digestChanged =
    differs(v, ["digestOn"]) || (v.digestOn && v.digestAt !== DEFAULT_VALUES.digestAt)
  const extremeChanged = differs(v, ["ecTurns", "ecUsd"])
  const pauseChanged = differs(v, ["plPause", "plResume"])
  const memChanged = differs(v, ["memPoint"])
  const ladChanged = differs(v, ["ladPhone", "ladPush", "ladHere"])
  const tlChanged = differs(v, ["tlOn"])
  const batChanged = differs(v, ["batPause"])
  const slowChanged = differs(v, ["slowFast"])
  const holdChanged = differs(v, ["holdNet"])
  const decoysChanged = differs(v, ["decoys"])
  const twoChanged = differs(v, ["twoPerson"])
  const remoteStartChanged = differs(v, ["remoteStart"])
  const psChanged = differs(v, ["psOn"])
  const cmChanged = differs(v, ["cmText"])
  const settleChanged = differs(v, ["settleDays"])
  const priceChanged = differs(v, ["priceText"])
  const priceErrors = parsePricing(v.priceText).errors
  const cmErrors = parseModels(v.cmText).errors
  const tiChanged = differs(v, ["tiAll", "tiProjects"])
  const rbChanged = differs(v, ["rbPoints"])
  const stormChanged = differs(v, ["storm"])
  const licChanged = differs(v, ["licences"])
  const evChanged = differs(v, ["evDays"])
  const dcChanged = differs(v, ["dcProjects", "dcDefault"])
  const effortChanged = differs(v, ["effortCap"])
  const styleChanged = differs(v, ["style"])
  const worktreeChanged = differs(v, ["wtWhere", "wtFolder"])
  const prChanged = differs(v, ["prPrefix", "prCreate", "prDraft", "prFix"])
  const browserChanged = differs(v, ["browser"])
  const limitChanged = differs(v, ["maxSessions", "spendCap"])
  const telemetryChanged = differs(v, ["telFile", "telEndpoint"])
  const instrChanged = differs(v, ["instr"])
  const profileChanged = differs(v, ["callMe", "work"])
  const privacyChanged = differs(v, ["terms"])
  const writingChanged = differs(v, ["writeUk", "writeDashes", "writeTerms", "writeBanned"])
  const checkpointsChanged = differs(v, ["cpEsc", "cpBurst"])
  const sectionChanged: Partial<Record<SectionId, boolean>> = {
    account: orgChanged || profileChanged,
    sessions: extremeChanged || checkpointsChanged || instrChanged,
    phone: phoneChanged || digestChanged,
    privacy: privacyChanged,
    safety: slowChanged || holdChanged,
  }

  return (
    <div className="sheet mx-auto grid max-w-[1040px] gap-0 p-6" aria-label="Settings">
      <h1 className="m-0">Settings</h1>
      {/* T-067: what your organisation manages, before any setting. */}
      <ManagedNote />
      <p className="m-0 text-mut">
        Changes save as you make them. A typed setting saves when you leave the box or press Enter.
      </p>
      {restart ? (
        <RestartPrompt
          onLater={() => setRestart(false)}
          onRestart={() => void restartNow()}
          state={restarting}
        />
      ) : null}
      <LooseningList refresh={looseWaiting} />
      {looseAsk ? <LooseningConfirm ask={looseAsk.ask} busy={false} onConfirm={(p) => save(looseAsk.what, p)} /> : null}
      {errors?.length ? (
        <ul role="alert" className="m-0 font-semibold text-sev">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      ) : null}

      <div className="mt-4 grid items-start gap-6 md:grid-cols-[210px_minmax(0,1fr)]">
        <div className="grid gap-3 md:sticky md:top-4">
          <input
            type="search"
            className="field"
            aria-label="Search settings"
            placeholder="Search settings"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <nav aria-label="Settings sections" className="settings-nav grid gap-0.5">
            {SECTION_GROUPS.map(([heading, list]) => (
              <div key={heading} role="group" aria-label={heading} className="grid gap-0.5">
                <span className="settings-nav-heading" aria-hidden="true">
                  {heading}
                </span>
                {list.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-current={!query && section === id ? "page" : undefined}
                    onClick={() => setSection(id)}
                  >
                    <span>{label}</span>
                    {sectionChanged[id] ? (
                      // UX audit, 18 Dec: says what it means.
                      <span className="text-xs text-acc" title="Some settings here are not the defaults">Not default</span>
                    ) : null}
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </div>
        <SettingsView.Provider value={{ query, section, report }}>
          <div className="grid gap-5">
            <Group
              section="account"
              title="Organisation and workspaces"
              gap="gap-3"
              changed={orgChanged}
            >
              <Field
                label="Expected organisation"
                help="Sessions refuse to start unless the signed-in account belongs to this organisation. For example: ACN - Premium."
              >
                <input
                  className="field"
                  value={v.org}
                  onChange={(e) => edit({ org: e.target.value })}
                  {...typed("Expected organisation")}
                />
              </Field>
              <Field
                label="Where new projects go"
                help="Start a session without choosing a folder and the project gets a new folder in here, named from your first prompt. It counts as one of your workspace folders. For example C:\dev. Restart Codehouse after changing it."
              >
                <span className="flex flex-wrap gap-2">
                  <input
                    className="field mono min-w-[260px] flex-1"
                    value={v.projects}
                    onChange={(e) => edit({ projects: e.target.value })}
                    spellCheck={false}
                    {...typed("Projects folder")}
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => {
                      const r = await api<{ path: string | null }>("POST", "/api/pick-folder", {
                        start: v.projects.trim(),
                      })
                      if (r.ok && r.data?.path) change({ projects: r.data.path }, "Projects folder")
                      else if (!r.ok)
                        toast.error(
                          r.error ?? "The folder window could not open. Type the folder instead.",
                          {
                            id: "settings",
                          },
                        )
                    }}
                  >
                    Choose a folder...
                  </button>
                </span>
              </Field>
              <Field
                label="Workspace roots"
                help={`One folder per line. Leave empty to use the rules file${data.workspaceRootsInEffect.length ? ` (now: ${data.workspaceRootsInEffect.join(", ")})` : ""}. Saves when you leave the box.`}
              >
                <textarea
                  className="field mono"
                  rows={3}
                  value={v.roots}
                  onChange={(e) => edit({ roots: e.target.value })}
                  onBlur={() => commit("Workspace roots")}
                  spellCheck={false}
                />
              </Field>
            </Group>

            {/* Mac fork (owner, 12 Nov): the phone told of decisions only, as ntfy is. First in the section. */}
            <Group
              section="phone"
              title="Phone notifications"
              gap="gap-2"
              changed={v.phoneAlerts !== "all"}
            >
              <p className="m-0 text-xs text-mut">
                What the Relay sends to your iPhone. Every request also waits here on this computer.
                ntfy and Slack, if you use them, only ever send decisions.
              </p>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="phone-alerts"
                  checked={v.phoneAlerts === "decisions"}
                  onChange={() => change({ phoneAlerts: "decisions" }, "Phone notifications")}
                />
                <span>
                  Decisions waiting for you, and a finished queue
                  <span className="block text-xs text-mut">
                    A permission, a plan or a question to answer, as ntfy does, and Claude saying it has
                    finished its build queue. Sessions finishing, notes from Claude, the digest and alerts
                    stay on this computer.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="phone-alerts"
                  checked={v.phoneAlerts === "all"}
                  onChange={() => change({ phoneAlerts: "all" }, "Phone notifications")}
                />
                <span>
                  Everything
                  <span className="block text-xs text-mut">
                    Decisions, and also sessions finishing, notes from Claude, the digest and
                    alerts such as a paused or stopped session.
                  </span>
                </span>
              </label>
            </Group>

            <Group
              section="phone"
              title="Quiet hours and timeouts"
              gap="gap-3"
              changed={phoneChanged}
            >
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.quiet}
                  onChange={(e) => change({ quiet: e.target.checked }, "Quiet hours")}
                />
                Hold phone notifications during quiet hours
              </label>
              {v.quiet ? (
                <div className="grid grid-cols-3 gap-3 max-[700px]:grid-cols-1">
                  <Field label="From">
                    <input
                      className="field"
                      type="time"
                      value={v.qStart}
                      onChange={(e) =>
                        e.target.value && change({ qStart: e.target.value }, "Quiet hours")
                      }
                      required
                    />
                  </Field>
                  <Field label="Until">
                    <input
                      className="field"
                      type="time"
                      value={v.qEnd}
                      onChange={(e) =>
                        e.target.value && change({ qEnd: e.target.value }, "Quiet hours")
                      }
                      required
                    />
                  </Field>
                  <Field label="Time zone">
                    <input
                      className="field"
                      value={v.qTz}
                      onChange={(e) => edit({ qTz: e.target.value })}
                      {...typed("Time zone")}
                      required
                    />
                  </Field>
                  <label className="col-span-3 flex items-center gap-2 max-[700px]:col-span-1">
                    <input
                      type="checkbox"
                      checked={v.qPhone}
                      onChange={(e) => change({ qPhone: e.target.checked }, "Quiet hours")}
                    />
                    Still tell the phone during quiet hours
                  </label>
                </div>
              ) : null}
              <div className="grid grid-cols-2 gap-3 max-[700px]:grid-cols-1">
                <Field label="Phone request expires after (minutes)" help="At least 1 minute.">
                  <input
                    className="field"
                    type="number"
                    min={1}
                    step={1}
                    value={v.phoneMin}
                    onChange={(e) => edit({ phoneMin: Number(e.target.value) })}
                    {...typed("Phone expiry")}
                  />
                </Field>
                <Field
                  label="Desktop request times out after (minutes)"
                  help="An unanswered request is then denied."
                >
                  <input
                    className="field"
                    type="number"
                    min={1}
                    step={1}
                    value={v.hardMin}
                    onChange={(e) => edit({ hardMin: Number(e.target.value) })}
                    {...typed("Desktop timeout")}
                  />
                </Field>
              </div>
            </Group>

            <Group
              section="sessions"
              title="Instructions for every session"
              gap="gap-2"
              changed={instrChanged}
            >
              <Field
                label="What every session is told when it starts"
                help="In your own words, for example how you like answers. Up to 8000 characters. A session also gets its project's and its own instructions after these. Takes effect for sessions started from now on."
              >
                <textarea
                  className="field"
                  rows={5}
                  maxLength={8000}
                  value={v.instr}
                  onChange={(e) => edit({ instr: e.target.value })}
                  onBlur={() => commit("Instructions")}
                />
              </Field>
            </Group>

            <Group section="sessions" title="Session titles" gap="gap-2" changed={differs(v, ["titles", "titleInstr"])}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.titles}
                  onChange={(e) => change({ titles: e.target.checked }, "Session titles")}
                />
                Have Claude name a session after its first turn
              </label>
              <Field
                label="How you like titles"
                help="For example: start with the ticket number, or name the part of the code. Up to 300 characters."
              >
                <input
                  className="field"
                  maxLength={300}
                  value={v.titleInstr}
                  onChange={(e) => edit({ titleInstr: e.target.value })}
                  onBlur={() => commit("Session titles")}
                />
              </Field>
              <p className="m-0 text-xs text-mut">
                A small model reads what you first said and what Claude first replied, with your private words taken
                out, and writes a title of a few words. It has no tools and is recorded in the audit log. A title you
                gave yourself is never changed, a session on a model on this computer is never sent, and Name it again
                in a session's menu asks once more.
              </p>
            </Group>

            <Group
              section="sessions"
              title="Max approval"
              gap="gap-3"
              changed={extremeChanged}
              keywords="carry on carrying on keep going automatic turns spending limit build queue"
            >
              <p className="m-0 text-xs text-mut">
                A session in Max approval carries on by itself until Claude says its build queue
                is empty. It also stops when two turns in a row do no work, when you press Stop, or
                at these limits after each message of yours.
              </p>
              <div className="grid grid-cols-2 gap-3 max-[700px]:grid-cols-1">
                <Field label="Most automatic turns">
                  <select
                    className="field"
                    value={v.ecTurns}
                    onChange={(e) => change({ ecTurns: e.target.value }, "Max approval")}
                  >
                    {withCurrent(CARRY_TURNS, v.ecTurns).map((n) => (
                      <option key={n} value={n}>
                        {n === "none" ? "No limit" : `${n} turns`}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Most spending">
                  <select
                    className="field"
                    value={v.ecUsd}
                    onChange={(e) => change({ ecUsd: e.target.value }, "Max approval")}
                  >
                    {withCurrent(CARRY_USD, v.ecUsd).map((n) => (
                      <option key={n} value={n}>
                        {n === "none" ? "No limit" : `${Number(n).toLocaleString("en-GB")}`}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </Group>

            <Group section="sessions" title="Routines" gap="gap-2">
              <RoutinesPanel />
            </Group>

            <Group section="sessions" title="Autonomy" gap="gap-2">
              <AutonomyPanel />
            </Group>

            <Group section="sessions" title="Command line" gap="gap-2">
              <CliAccessPanel />
            </Group>

            <Group section="sessions" title="How many at once" gap="gap-2" changed={limitChanged}>
              <Field
                label="Most sessions and chats open at once"
                help="Each one runs its own Claude Code, which uses processor and memory however its own level is set. At the limit a new one is refused until you close one; those already open are not touched, and ones coming back after a restart still come back."
              >
                <select
                  className="field"
                  value={v.maxSessions}
                  onChange={(e) => change({ maxSessions: e.target.value }, "How many at once")}
                >
                  <option value="">No limit</option>
                  {["2", "4", "6", "8", "12", "16"].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Most spending a day, over every session"
                help="Only money really spent: extra usage beyond your plan, and models through a gateway that charge. Work inside your plan costs nothing more, so it never counts; the plan limit has its own pause. At the limit every session pauses until midnight, or until you raise it; Start now starts one sooner."
              >
                <select
                  className="field"
                  value={v.spendCap}
                  onChange={(e) => change({ spendCap: e.target.value }, "How many at once")}
                >
                  <option value="">No limit</option>
                  {withCurrent(["10", "25", "50", "100", "250", "500"], v.spendCap || "10").map(
                    (n) => (
                      <option key={n} value={n}>
                        ${n}
                      </option>
                    ),
                  )}
                </select>
              </Field>
            </Group>

            <Group section="sessions" title="Output style" gap="gap-2" changed={styleChanged}>
              <OutputStyleField
                value={v.style}
                onChange={(style) => change({ style }, "Output style")}
                onType={(style) => edit({ style })}
                onDone={() => commit("Output style")}
              />
            </Group>

            <Group
              section="sessions"
              title="Worktree location"
              gap="gap-2"
              changed={worktreeChanged}
            >
              <Field
                label="Where new worktrees go"
                help="A session started in a worktree works in a separate copy of its project, on a branch of its own. Beside the project puts it in a folder next to the project's own. Inside the project puts it in the project's .codehouse folder, kept out of git on this computer; tools that search the whole project may see it. A folder you choose must be inside your workspace folders, or a session there could change nothing."
              >
                <select
                  className="field"
                  value={v.wtWhere}
                  onChange={(e) =>
                    change({ wtWhere: e.target.value as Values["wtWhere"] }, "Worktree location")
                  }
                >
                  <option value="beside">Beside the project</option>
                  <option value="inside">Inside the project</option>
                  <option value="folder">A folder you choose</option>
                </select>
              </Field>
              {v.wtWhere === "folder" ? (
                <Field
                  label="Worktree folder"
                  help="Each project's worktrees go in a folder named after it in here, for example C:\dev\worktrees."
                >
                  <span className="flex flex-wrap gap-2">
                    <input
                      className="field mono min-w-[260px] flex-1"
                      value={v.wtFolder}
                      onChange={(e) => edit({ wtFolder: e.target.value })}
                      spellCheck={false}
                      {...typed("Worktree location")}
                    />
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        const r = await api<{ path: string | null }>("POST", "/api/pick-folder", {
                          start: v.wtFolder.trim(),
                        })
                        if (r.ok && r.data?.path)
                          change({ wtFolder: r.data.path }, "Worktree location")
                        else if (!r.ok)
                          toast.error(
                            r.error ?? "The folder window could not open. Type the folder instead.",
                            { id: "settings" },
                          )
                      }}
                    >
                      Choose a folder...
                    </button>
                  </span>
                </Field>
              ) : null}
            </Group>

            <Group section="sessions" title="Viewer" gap="gap-2">
              <ViewerSetting />
            </Group>

            {/* T-071: your own keys for Codehouse's commands. */}
            <Group section="sessions" title="Keyboard shortcuts" gap="gap-2">
              <ShortcutSettings />
            </Group>

            <Group section="sessions" title="Browser tools" gap="gap-2" changed={browserChanged}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.browser}
                  onChange={(e) => change({ browser: e.target.checked }, "Browser tools")}
                />
                Let coding sessions look at pages on this computer to check their work
              </label>
              <p className="m-0 text-[13px] text-mut">
                Claude gets a picture of a page a server on this computer shows (localhost only), and
                its text with your private words taken out. Pictures cannot be redacted. Edge takes
                each picture out of sight, in a profile made for it and removed straight after; a look
                takes about 20 seconds. Claude cannot click or type into the page. Applies to sessions
                started from now on; chats never have it.
              </p>
            </Group>

            <Group section="sessions" title="Pull requests" gap="gap-2" changed={prChanged}>
              <Field
                label="Branch prefix"
                help="What the name of each new worktree's branch starts with, for example your initials and a slash. Letters, numbers, dots, dashes, underscores and slashes."
              >
                <input
                  className="field mono"
                  value={v.prPrefix}
                  maxLength={40}
                  spellCheck={false}
                  onChange={(e) => edit({ prPrefix: e.target.value })}
                  aria-invalid={v.prPrefix.trim() !== "" && !BRANCH_PREFIX.test(v.prPrefix.trim())}
                  {...typed("Pull requests")}
                />
              </Field>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.prCreate}
                  onChange={(e) => change({ prCreate: e.target.checked }, "Pull requests")}
                />
                Open a pull request when a session in a worktree finishes its work
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.prDraft}
                  disabled={!v.prCreate}
                  onChange={(e) => change({ prDraft: e.target.checked }, "Pull requests")}
                />
                As a draft
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.prFix}
                  disabled={!v.prCreate}
                  onChange={(e) => change({ prFix: e.target.checked }, "Pull requests")}
                />
                Fix checks that fail on it (up to three tries, then it tells you)
              </label>
              <p className="m-0 text-[13px] text-mut">
                Claude pushes the session's own branch and opens the pull request with gh. Each push
                and each gh command asks you first, as always, unless Max approval is on for that
                session. Sessions not in a worktree are never asked to push.
              </p>
            </Group>

            <Group section="sessions" title="Effort" gap="gap-2" changed={effortChanged}>
              <Field
                label="Most effort a session may use"
                help="Higher effort thinks longer and uses more of your plan. Sessions started above this run at it, and the picker under each prompt box offers nothing higher. Models on this computer have no effort setting."
              >
                <select
                  className="field"
                  value={v.effortCap}
                  onChange={(e) => change({ effortCap: e.target.value }, "Effort")}
                >
                  <option value="">No limit</option>
                  {EFFORTS.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </Field>
            </Group>

            <Group section="sessions" title="Risk budget" gap="gap-2" changed={rbChanged}>
              <Field
                label="Points each session may spend on what is approved without you"
                help="Off unless you set it. An approval given without you (Max approval, or Claude Code by itself in Auto or Accept edits) spends 1 point at Moderate risk and 3 at High. When a session has none left, an Extreme session pauses until you start it again, and any other goes back to Manual. Your own message fills it again. Your own approvals spend nothing."
              >
                <select
                  className="field"
                  value={v.rbPoints}
                  onChange={(e) => change({ rbPoints: e.target.value }, "Risk budget")}
                >
                  {withCurrent(["", "3", "5", "10", "20", "50"], v.rbPoints).map((n) => (
                    <option key={n} value={n}>
                      {n === "" ? "No budget (off)" : `${n} points`}
                    </option>
                  ))}
                </select>
              </Field>
            </Group>

            <Group section="sessions" title="Storm brake" gap="gap-2" changed={stormChanged}>
              <Field
                label="Pause a session that sends you this many requests within five minutes"
                help="On unless you switch it off. A burst of requests is how a bad call gets allowed by a tired person, so Codehouse pauses the session at the end of its turn, with one notice of what it asked, and it starts again only when you start it. Requests Max approval answers by itself are not counted. It only pauses, and never allows anything."
              >
                <select className="field" value={v.storm} onChange={(e) => change({ storm: e.target.value }, "Storm brake")}>
                  {withCurrent(["off", "5", "8", "12", "20"], v.storm).map((n) => (
                    <option key={n} value={n}>
                      {n === "off" ? "Off" : `${n} requests${n === "8" ? " (the default)" : ""}`}
                    </option>
                  ))}
                </select>
              </Field>
            </Group>

            <Group section="sessions" title="Test integrity" gap="gap-2" changed={tiChanged}>
              <p className="m-0 text-[13px] text-mut">
                A change that weakens a project's tests (an assertion taken out, a skip added, an
                expected value changed, a test file deleted, a coverage threshold lowered, or a flag
                that hides a failure) always comes to you, except in Max approval, where it is
                approved and the session says the tests were weakened.
              </p>
            </Group>

            <Group section="sessions" title="Data classification" gap="gap-2" changed={dcChanged}>
              <p className="m-0 text-[13px] text-mut">
                How sensitive each project's content is. Carrying a chat on with another model is
                refused when that model's card, under Where your words go, does not allow it: a model
                with no card, or one not checked recently, may be handed internal content at most.
              </p>
              <Field label="Every other project is">
                <select className="field" value={v.dcDefault} onChange={(e) => change({ dcDefault: e.target.value }, "Data classification")}>
                  <option value="public">Public</option>
                  <option value="internal">Internal</option>
                  <option value="confidential">Confidential</option>
                  <option value="restricted">Restricted</option>
                </select>
              </Field>
              <Field label="Projects, one to a line" help="The folder name, a colon, and public, internal, confidential or restricted. For example: payroll: confidential">
                <textarea
                  className="field mono min-h-[4.5rem]"
                  value={v.dcProjects}
                  onChange={(e) => change({ dcProjects: e.target.value }, "Data classification")}
                />
              </Field>
            </Group>

            <Group section="sessions" title="Licences" gap="gap-2" changed={licChanged}>
              <p className="m-0 text-[13px] text-mut">
                A dependency a session adds that the project does not use yet has its licence read
                from this computer (the project's packages, and the NuGet, Cargo and Python
                folders). A licence that is not on this list comes to you, even in Extreme
                approval, and so does one Codehouse cannot read. Your organisation's managed policy,
                when it sets a list, is used instead of this one.
              </p>
              <Field
                label="Licences allowed without asking, one to a line"
                help="SPDX names, such as MIT or Apache-2.0. A line such as npm:left-pad accepts that package whatever its licence. Empty: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD and Unlicense."
              >
                <textarea
                  className="field mono min-h-[4.5rem]"
                  value={v.licences}
                  onChange={(e) => change({ licences: e.target.value }, "Licences")}
                />
              </Field>
            </Group>

            <Group section="sessions" title="Evidence" gap="gap-2" changed={evChanged}>
              <Field
                label="Keep each change's evidence pack for this many days"
                help="A pack gathers what shows a change was done properly: the decisions and approvals, the commands and how they ended, the checked claims, the dependency changes and what the local analysis found. Older packs are removed when Codehouse starts. 90 by default."
              >
                <input
                  className="field w-28"
                  inputMode="numeric"
                  value={v.evDays}
                  onChange={(e) => change({ evDays: e.target.value.replace(/[^0-9]/g, "") }, "Evidence")}
                />
              </Field>
            </Group>

            <Group section="sessions" title="Settle finished sessions" gap="gap-2" changed={settleChanged}>
              <Field
                label="Archive a finished session by itself after"
                help="A session that has ended and not been touched for this long leaves the sidebar, as Archive does. Earlier sessions on Sessions still has it (Show archived). A pinned session never settles."
              >
                <select className="field w-48" value={v.settleDays} onChange={(e) => change({ settleDays: e.target.value }, "Settle finished sessions")}>
                  {withCurrent(["0", "1", "3", "7", "30"], v.settleDays).map((n) => (
                    <option key={n} value={n}>
                      {n === "0" ? "Never" : n === "1" ? "1 day" : `${n} days${n === "3" ? " (the default)" : ""}`}
                    </option>
                  ))}
                </select>
              </Field>
            </Group>

            <Group section="sessions" title="Your own models" gap="gap-2" changed={cmChanged}>
              <Field
                label="Models to offer beside Claude's, one to a line: id = Display name"
                help="For a newer model before Codehouse lists it, or one your gateway serves, for example claude-opus-5-5[1m] = Opus 5.5 (long). The id is given to Claude Code as you write it. A line with a built-in id renames it. At most 20."
              >
                <textarea
                  className="field mono"
                  rows={3}
                  value={v.cmText}
                  onChange={(e) => change({ cmText: e.target.value }, "Your own models")}
                />
              </Field>
              {cmErrors.length ? (
                <p role="alert" className="m-0 text-sm text-sev">{cmErrors.join(" ")} Nothing is saved until every line is right.</p>
              ) : null}
            </Group>

            <Group section="sessions" title="Suggested next prompt" gap="gap-2" changed={psChanged}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.psOn} onChange={(e) => change({ psOn: e.target.checked }, "Suggested next prompt")} />
                After each turn, suggest what to ask next in the empty prompt box (Tab fills it in; nothing is sent by itself)
              </label>
              <p className="m-0 text-sm text-mut">Claude Code makes it from the turn it has just done, so it costs almost nothing. It applies to sessions you start from now.</p>
            </Group>

            <Group section="sessions" title="Timeline" gap="gap-2" changed={tlChanged}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.tlOn} onChange={(e) => change({ tlOn: e.target.checked }, "Timeline")} />
                Sum up what each session did every ten minutes, for its Timeline
              </label>
              <p className="m-0 text-sm text-mut">
                Claude writes a few sentences from the session's messages and tool calls, with your redaction list applied
                first. It uses a little of your plan each time, and never runs for a model on this computer.
              </p>
              <p className="m-0 text-sm text-mut">
                Off unless you switch it on. Either way, each session&apos;s Audit trail (its calls and decisions, in the
                session&apos;s menu) is always there.
              </p>
            </Group>

            {/* O57 (owner, 26 Nov): the D-021 and U4 slow-downs, as a choice; off unless you switch it on. */}
            <Group section="safety" title="Slow down fast approvals" gap="gap-2" changed={slowChanged}>
              <p className="m-0 text-sm text-mut">
                When this is on and you approve several requests faster than they could be read, the next High one asks you again
                after two seconds, and Allow on a High request waits a second after it appears. When it is off, approving never
                asks twice or makes you wait, on this computer, from a notification, on your phone or in Neighbourhood Watch. Either
                way a Severe request still needs you to type allow, a floor deny stays a deny, and fast approvals are recorded in
                the audit log.
              </p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.slowFast} onChange={(e) => change({ slowFast: e.target.checked }, "Slow down fast approvals")} />
                Slow down fast approvals
              </label>
            </Group>

            {/* E-045: practice cards on Approvals, off unless switched on. */}
            <Group section="safety" title="Approval drills" gap="gap-2">
              <ApprovalDrillsSetting />
            </Group>

            {/* O59 (owner, 27 Nov): what secret-in-commit holds, with Allow once and Clear. */}
            <Group section="safety" title="Held for secrets" gap="gap-2">
              <p className="m-0 text-sm text-mut">
                A commit or push that adds what looks like a secret (a key, a token, a password in a web address) is refused. What the
                last refusal in each repository found is here, never the value. If one is not a real secret, Allow once lets the
                next commit or push there that finds exactly it go through; anything else it finds is still refused.
              </p>
              <SecretHoldsPanel />
            </Group>

            {/* O58 (owner, 27 Nov): D-061's hold on network commands after a flag, as a choice; off unless switched on. */}
            <Group section="safety" title="Hold network commands after a prompt-injection flag" gap="gap-2" changed={holdChanged}>
              <p className="m-0 text-sm text-mut">
                When something a session reads from outside (a web page, a search, an outside MCP server, a file outside its folder)
                looks like prompt injection, Claude reads it with those parts taken out, the session shows a banner, and the audit
                log records it, whatever this says. With this on, the session's network commands (such as curl or a push) then ask
                you, except in Max approval, which answers them. With it off, nothing is held for a flag. Its own files are never
                scanned. A command copied word for word from a web page is decided as before, and a floor deny stays a deny.
              </p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.holdNet} onChange={(e) => change({ holdNet: e.target.checked }, "Hold network commands after a prompt-injection flag")} />
                Hold network commands after a prompt-injection flag
              </label>
            </Group>

            {/* E-032: the two-person rule, for the projects named. */}
            <Group section="safety" title="Two-person rule" gap="gap-2" changed={twoChanged}>
              <p className="m-0 text-sm text-mut">
                For the projects named here, one a line, a Severe request is allowed only when you allow it on this computer and
                with your paired phone's passkey, one after the other, before it times out. Either alone is not enough, a
                notification's code never counts, and a deny from either is a deny. Max approval leaves these to you as well.
                It needs a paired phone.
              </p>
              <label className="grid gap-1">
                <span className="text-xs text-mut">Projects (their folder names)</span>
                <textarea className="field mono" rows={3} value={v.twoPerson} onChange={(e) => change({ twoPerson: e.target.value }, "Two-person rule")} />
              </label>
            </Group>

            {/* E-018: honeytoken tripwires; off unless switched on, as they write a file into each project. */}
            <Group section="safety" title="Plant decoy credentials" gap="gap-2" changed={decoysChanged}>
              <p className="m-0 text-sm text-mut">
                With this on, each project a coding session starts in gets a file of fake credentials (.env.backup, kept out of
                git), unless a file of that name is already there. Nothing legitimate uses it, so a call that opens it or carries
                one of its values is denied, the session pauses until you start it again, the audit log records it, and your phone
                is told. The values are made up, never real, and always taken out of logs. A task that looks through a
                project's settings files may trip it, which is why it is off unless you switch it on.
              </p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.decoys} onChange={(e) => change({ decoys: e.target.checked }, "Plant decoy credentials")} />
                Plant decoy credentials in each project
              </label>
            </Group>

            <Group section="safety" title="Let Neighbourhood Watch start sessions" gap="gap-2" changed={remoteStartChanged}>
              <p className="m-0 text-sm text-mut">
                On unless you switch it off here. On, someone signed in to Neighbourhood Watch with an owner or admin role can start
                a session on this computer from its window there, never in Max approval; every one of its requests still comes to
                you, and an allowed network alone cannot start one. Off, nothing starts from there by any route. Prompts to
                sessions already running, and answers, are not affected. It can be changed only at this computer.
              </p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.remoteStart} onChange={(e) => change({ remoteStart: e.target.checked }, "Let Neighbourhood Watch start sessions")} />
                Let Neighbourhood Watch start sessions
              </label>
            </Group>

            <Group section="sessions" title="On battery" gap="gap-2" changed={batChanged}>
              <p className="m-0 text-sm text-mut">
                On battery, the routines and timeline summaries Codehouse starts by itself wait until mains power is back, and new
                sessions start at a low resource level. Max approval keeps working unless you choose otherwise here.
              </p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.batPause} onChange={(e) => change({ batPause: e.target.checked }, "On battery")} />
                Pause Max approval sessions on battery, and start them again on mains power
              </label>
            </Group>

            <Group section="sessions" title="Memory" gap="gap-2" changed={memChanged}>
              <Field
                // Mac fork: a Mac's reading is the share of memory in use (memory-governor-mac.ts).
                label={onMac("Start nothing new when this computer's memory is committed past", "Start nothing new when the share of this Mac's memory in use is past")}
                help={onMac("Off unless you choose a point. The commit charge is what Windows has promised to programs, against what memory and the page file can hold; past it programs fail. Above this point Codehouse starts no new session, chat or page look, says why, and offers to suspend sessions you are not using. Sessions already open carry on.", "Off unless you choose a point. macOS's own measure of memory pressure: the share of memory that is neither free nor quick to reclaim. Above this point Codehouse starts no new session, chat or page look, says why, and offers to suspend sessions you are not using. Sessions already open carry on.")}
              >
                <select
                  className="field"
                  value={v.memPoint}
                  onChange={(e) => change({ memPoint: e.target.value }, "Memory")}
                >
                  {withCurrent(["off", "75", "80", "85", "90", "95"], v.memPoint).map((n) => (
                    <option key={n} value={n}>
                      {n === "off" ? "Never: start whatever is asked (the default)" : `${n}%`}
                    </option>
                  ))}
                </select>
              </Field>
            </Group>

            <Group section="sessions" title="Plan limit" gap="gap-2" changed={pauseChanged}>
              <Field
                label="Pause every session when the 5-hour limit reaches"
                help="Sessions paused for the limit start again by themselves when it resets. Pausing a little short of the limit means the turn in hand is not cut off part way."
              >
                <select
                  className="field"
                  value={v.plPause}
                  onChange={(e) => change({ plPause: e.target.value }, "Plan limit")}
                >
                  {withCurrent(PAUSE_AT, v.plPause).map((n) => (
                    <option key={n} value={n}>
                      {n === "off"
                        ? "Never: run to the limit"
                        : `${n}%${n === "95" ? " (recommended)" : ""}`}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.plResume}
                  onChange={(e) => change({ plResume: e.target.checked }, "Plan limit")}
                />
                Start paused sessions again by themselves when the limit resets
              </label>
              <p className="m-0 text-xs text-mut">
                A session that was working carries on where it stopped. In Max approval its turn
                and spending limits still apply. Off, each waits for you to press Start now.
              </p>
              {v.plPause === "off" || Number(v.plPause) >= 99 ? (
                <p role="note" className="m-0 text-[13px] text-warn">
                  Cost: at the limit Claude Code stops the work itself, part way through a turn. If
                  your plan has extra usage switched on, work past the limit is charged as extra
                  usage instead, which can cost a lot with several sessions running. Plan usage, the
                  ring under each prompt box, shows where you are.
                </p>
              ) : null}
            </Group>

            <Group section="phone" title="Who is told, and when" gap="gap-2" changed={ladChanged}>
              <p className="m-0 text-sm text-mut">
                The desktop is told of a request at once. The phone and the push channels can wait a few minutes first,
                so you are not reached on them for something you answer at the computer. Their deadlines do not change,
                and an answer from any of them counts at any time.
              </p>
              {(
                [
                  ["ladPhone", "Tell the phone after"],
                  ["ladPush", "Tell ntfy and Slack after"],
                ] as const
              ).map(([key, label]) => (
                <Field key={key} label={label}>
                  <select
                    className="field w-48"
                    value={v[key]}
                    onChange={(e) => change({ [key]: e.target.value } as Partial<typeof v>, "Who is told, and when")}
                  >
                    {withCurrent(["0", "1", "2", "5", "10", "15", "30"], v[key]).map((n) => (
                      <option key={n} value={n}>
                        {n === "0" ? "At once (the default)" : n === "1" ? "1 minute" : `${n} minutes`}
                      </option>
                    ))}
                  </select>
                </Field>
              ))}
              {isMac() && (v.ladPhone !== "0" || v.ladPush !== "0") ? (
                // Mac fork (owner, 18 Nov): away-mac.ts says whether anyone is using the Mac.
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={v.ladHere}
                    onChange={(e) => change({ ladHere: e.target.checked }, "Who is told, and when")}
                  />
                  <span>
                    Wait only while I am using this Mac
                    <span className="block text-xs text-mut">
                      When nobody has touched the keyboard, mouse or trackpad for 2 minutes, or the Mac is locked or
                      asleep, the phone and the push channels are told at once.
                    </span>
                  </span>
                </label>
              ) : null}
            </Group>

            <Group section="phone" title="Daily digest" gap="gap-2" changed={digestChanged}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.digestOn}
                  onChange={(e) => change({ digestOn: e.target.checked }, "Daily digest")}
                />
                Send a short summary of the last 24 hours to the phone each day
              </label>
              {v.digestOn ? (
                <Field
                  label="Send it after"
                  help="Local time. If the computer is asleep then, it is sent at the next check. It only goes if a phone is paired."
                >
                  <input
                    className="field w-40"
                    type="time"
                    value={v.digestAt}
                    onChange={(e) =>
                      e.target.value && change({ digestAt: e.target.value }, "Daily digest")
                    }
                    required
                  />
                </Field>
              ) : null}
            </Group>

            <Group section="privacy" title="What leaves this computer" gap="gap-2">
              <p className="m-0 text-[13px] text-mut">
                Everything Codehouse itself sends away, where to, and whether it is on now, worked out from your settings.
                What your sessions reach is below.
              </p>
              <WhatLeaves />
            </Group>

            <Group section="privacy" title="Where sessions connect" gap="gap-2" changed={differs(v, ["egressStrict", "egressHosts"])}>
              <p className="m-0 text-[13px] text-mut">
                Every minute, Codehouse notes where each session&apos;s processes connected. A Claude session may reach Anthropic and
                this computer; a session on a model on this computer, only this computer. Anything else is flagged in its report
                (Where it connected...).
              </p>
              <Field label="Hosts a Claude session may also reach" help="One to a line, such as registry.npmjs.org.">
                <textarea className="field mono" rows={2} value={v.egressHosts} onChange={(e) => change({ egressHosts: e.target.value }, "Where sessions connect")} />
              </Field>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.egressStrict} onChange={(e) => change({ egressStrict: e.target.checked }, "Where sessions connect")} />
                Stop a session that connects anywhere else (strict)
              </label>
            </Group>

            <Group section="sessions" title="Review load" gap="gap-2" changed={differs(v, ["reviewCapacity"])}>
              <Field
                label="Minutes of review you can give an hour"
                help="Each change waiting for you shows about how long it takes to review. When the changes allowed in the last hour need more than this, Approvals warns you."
              >
                <select className="field w-48" value={v.reviewCapacity} onChange={(e) => change({ reviewCapacity: e.target.value }, "Review load")}>
                  <option value="">No warning</option>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="45">45 minutes</option>
                  <option value="60">60 minutes</option>
                </select>
              </Field>
            </Group>

            <Group section="phone" title="Fewer interruptions" gap="gap-2" changed={differs(v, ["batchMinutes"])}>
              <Field
                label="Gather updates into one every"
                help="Sessions finishing, notes from Claude and the digest come together as one summary. Approvals, and warnings such as a stuck or paused session, still come at once."
              >
                <select className="field w-48" value={v.batchMinutes} onChange={(e) => change({ batchMinutes: e.target.value }, "Fewer interruptions")}>
                  <option value="">Send each at once</option>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="60">Hour</option>
                  <option value="120">2 hours</option>
                </select>
              </Field>
            </Group>

            <Group section="privacy" title="Redaction list" gap="gap-3" changed={privacyChanged}>
              <Field
                label="Words to hide"
                help="One per line. Client names and internal host names. They are replaced before anything is saved or sent, in the audit log and to the phone. Saves when you leave the box."
              >
                <textarea
                  className="field"
                  rows={4}
                  value={v.terms}
                  onChange={(e) => edit({ terms: e.target.value })}
                  onBlur={() => commit("Redaction list")}
                  spellCheck={false}
                />
              </Field>
            </Group>

            <Group section="privacy" title="Team redaction lists" gap="gap-3" changed={differs(v, ["teamKeys"])}>
              <p className="m-0 text-[13px] text-mut">
                A list your team signed adds its words to yours, hidden everywhere. A list can only add words; one that
                would remove any, or that is not signed with a key below, is refused.
              </p>
              <TeamLists />
              <Field label="Trusted keys" help="Your team's public keys, as PEM (BEGIN PUBLIC KEY). Saves when you leave the box.">
                <textarea
                  className="field mono"
                  rows={3}
                  value={v.teamKeys}
                  onChange={(e) => edit({ teamKeys: e.target.value })}
                  onBlur={() => commit("Team redaction lists")}
                  spellCheck={false}
                />
              </Field>
            </Group>

            <Group section="privacy" title="Shared rule packs" gap="gap-3" changed={differs(v, ["packKeys"])}>
              <p className="m-0 text-[13px] text-mut">
                A rule pack your team signed, put in the rule-packs folder in Codehouse's data folder, adds its rules to
                yours: its deny and ask rules always, its allow rules only where your organisation&apos;s policy does not
                forbid them. A pack not signed with a key below, or changed after it was signed, stops the policy loading,
                so the rules stay as they were. Takes effect when Codehouse starts again. The same keys are trusted for
                knowledge packs (a project's ADRs, glossary and instructions).
              </p>
              <Field label="Trusted keys" help="Your team's public keys, as PEM (BEGIN PUBLIC KEY). Saves when you leave the box.">
                <textarea
                  className="field mono"
                  rows={3}
                  value={v.packKeys}
                  onChange={(e) => edit({ packKeys: e.target.value })}
                  onBlur={() => commit("Shared rule packs")}
                  spellCheck={false}
                />
              </Field>
            </Group>

            <Group section="privacy" title="Writing rules" gap="gap-3" changed={writingChanged}>
              <p className="m-0 text-[13px] text-mut">
                What Codehouse writes, such as an export, is corrected, and the preview lists each change. What Claude
                writes, such as a commit message, is only checked: the session says what breaks a rule, and the text is
                never changed. Code and web addresses are left alone. A project can add its own in
                .codehouse/writing-rules.json.
              </p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.writeUk} onChange={(e) => change({ writeUk: e.target.checked }, "Writing rules")} />
                UK spelling (colour, organise)
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.writeDashes} onChange={(e) => change({ writeDashes: e.target.checked }, "Writing rules")} />
                No em or en dashes (a comma, or a hyphen in a range of numbers)
              </label>
              <Field label="Terms written one way" help="One per line: the right way, an equals sign, then the wrong ways with commas. For example: Codehouse = CodeHouse, Code house. Saves when you leave the box.">
                <textarea
                  className="field"
                  rows={3}
                  value={v.writeTerms}
                  onChange={(e) => edit({ writeTerms: e.target.value })}
                  onBlur={() => commit("Writing rules")}
                  spellCheck={false}
                />
              </Field>
              <Field label="Banned terms" help="One per line. Flagged wherever they appear, never replaced. Saves when you leave the box.">
                <textarea
                  className="field"
                  rows={3}
                  value={v.writeBanned}
                  onChange={(e) => edit({ writeBanned: e.target.value })}
                  onBlur={() => commit("Writing rules")}
                  spellCheck={false}
                />
              </Field>
            </Group>

            <Group
              section="sessions"
              title="Local models and other AI providers"
              gap="gap-2"
              keywords="local models ollama podman gpu runtime offline gateway llama qwen mistral"
            >
              <ProvidersPanel
                onSaved={(providers) => {
                  // Saved on its own: the next save of this page keeps it rather than what was loaded.
                  const d = dataRef.current
                  if (d)
                    dataRef.current = { ...d, saved: { ...d.saved, providers } as Partial<Config> }
                }}
              />
            </Group>

            <Group section="sessions" title="Checkpoints" gap="gap-2" changed={checkpointsChanged}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.cpEsc}
                  onChange={(e) => change({ cpEsc: e.target.checked }, "Checkpoints")}
                />
                Take a checkpoint before anything that waits for your decision
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.cpBurst}
                  onChange={(e) => change({ cpBurst: e.target.checked }, "Checkpoints")}
                />
                Take a checkpoint before the first edit after a quiet spell
              </label>
            </Group>

            <Group section="updates" title="Updates" gap="gap-2">
              <UpdatesPanel />
            </Group>

            <Group section="changelog" title="Changelog" gap="gap-2">
              <ChangelogPanel {...(appVersion ? { current: appVersion } : {})} />
            </Group>

            <Group section="account" title="Profile" gap="gap-3" changed={profileChanged}>
              <Field
                label="What should Claude call you?"
                help="Told to every session at its start. Saved when you leave the box."
              >
                <input
                  className="field max-w-sm"
                  maxLength={60}
                  value={v.callMe}
                  onChange={(e) => edit({ callMe: e.target.value })}
                  {...typed("Profile")}
                />
              </Field>
              <Field
                label="What best describes your work?"
                help="For example: chief architect, consultant, data engineer. Saved when you leave the box."
              >
                <input
                  className="field max-w-sm"
                  maxLength={120}
                  value={v.work}
                  onChange={(e) => edit({ work: e.target.value })}
                  {...typed("Profile")}
                />
              </Field>
            </Group>

            <Group section="general" title="Appearance" gap="gap-2">
              <AppearancePanel />
            </Group>

            <Group section="general" title="Sending a prompt" gap="gap-2">
              <SendKeyChoice />
            </Group>

            <Group section="usage" title="Prices of your own" gap="gap-2" changed={priceChanged}>
              <Field
                label="One to a line: model = input, output (dollars a million tokens), or model as other-model"
                help="A price works out that model's cost in Usage from its tokens, for a model through a gateway that reports none or the wrong one; cache read and cache write may follow. as counts one model as another. Only the Usage report changes; what was recorded stays."
              >
                <textarea className="field mono" rows={3} value={v.priceText} onChange={(e) => change({ priceText: e.target.value }, "Prices of your own")} />
              </Field>
              {priceErrors.length ? (
                <p role="alert" className="m-0 text-sm text-sev">{priceErrors.join(" ")} Nothing is saved until every line is right.</p>
              ) : null}
            </Group>

            <Group section="usage" title="Your usage limits" gap="gap-2">
              <UsageLimitsPanel />
            </Group>

            <Group section="capabilities" title="Memory" gap="gap-2">
              <GoTo
                text="Chats remember facts and preferences you ask them to keep, for every chat or for one project. You can see, change and forget each one."
                label="View and manage memory"
                route="memory"
              />
            </Group>

            <Group section="capabilities" title="Artifacts" gap="gap-2">
              <p className="m-0 text-[13.5px] text-mut">
                A chat can show a page, a picture or a small tool beside the conversation. It runs
                in a sandbox with no network and no access to this computer, and is labelled
                AI-generated.
              </p>
            </Group>

            <Group
              section="system"
              title="Keep the computer awake"
              gap="gap-2"
              changed={differs(v, ["awake", "screenOn"])}
            >
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.awake}
                  onChange={(e) => change({ awake: e.target.checked }, "Keep the computer awake")}
                />
                Keep the computer awake while a session works
              </label>
              {/* Owner, 25 Dec: "keep the device codehouse is running on from locking the screen". */}
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.awake && v.screenOn}
                  disabled={!v.awake}
                  onChange={(e) => change({ screenOn: e.target.checked }, "Keep the screen on")}
                />
                Keep the screen on too, so it does not lock
              </label>
              <p className="m-0 text-xs text-mut">
                {/* Mac fork */}
                {onMac("So a long build is not cut off when Windows would sleep, and, with the second box, the screen does not turn off and lock while a session works. Anyone at the computer can then use it, so lock it yourself (Windows key and L) when you leave it. Your organisation's own policy may still lock it. Closing the lid still puts the computer to sleep. In the Codehouse window only.", "So a long build is not cut off when the Mac would sleep, and, with the second box, the display does not sleep and lock while a session works. Anyone at the Mac can then use it, so lock it yourself (Control, Command and Q) when you leave it. A screen saver set to start sooner may still lock it. Closing the lid still puts the Mac to sleep. In the Codehouse app, and with npm start.")}
              </p>
            </Group>

            <Group section="system" title="Start and run" gap="gap-2">
              <p className="m-0 text-[13.5px] text-mut">
                {/* Mac fork */}
                {onMac("Codehouse keeps running in the system tray when you close its window, so decisions can still reach you; Quit Codehouse is in the tray menu. Starting it when you sign in to Windows is chosen in the installer.", "Codehouse keeps running, with its mark in the menu bar, when you close its window, so decisions can still reach you; Quit Codehouse is in that mark's menu. To start it when you log in to your Mac, choose Open at Login in the same menu.")}
              </p>
            </Group>

            <Group section="developer" title="Local MCP servers" gap="gap-2">
              <p className="m-0 text-[13.5px] text-mut">
                This computer&apos;s IT policy stops MCP servers that run as their own programs from
                loading into a session, so Codehouse uses only servers inside the session (its own
                Companion). A session that finds another one stops before it runs anything.
              </p>
            </Group>

            <Group section="skills" title="Skills" gap="gap-2">
              <GoTo
                text="Skills are instructions Claude can use by name. Make one from a saved prompt in a session's project, or use those your projects and plugins bring."
                label="Open Prompts"
                route="prompts"
              />
            </Group>

            <Group section="connectors" title="Connectors" gap="gap-2">
              <p className="m-0 text-[13.5px] text-mut">
                Connectors your organisation set up in Claude show under + in a session, in
                Connectors. Each call to one goes to your rules like any other tool call.
              </p>
            </Group>

            {/* O41: pair this computer with your Codehouse Neighbourhood Watch server. */}
            <Group section="connectors" title="1Password" gap="gap-2" changed={differs(v, ["onePassword"])}>
              <p className="m-0 text-sm text-mut">
                The Slack tokens and the ntfy token or password can be a 1Password reference, such as
                op://Private/Slack/bot-token, instead of the value. Codehouse then reads it with 1Password&apos;s op command
                each time it is needed and never stores it; the value is taken out of everything Codehouse records or
                sends. An Anthropic credential is always refused.
              </p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.onePassword} onChange={(e) => change({ onePassword: e.target.checked }, "1Password")} />
                Read 1Password references with op
              </label>
            </Group>

            <Group section="connectors" title="Neighbourhood Watch" gap="gap-2">
              <NeighbourhoodWatchPanel />
            </Group>

            {/* ADR 0089: moving Codehouse to another computer, through Neighbourhood Watch. */}
            {/* ADR 0090: Bring in from another computer, without toggles. */}
            {/* Persona round, 21 Dec: these load after the page, so their search words are given here. */}
            <Group
              section="system"
              title="Bring in from another computer"
              gap="gap-2"
              keywords="backup back up export import move migrate transfer new computer copy settings"
            >
              <TransferPanel />
            </Group>
            <Group
              section="system"
              title="Or move with a one-time code"
              gap="gap-2"
              keywords="backup back up export import move migrate transfer new computer copy settings"
            >
              <MovePanel />
            </Group>

            <Group section="connectors" title="GitHub" gap="gap-2" changed={differs(v, ["github"])}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.github} onChange={(e) => change({ github: e.target.checked }, "GitHub")} />
                Read pull requests and their checks through gh
              </label>
              <p className="m-0 text-xs text-mut">
                Off until you switch it on. Codehouse asks the gh command line, with its own sign-in, so Codehouse holds no
                token; it only reads, for the repository a session works in, and each read is recorded. Anything that
                writes, such as a comment, a merge or a push, stays a request Claude makes through your rules.
              </p>
            </Group>

            <Group section="connectors" title="Traces" gap="gap-2" changed={differs(v, ["traces", "tracePort"])}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.traces} onChange={(e) => change({ traces: e.target.checked }, "Traces")} />
                Receive traces from your apps on this computer
              </label>
              <label className="flex flex-wrap items-center gap-2">
                Port
                <input className="field mono w-24" inputMode="numeric" value={v.tracePort} onChange={(e) => change({ tracePort: e.target.value.replace(/\D/g, "").slice(0, 5) }, "Traces")} />
              </label>
              <p className="m-0 text-xs text-mut">
                Off until you switch it on, and it starts with Codehouse. It listens on 127.0.0.1 only, takes OTLP JSON
                only with a project&apos;s own token (made in the session&apos;s Traces panel), never from a web page, up
                to 4 MB a request, and redacts attributes before keeping them.
              </p>
            </Group>

            <Group section="connectors" title="Language servers" gap="gap-2" changed={differs(v, ["lsp"])}>
              <Field
                label="Servers you have installed, one to a line"
                help="Name | file endings | the command and its arguments, for example: Python | py, pyi | pyright-langserver --stdio"
              >
                <textarea
                  className="field mono min-h-[4.5rem]"
                  value={v.lsp}
                  placeholder={"Python | py, pyi | pyright-langserver --stdio\nGo | go | gopls"}
                  onChange={(e) => change({ lsp: e.target.value }, "Language servers")}
                />
              </Field>
              {v.lsp.split(/\r?\n/).filter((l) => l.trim() && !parseLspLines(l).length).length ? (
                <p role="alert" className="m-0 text-xs text-sev">
                  A line is not name | file endings | command, so it is left out.
                </p>
              ) : null}
              <p className="m-0 text-xs text-mut">
                Off until you name one. In the file view, a file of its kind shows its problems, what is at the cursor and
                where a name is defined or used. Codehouse starts it in the session&apos;s folder without a shell and with no
                credential in its environment, and stops it after ten idle minutes. It only reads; nothing it says changes a file.
              </p>
            </Group>

            <Group section="connectors" title="Publish" gap="gap-2" changed={differs(v, ["pub"])}>
              <Field
                label="Publish commands, one to a line"
                help="Name | the host's own command and its arguments, for example: Netlify | netlify deploy --dir dist --prod"
              >
                <textarea
                  className="field mono min-h-[3.5rem]"
                  value={v.pub}
                  placeholder={"Netlify | netlify deploy --dir dist --prod\nVercel | vercel deploy --prod"}
                  onChange={(e) => change({ pub: e.target.value }, "Publish")}
                />
              </Field>
              {v.pub.split(/\r?\n/).filter((l) => l.trim() && !parsePubLines(l).length).length ? (
                <p role="alert" className="m-0 text-xs text-sev">
                  A line is not name | command, so it is left out.
                </p>
              ) : null}
              <p className="m-0 text-xs text-mut">
                Off until you name one. Share and publish... in a session runs it in the session&apos;s folder as your
                action, recorded in the audit log. The host&apos;s tool signs in its own way; Codehouse keeps none of its
                passwords or tokens.
              </p>
            </Group>

            <Group section="connectors" title="Debug adapters" gap="gap-2" changed={differs(v, ["dap"])}>
              <Field
                label="Adapters you have installed, one to a line"
                help="Name | python, node, dotnet or other | the command and its arguments. {port} in an argument: Codehouse chooses a port on 127.0.0.1. For example: Python | python | python -m debugpy.adapter"
              >
                <textarea
                  className="field mono min-h-[4.5rem]"
                  value={v.dap}
                  placeholder={"Python | python | python -m debugpy.adapter\n.NET | dotnet | netcoredbg --interpreter=vscode\nNode | node | node C:\\tools\\js-debug\\src\\dapDebugServer.js {port} 127.0.0.1"}
                  onChange={(e) => change({ dap: e.target.value }, "Debug adapters")}
                />
              </Field>
              {v.dap.split(/\r?\n/).filter((l) => l.trim() && !parseDapLines(l).length).length ? (
                <p role="alert" className="m-0 text-xs text-sev">
                  A line is not name | python, node, dotnet or other | command, so it is left out.
                </p>
              ) : null}
              <p className="m-0 text-xs text-mut">
                Off until you name one. Debug... in a session starts a program from its folder under the adapter, with
                breakpoints; Claude can too, and you approve each start. Every action is in the audit log with who took it,
                and nothing is evaluated in the program. Microsoft&apos;s vsdbg is not supported.
              </p>
            </Group>

            <Group section="connectors" title="Sandbox" gap="gap-2" changed={differs(v, ["egress", "egressAllow", "egressUpstream"])}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.egress} onChange={(e) => change({ egress: e.target.checked }, "Sandbox")} />
                Send sessions&apos; outgoing connections through Codehouse, to the hosts listed only
              </label>
              <Field label="Hosts let through, one to a line" help="example.com for that host, *.example.com for its subdomains, and :8080 after it for a port other than 80 and 443.">
                <textarea
                  className="field mono min-h-[4.5rem]"
                  value={v.egressAllow}
                  placeholder={"registry.npmjs.org\ngithub.com\n*.githubusercontent.com"}
                  onChange={(e) => change({ egressAllow: e.target.value }, "Sandbox")}
                />
              </Field>
              <Field label="Upstream proxy (optional)" help="An http:// address such as http://proxy.example:8080, without a user name or password. Every connection let through goes by it.">
                <input className="field mono" value={v.egressUpstream} onChange={(e) => change({ egressUpstream: e.target.value }, "Sandbox")} />
              </Field>
              <p className="m-0 text-xs text-mut">
                Off until you switch it on. A session started while it is on has its commands pointed at a proxy on
                127.0.0.1 with its own token; a host not listed is refused and recorded in the audit log. Claude&apos;s own
                connection to Anthropic goes round it. It stops tools that use the usual proxy settings, not a program that
                ignores them. A session started before you switch it on goes direct until it starts again; one started
                while it was on is refused everything once you switch it off, until it starts again.
              </p>
            </Group>

            <Group section="connectors" title="Logs" gap="gap-2" changed={differs(v, ["logDays"])}>
              <label className="flex flex-wrap items-center gap-2">
                Keep each project&apos;s log lines for
                <select className="field" value={v.logDays} onChange={(e) => change({ logDays: e.target.value }, "Logs")}>
                  {withCurrent(["1", "3", "7", "14", "30", "90"], v.logDays).map((n) => (
                    <option key={n} value={n}>
                      {n} day{n === "1" ? "" : "s"}{n === "7" ? " (usual)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <p className="m-0 text-xs text-mut">
                What Codehouse&apos;s own commands print, and the files a project lists in .codehouse/logs.yml, redacted
                before they are kept. A listed file is read only when your rules allow reading it.
              </p>
            </Group>

            <Group section="connectors" title="Price sheet" gap="gap-2">
              <PriceSheetImport />
            </Group>

            <Group section="connectors" title="Containers" gap="gap-2" changed={differs(v, ["containers", "containerImage"])}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.containers} onChange={(e) => change({ containers: e.target.checked }, "Containers")} />
                Run heavy checks in a Podman container
              </label>
              <label className="grid gap-1">
                <span className="text-xs text-mut">Image (empty: a small Node image)</span>
                <input className="field mono" value={v.containerImage} placeholder="docker.io/library/node:22-alpine" onChange={(e) => change({ containerImage: e.target.value }, "Containers")} />
              </label>
              <p className="m-0 text-xs text-mut">
                Off until you switch it on, and only when Podman is on this computer (Doctor says whether it is). Held-out
                checks, mutation runs and a breaker's tests then run with no network, the project read-only and a scratch
                folder of their own. Each command is still judged by your rules first.
              </p>
            </Group>

            <Group section="connectors" title="Service status" gap="gap-2" changed={differs(v, ["statusOn", "statusUrl"])}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={v.statusOn} onChange={(e) => change({ statusOn: e.target.checked }, "Service status")} />
                Ask a status page while a session's request is being retried
              </label>
              <label className="grid gap-1">
                <span className="text-xs text-mut">Status page address (a Statuspage summary, https)</span>
                <input
                  className="field mono"
                  value={v.statusUrl}
                  placeholder="https://status.example.com/api/v2/status.json"
                  onChange={(e) => change({ statusUrl: e.target.value }, "Service status")}
                />
              </label>
              <p className="m-0 text-xs text-mut">
                Off until you switch it on and name the page. Asked only while a session shows that Claude Code is
                trying a request again, at most once every two minutes, and nothing about you or your work is sent. What
                it says is shown beside the retry; it never changes a decision.
              </p>
            </Group>

            <Group section="plugins" title="Plugins" gap="gap-2">
              <GoTo
                text="Add plugins from the marketplaces Claude Code knows on this computer, see what each holds, and check whether one helps before you rely on it."
                label="Open the Marketplace"
                route="marketplace"
              />
            </Group>

            <Group section="general" title="After a restart" gap="gap-2" changed={differs(v, ["restoreFirst"])}>
              <Field
                label="Bring these folders' sessions back first"
                help="One folder to a line, first first, such as C:\ClaudeDev\EverworldGames. Their sessions come back before any other, two at a time; sessions in other folders follow."
              >
                <textarea className="field mono" rows={2} value={v.restoreFirst} onChange={(e) => change({ restoreFirst: e.target.value }, "After a restart")} />
              </Field>
            </Group>

            <Group section="general" title="Setup" gap="gap-2">
              <div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    useStore.getState().setSetupDone(false)
                    useStore.getState().setRoute("setup")
                  }}
                >
                  Run the setup wizard again
                </button>
              </div>
            </Group>

            <Group section="system" title="Quick prompt" gap="gap-2">
              <QuickKeyPanel />
            </Group>

            <Group section="developer" title="Telemetry" gap="gap-2" changed={telemetryChanged}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.telFile}
                  onChange={(e) => change({ telFile: e.target.checked }, "Telemetry")}
                />
                Write each decision to a trace file in the data folder (OpenTelemetry)
              </label>
              <Field
                label="Or send them to a collector on this computer"
                help="An address on this computer only, such as http://127.0.0.1:4318/v1/traces. Each decision says the tool, what was decided, the rule, the risk, who decided and how long it took; never a prompt, a command, a path, a file name or a project name. Saved when you leave the box."
              >
                <input
                  className="field mono"
                  placeholder="http://127.0.0.1:4318/v1/traces"
                  value={v.telEndpoint}
                  onChange={(e) => edit({ telEndpoint: e.target.value })}
                  onBlur={() => commit("Telemetry")}
                />
              </Field>
            </Group>

            <Group section="general" title="Screen reader" gap="gap-2">
              <ScreenReaderSetting />
            </Group>

            <Group section="general" title="Voice typing" gap="gap-2">
              <VoiceSetting />
            </Group>

            <Group section="system" title="Temporary files" gap="gap-2">
              <TempFilesPanel />
            </Group>

            <Group section="privacy" title="Chats from claude.ai" gap="gap-2">
              <ClaudeImport />
            </Group>

            <Group
              section="privacy"
              title="Open in Claude"
              gap="gap-2"
              changed={differs(v, ["handoff", "edgeProfile", "appLink"])}
            >
              <p className="m-0 text-[13px] text-mut">
                Where an imported chat opens in claude.ai. You sign in there, in Edge or the Claude
                app; Codehouse never sees it and reads nothing back.
              </p>
              <fieldset className="m-0 grid gap-1 border-0 p-0">
                <legend className="sr-only">Open in</legend>
                {(
                  [
                    ["edge", "An Edge app window"],
                    ["browser", "Your default browser"],
                    ["app", "The Claude app"],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="handoff"
                      checked={v.handoff === value}
                      onChange={() => change({ handoff: value }, "Open in Claude")}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <label className="flex items-center gap-2">
                <span>Edge profile</span>
                <select
                  className="field !min-h-7 !py-0"
                  value={v.edgeProfile}
                  onChange={(e) => change({ edgeProfile: e.target.value }, "Open in Claude")}
                >
                  {[
                    "Default",
                    "Profile 1",
                    "Profile 2",
                    "Profile 3",
                    "Profile 4",
                    "Profile 5",
                    "Guest Profile",
                  ].map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.appLink}
                  onChange={(e) => change({ appLink: e.target.checked }, "Open in Claude")}
                />
                Let the Claude app open them
              </label>
              <p className="m-0 text-xs text-mut">
                The Claude app's link is not documented by Anthropic, so it is off unless you turn
                it on. When the app is not installed, Edge is used instead.
              </p>
            </Group>

            <Group section="phone" title="Notifications" gap="gap-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={notify}
                  onChange={async (e) => {
                    const on = e.target.checked
                    if (
                      on &&
                      typeof Notification !== "undefined" &&
                      Notification.permission !== "granted"
                    ) {
                      const p = await Notification.requestPermission()
                      if (p !== "granted") {
                        toast.error("The browser did not allow notifications.", { id: "settings" })
                        return
                      }
                    }
                    setNotify(on)
                    toast(on ? "Browser notifications on" : "Browser notifications off", {
                      id: "settings",
                    })
                  }}
                />
                Show a browser notification when a decision is waiting
              </label>
              <NotifyKindsSetting on={notify} />
              <SoundCuesSetting />
              <p className="m-0 text-xs text-mut">
                The notification never shows the command or file names. This choice applies to this
                browser only.
              </p>
            </Group>

            <Group
              section="phone"
              title="While you were away"
              gap="gap-2"
              changed={differs(v, ["recap"])}
            >
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={v.recap}
                  onChange={(e) => change({ recap: e.target.checked }, "While you were away")}
                />
                Have Claude write what happened in plain English
              </label>
              <p className="m-0 text-xs text-mut">
                When you come back after ten minutes or more, a small model reads what you and
                Claude said while you were away, with your private words taken out first, and writes
                a few sentences: what was done, what is left and what waits on you. It has no tools
                and is recorded in the audit log. A chat on a model on this computer is never sent.
                Off, the card lists what happened instead.
              </p>
            </Group>

            {nothing ? (
              <p role="status" className="m-0 text-mut">
                Nothing in Settings matches “{search.trim()}”.
              </p>
            ) : null}
            <p className="m-0 text-xs text-mut">
              Stored in <span className="mono">{data.path}</span>
            </p>
          </div>
        </SettingsView.Provider>
      </div>
    </div>
  )
}

/** Restart now or later, after a setting that only takes effect when Codehouse restarts. */
function RestartPrompt({
  state,
  onRestart,
  onLater,
}: {
  state: { busy: boolean; error?: string }
  onRestart: () => void
  onLater: () => void
}) {
  // A restart closes every account's sessions, not only the one on show.
  const open = Object.values(useStore((s) => s.sessions)).filter(
    (s) => s.state !== "ended" && s.state !== "error",
  ).length
  return (
    <div role="group" aria-label="Restart Codehouse" className="panel m-0 grid gap-2 p-3">
      <p role="status" className="m-0 font-semibold">
        {state.busy
          ? "Restarting Codehouse. It closes and opens again by itself in a few seconds."
          : "Saved. This change takes effect when Codehouse restarts. Restart now?"}
      </p>
      {!state.busy && open > 0 ? (
        <p className="m-0 text-[13.5px]">
          {open} session{open === 1 ? " is" : "s are"} open. {open === 1 ? "It comes" : "They come"}{" "}
          back by {open === 1 ? "itself" : "themselves"} after the restart; a turn that is running
          stops.
        </p>
      ) : null}
      {state.error ? (
        <p role="alert" className="m-0 text-[13.5px] font-semibold text-sev">
          {state.error}
        </p>
      ) : null}
      {state.busy ? null : (
        <div className="flex gap-2">
          <button type="button" className="btn btn-primary" onClick={onRestart}>
            Restart now
          </button>
          <button type="button" className="btn" onClick={onLater}>
            Later
          </button>
        </div>
      )}
    </div>
  )
}

/** A branch prefix as the Host accepts it (apps/host/src/worktrees.ts BRANCH_PREFIX). */
const BRANCH_PREFIX = /^(?![-/.])(?!.*\.\.)(?!.*\/\/)(?!.*\.lock\/?$)[A-Za-z0-9._/-]{1,40}$/

/** An output style's name as the Host accepts it (apps/host/src/safety.ts OUTPUT_STYLE_NAME). */
const STYLE_NAME = /^[A-Za-z0-9][\w .-]{0,59}$/
/** Claude Code's own styles. Yours live in its output-styles folder and are chosen by name. */
const BUILT_IN_STYLES = ["Explanatory", "Learning"]

/**
 * Output style (owner's Settings overhaul): how Claude writes its answers in new coding sessions, by name. Chats have
 * their own instructions and are not changed.
 */
function OutputStyleField({
  value,
  onChange,
  onType,
  onDone,
}: {
  value: string
  onChange: (v: string) => void
  onType: (v: string) => void
  onDone: () => void
}) {
  const [own, setOwn] = useState(value !== "" && !BUILT_IN_STYLES.includes(value))
  const choice = own ? "own" : value
  return (
    <>
      <Field
        label="How Claude writes its answers in new coding sessions"
        help="Default is Claude Code's usual way. Explanatory adds notes on why it did things; Learning leaves small parts for you to write. Your own style is one you saved in Claude Code's output styles folder, chosen by its name. Sessions already open keep theirs; chats are not changed."
      >
        <select
          className="field"
          value={choice}
          onChange={(e) => {
            const next = e.target.value
            setOwn(next === "own")
            onChange(next === "own" ? "" : next)
          }}
        >
          <option value="">Default</option>
          {BUILT_IN_STYLES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          <option value="own">Your own…</option>
        </select>
      </Field>
      {own ? (
        <Field
          label="Your style's name"
          help="As its file names it, without .md. Letters, numbers, spaces, dots, dashes and underscores."
        >
          <input
            className="field"
            value={value}
            maxLength={60}
            onChange={(e) => onType(e.target.value)}
            onBlur={onDone}
            onKeyDown={(e) => e.key === "Enter" && onDone()}
            aria-invalid={value.trim() !== "" && !STYLE_NAME.test(value.trim())}
          />
        </Field>
      ) : null}
    </>
  )
}

function Field({
  label,
  help,
  children,
}: {
  label: string
  help?: string
  children: React.ReactNode
}) {
  const { query } = useContext(SettingsView)
  const match = query !== "" && `${label} ${help ?? ""}`.toLowerCase().includes(query)
  return (
    <label
      className={match ? "grid gap-1 rounded-md bg-hi px-2 py-1" : "grid gap-1"}
      data-match={match || undefined}
    >
      <span>{label}</span>
      {children}
      {help ? <span className="text-xs text-mut">{help}</span> : null}
    </label>
  )
}

/** T-053: which key sends a prompt; kept in this window, like the appearance. */
function SendKeyChoice() {
  const k = useSendKey()
  // Owner, 28 and 29 Dec: Return adds a line. On the desktop Ctrl+Return sends too; in Neighbourhood Watch only the
  // Send button sends.
  return k === "button" ? (
    <Field label="Send a prompt with" help="Return adds a line. Only the Send button sends, here in Neighbourhood Watch.">
      <span className="text-sm">The Send button</span>
    </Field>
  ) : (
    <Field label="Send a prompt with" help="Return adds a line. Ctrl+Return (Command+Return on a Mac) or the Send button sends.">
      <span className="text-sm">{onMac("Ctrl+Return", "Command+Return")} or the Send button</span>
    </Field>
  )
}
