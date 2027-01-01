// The pictures in the README: the real interface with realistic sample data and a stand-in for the Host, so nothing
// personal or from a real project appears. Served by the dev server only (screens.html), never packaged.
//   screens.html?view=approvals|notch|working|workspace|update|settings|policy|sessions|usage|dashboard|setup&theme=light|dark
// scripts/screenshots.ts opens each view in Edge and saves the picture into docs/images.
import type { PendingView, SessionInfo } from "@gatehouse/shared"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "../App"
import { NotchMac } from "../surfaces/NotchMac" // Mac fork: ?view=notch
import "../styles.css"
import "../polish.css"
import "../mac.css"
import "../mac-standard.css"
import "../soft.css" // Owner, 1 Dec: the Soft look, over the Apple layer it builds on
import "../phone.css"
import { watchLook } from "../lib/look"
import { markPlatform } from "../lib/platform-mac"
import type { UpdateStatus } from "../lib/update"
import { startConnection, useStore, type Route } from "../store"

// The look the app has (O51), so the demo screens are what the app shows, the phone check included (O55). On a Mac it
// is marked as one, as main.tsx marks it, so a picture taken there shows what the app shows there.
const params = new URLSearchParams(location.search)
// The layout check (layout-browser.test.ts): ?look=soft or apple chooses the look before it is applied.
const askedLook = params.get("look")
if (askedLook === "soft" || askedLook === "apple") {
  try {
    localStorage.setItem("codeh:look", askedLook)
  } catch {
    // no storage: the usual look
  }
}
markPlatform()
watchLook()
const view = params.get("view") ?? "approvals"
/** Owner, 8 Dec (more README pictures): any of these pages by its own name, with the sample data. */
const SCREEN_ROUTES: readonly Route[] = ["home", "audit", "doctor", "marketplace", "board", "memory", "projects", "chat", "prompts", "guide", "devices", "approver"]
const theme = params.get("theme") === "dark" ? "dark" : "light"
const now = Date.now()
const iso = (ms: number) => new Date(now + ms).toISOString()

const UPDATE: UpdateStatus = {
  current: "2.0.799",
  kind: "release",
  canInstall: true,
  previous: "2.0.796",
  settings: { checkEveryMinutes: 30, downloadInBackground: true, skipped: [] },
  where: "https://github.com/breakmylegs/gatehouse/releases",
  tokenSet: false,
  checking: false,
  lastCheck: iso(-4 * 60_000),
  nextCheck: iso(26 * 60_000),
  available: true,
  latest: {
    version: "2.0.800",
    notes: [
      "- Every session can use the MCP servers you built, and start one that is stopped",
      "- Max approval waits while a session waits for something it started",
      "- Sessions can keep their Claude Code memory",
    ].join("\n"),
  },
  phase: "ready",
  ready: "2.0.800",
}

const SETTINGS = {
  path: "%LOCALAPPDATA%\\Gatehouse\\config.json",
  saved: {
    expectedOrg: "Example Ltd",
    redactTerms: ["Northwind"],
    workspaceRoots: ["C:/dev"],
    projectsFolder: "C:\\dev",
  },
  running: {
    expectedOrg: "Example Ltd",
    redactTerms: ["Northwind"],
    workspaceRoots: ["C:/dev"],
    phoneExpiryMs: 600_000,
    hardTimeoutMs: 1_800_000,
    checkpoints: { beforeEscalation: true, editBursts: true, burstWindowMs: 60_000 },
    updates: UPDATE.settings,
  },
  workspaceRootsInEffect: ["C:/dev"],
  quietHoursInPolicy: null,
}

const FILES = [
  { name: "src", rel: "src", kind: "dir", size: 0, mtime: iso(-60_000) },
  { name: "tests", rel: "tests", kind: "dir", size: 0, mtime: iso(-60_000) },
  { name: "package.json", rel: "package.json", kind: "file", size: 1240, mtime: iso(-86_400_000) },
  { name: "README.md", rel: "README.md", kind: "file", size: 3100, mtime: iso(-86_400_000) },
]

// The Policy page: the packs behind its choices, your rules (kept as you change them), suggestions and Try it.
const PACKS = [
  "build-tools",
  "cloud-read",
  "containers",
  "dotnet-dev",
  "edit-workspace",
  "git-local",
  "git-read",
  "node-dev",
  "packages",
  "python-dev",
  "run-app",
  "web-read",
  "windows-safety",
].map((id) => ({
  id,
  title: id,
  description: "",
  on: false,
  rules: [{ id: `${id}-rule` }],
  cases: [],
}))
let userRules: Record<string, unknown> = {
  version: 1,
  packs: [
    "build-tools",
    "dotnet-dev",
    "edit-workspace",
    "git-local",
    "git-read",
    "node-dev",
    "python-dev",
    "run-app",
    "web-read",
  ],
}
const POLICY = {
  status: { hash: "6a0baa0aea40", errors: [], overlays: [] },
  rulesPath: "C:\\Users\\you\\AppData\\Local\\Programs\\Codehouse\\app\\policy\\rules.yaml",
  rulesYaml: "version: 1\n",
  rulesYamlHash: "x",
  rules: { floor: [], deny: [], escalate: [], allow: [], workspaceRoots: ["C:/dev"] },
  remember: [{ id: "remember-1", tools: ["Bash"], commands: ["npm run storybook"] }],
  localYaml: "",
}
const SUGGESTIONS = [
  {
    candidate: { tool: "Bash", command: "npx playwright test" },
    preview: "",
    approvals: 7,
    lastSeen: iso(-3_600_000),
    ruleIds: ["no-rule"],
  },
]

/** A fortnight of sample usage for the Usage page: three projects, two models. */
const USAGE_REPORT = (() => {
  const day = (back: number) => {
    const d = new Date()
    d.setDate(d.getDate() - back)
    const p = (n: number) => String(n).padStart(2, "0")
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  }
  const t = (costUsd: number) => ({
    costUsd,
    inputTokens: Math.round(costUsd * 40),
    outputTokens: Math.round(costUsd * 6000),
    turns: Math.max(1, Math.round(costUsd)),
  })
  const days: Record<string, Record<string, unknown>> = {}
  const spend = [2.1, 6.4, 0, 3.2, 8.9, 12.4, 4.1, 0.6, 9.8, 15.2, 7.7, 21.3, 18.1, 45.5]
  spend.forEach((c, i) => {
    if (!c) return
    days[day(spend.length - 1 - i)] = {
      "019a3b2c-1d00-7abc-8000-000000000001": {
        project: "billing-service",
        total: t(c * 0.6),
        models: { "claude-opus-5-5": t(c * 0.55), "claude-haiku-5-5": t(c * 0.05) },
      },
      "019a3b2c-1d00-7abc-8000-000000000002": {
        project: "docs-site",
        total: t(c * 0.3),
        models: { "claude-sonnet-5-5": t(c * 0.3) },
      },
      "019a3b2c-1d00-7abc-8000-000000000003": {
        project: "atlas",
        total: t(c * 0.1),
        models: { "claude-opus-5-5": t(c * 0.1) },
      },
    }
  })
  return { from: day(29), to: day(0), splitSince: day(13), days, daysWithoutCells: {} }
})()

const DOCTOR = {
  version: "2.0.799",
  at: new Date().toISOString(),
  report: "",
  checks: [
    { id: "signin", label: "Signed in to Claude", state: "ok", detail: "alex@example.com, Example Ltd, the organisation Settings expects." },
    { id: "approver", label: "The Approver answers", state: "ok", detail: "It decided a test call in 4 ms." },
    { id: "audit", label: "The audit log's chain is whole", state: "ok", detail: "18,204 records in 3 files, anchored 3 hours ago." },
    { id: "pwsh", label: "PowerShell command checker", state: "ok", detail: "PowerShell 7.5 is installed, so commands are parsed by PowerShell itself." },
    { id: "updates", label: "Updates", state: "ok", detail: "2.0.799 is the newest. Checked 12 minutes ago." },
    { id: "disk", label: "Free disk space", state: "warn", detail: "4.1 GB free on C:. An update needs about 500 MB.", fix: "Free some space, or move the projects folder in Settings." },
    { id: "phone", label: "Phone app", state: "ok", detail: "One iPhone paired, last seen 2 minutes ago." },
  ],
}

const AUDIT_ROWS = (() => {
  const rows: Array<[string, string, string, string, string, number, string]> = [
    ["billing-service", "Bash", "git push origin feature/csv-export", "escalate", "git-push", 55, "desktop"],
    ["billing-service", "Bash", "npm test", "allow", "build-test", 5, "approver"],
    ["docs-site", "Bash", "npm install remark-gfm@4.0.1", "escalate", "package-install", 42, "desktop"],
    ["billing-service", "Edit", "src/invoices/export.ts", "allow", "edit-workspace-source", 12, "approver"],
    ["docs-site", "Read", "docs/guide.md", "allow", "read-workspace", 0, "approver"],
    ["billing-service", "Read", ".env", "deny", "secrets-files", 100, "approver"],
    ["docs-site", "WebFetch", "https://github.github.com/gfm/", "escalate", "network", 60, "phone"],
    ["billing-service", "Bash", "git status", "allow", "git-read", 0, "approver"],
  ]
  return rows.map(([project, tool, what, outcome, ruleId, risk, channel], i) => ({
    seq: 18_204 - i,
    ts: new Date(Date.now() - i * 95_000).toISOString(),
    session: project === "docs-site" ? "s2" : "s1",
    event: "decision",
    channel,
    tool,
    project,
    cwd: `C:/dev/${project}`,
    inputJson: JSON.stringify(tool === "Bash" ? { command: what } : tool === "WebFetch" ? { url: what } : { file_path: what }),
    verdict: { outcome, ruleId, reason: "", risk, decidedBy: channel === "approver" ? "rules" : `human-${channel}` },
    latencyMs: channel === "approver" ? 3 : 41_000,
  }))
})()

const MARKETPLACE = {
  marketplaces: ["claude-plugins-official"],
  plugins: [
    { id: "pr-review@claude-plugins-official", name: "pr-review", marketplace: "claude-plugins-official", description: "Reviews a pull request: correctness, tests and style, with a summary to post.", version: "1.4.0", category: "Development", contents: { commands: 2, agents: 1, skills: 1, hooks: false, mcpServers: false, lspServers: false, dependencies: 0 }, installed: { version: "1.4.0", enabled: true } },
    { id: "frontend-design@claude-plugins-official", name: "frontend-design", marketplace: "claude-plugins-official", description: "Builds polished interfaces from a description, with your design system.", version: "2.1.0", category: "Design", contents: { commands: 0, agents: 0, skills: 3, hooks: false, mcpServers: false, lspServers: false, dependencies: 0 } },
    { id: "sql-helper@claude-plugins-official", name: "sql-helper", marketplace: "claude-plugins-official", description: "Explains and tunes SQL queries against a schema you give it.", version: "0.9.2", category: "Data", contents: { commands: 1, agents: 0, skills: 1, hooks: false, mcpServers: false, lspServers: false, dependencies: 0 } },
    { id: "auto-format@claude-plugins-official", name: "auto-format", marketplace: "claude-plugins-official", description: "Formats every file Claude changes.", version: "1.0.3", category: "Development", contents: { commands: 0, agents: 0, skills: 0, hooks: true, mcpServers: false, lspServers: false, dependencies: 0 }, refusal: "It runs permission hooks, which could let a call past the Approver, so Codehouse does not install it." },
  ],
}

let levelTries = 0

// The stand-in for the Host's admin API.
const realFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
  const p = new URL(url, location.href).pathname
  const json = (d: unknown) =>
    new Response(JSON.stringify(d), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  // Only the update view says an update is ready; the other pictures show Codehouse as it is day to day.
  if (p === "/api/update") return json(view === "update" ? UPDATE : { ...UPDATE, available: false, phase: "idle", ready: undefined })
  if (p === "/api/usage/report") {
    const q = new URL(url, location.href).searchParams
    return json({
      ...USAGE_REPORT,
      from: q.get("from") ?? USAGE_REPORT.from,
      to: q.get("to") ?? USAGE_REPORT.to,
    })
  }
  if (p === "/api/digest")
    return json({
      text: "In the last 24 hours: 214 calls went through automatically and 9 asked you.",
      askedYou: 9,
    })
  if (p === "/api/settings") return json(SETTINGS)
  // Documentation round, 21 Dec: cards on the Board, so its picture shows how it is used.
  if (p === "/api/board")
    return json({
      cards: [
        { id: "c1", title: "Export invoices as CSV", prompt: "Add a Download CSV button to the invoices page.", folder: "C:\\dev\\billing-service", column: "running", sessionId: "s1", createdAt: iso(-3 * 3_600_000) },
        { id: "c2", title: "Fix the broken docs links", prompt: "Find and fix every broken link in the docs.", folder: "C:\\dev\\docs-site", column: "review", sessionId: "s2", createdAt: iso(-5 * 3_600_000) },
        { id: "c3", title: "Plan the move to the new backup server", prompt: "Write a plan for moving backups.", folder: "C:\\dev\\ops", column: "todo", createdAt: iso(-26 * 3_600_000) },
        { id: "c4", title: "Rate limit the public API", prompt: "Add rate limiting to the public endpoints.", folder: "C:\\dev\\billing-service", column: "todo", createdAt: iso(-30 * 3_600_000) },
        { id: "c5", title: "Upgrade to Node 24", prompt: "Move the project to Node 24 and fix what breaks.", folder: "C:\\dev\\docs-site", column: "done", createdAt: iso(-72 * 3_600_000) },
      ],
    })
  if (p.startsWith("/api/files/list")) return json({ entries: FILES, more: 0 })
  if (p === "/api/push") return json({ ntfy: { enabled: false, listening: false, sent: 0 } })
  if (p === "/api/files/attach-data") return json({ rel: ".codehouse/attachments/demo-shot.png" })
  if (p === "/api/library" && init?.method === "PUT") {
    userRules = JSON.parse(String(init.body)) as Record<string, unknown>
    return json({ changed: [] })
  }
  if (p === "/api/library")
    return json({ path: "rules.user.yaml", errors: [], packs: PACKS, base: [], user: userRules })
  // O39: servers built in the MCP builder, for its page.
  if (p === "/api/mcp-servers")
    return json({
      servers: [
        { name: "jira-lookup", autostart: true, cpu: 20, memoryMb: 512, entry: "server.cjs", state: "running", limited: true, tools: [{ name: "find_issue" }, { name: "my_open_issues" }, { name: "sprint_summary" }] },
        { name: "release-notes", autostart: false, cpu: 10, memoryMb: 256, entry: "server.cjs", state: "running", limited: true, tools: [{ name: "draft_notes" }], lastDroppedAt: new Date(Date.now() - 40 * 60_000).toISOString(), drops: 2 },
        { name: "weather-lookup", autostart: false, cpu: 20, memoryMb: 512, entry: "server.cjs", state: "stopped", limited: true, tools: [] },
      ],
    })
  if (p === "/api/policy") return json(POLICY)
  if (p === "/api/suggestions") return json(SUGGESTIONS)
  if (p === "/api/policy/test")
    return json({
      outcome: "escalate",
      ruleId: "package-install",
      reason: "Installs packages from the network.",
      risk: 70,
    })
  // Owner, 8 Dec (more README pictures): the pages that read these drew nothing on an empty answer.
  // The three levels' examples, asked in the order Careful, Balanced, Hands-off: each lets a few more through.
  if (p === "/api/library/try") {
    const asks = (JSON.parse(String(init?.body ?? "{}")) as { asks?: unknown[] }).asks ?? []
    const allowed = [3, 6, 8][levelTries++ % 3]!
    return json({ verdicts: asks.map((_, i) => ({ outcome: i < allowed ? "allow" : "escalate", ruleId: "demo", reason: "", risk: 0 })) })
  }
  if (p === "/api/policy/remember/usage") return json({ rules: [] })
  if (p === "/api/wsl/distros") return json({ distros: [] })
  if (p === "/api/usage/drivers")
    return json({
      tools: { Read: 412, Edit: 187, Bash: 164, Grep: 96, Write: 41, Glob: 38, WebFetch: 9 },
      subagents: { "general-purpose": 6, Explore: 4 },
      skills: { "frontend-design": 3, simplify: 2 },
      bySession: {},
    })
  if (p === "/api/doctor") return json(DOCTOR)
  if (p === "/api/audit/verify") return json({ ok: true, files: 3, records: 18_204, problems: [], moreProblems: 0, anchors: 2 })
  if (p === "/api/audit/anchors") return json({ anchors: [{ seq: 18_150, ts: new Date(Date.now() - 3 * 3_600_000).toISOString(), strength: "signed", fingerprint: "9f3c 41a2 77de 0b19" }] })
  if (p === "/api/audit") return json({ records: AUDIT_ROWS })
  if (p === "/api/marketplace") return json(MARKETPLACE)
  if (p === "/api/chat/conversations") return json({ conversations: [] })
  if (p.startsWith("/api/")) return json({})
  return realFetch(input, init)
}

const sessions: SessionInfo[] = [
  {
    id: "s1",
    cwd: "C:/dev/billing-service",
    project: "billing-service",
    model: "claude-opus-5-5",
    mode: "default",
    state: "running",
    pendingApprovals: 2,
    createdAt: iso(-42 * 60_000),
  },
  {
    id: "s2",
    cwd: "C:/dev/docs-site",
    project: "docs-site",
    model: "claude-sonnet-5-5",
    mode: "acceptEdits",
    state: "waiting",
    pendingApprovals: 1,
    createdAt: iso(-18 * 60_000),
  },
  {
    id: "s3",
    cwd: "C:/dev/infra-scripts",
    project: "infra-scripts",
    model: "claude-sonnet-5-5",
    mode: "plan",
    state: "idle",
    pendingApprovals: 0,
    createdAt: iso(-3 * 3_600_000),
    title: "Plan the move to the new backup host",
    pinned: true,
  },
] as SessionInfo[]

function request(
  i: number,
  o: {
    session: string
    project: string
    tool: string
    input: Record<string, unknown>
    rule: string
    reason: string
    risk: number
    ago: number
  },
): PendingView {
  return {
    request: {
      id: `r${i}`,
      nonce: "n",
      kind: "permission",
      sessionId: o.session,
      toolUseId: `tu${i}`,
      toolName: o.tool,
      input: o.input,
      cwd: `C:/dev/${o.project}`,
      project: o.project,
      verdict: {
        outcome: "escalate",
        ruleId: o.rule,
        reason: o.reason,
        risk: o.risk,
        segments: [],
        decidedBy: "rules",
        policyHash: "h",
      },
      createdAt: iso(-o.ago),
      expiresAt: iso(600_000),
      payloadHash: "p",
    },
    rawInput: o.input,
    defaultToNo: o.risk >= 70,
    phone: i === 1 ? "delivered" : "none",
    hardDeadline: iso(1_800_000),
  } as PendingView
}

const pending: PendingView[] = [
  request(1, {
    session: "s1",
    project: "billing-service",
    tool: "Bash",
    input: { command: "git push origin feature/csv-export", description: "Push the branch" },
    rule: "git-push",
    reason: "Pushing to a remote shares your work outside this computer, so it waits for you.",
    risk: 55,
    ago: 95_000,
  }),
  request(2, {
    session: "s2",
    project: "docs-site",
    tool: "Bash",
    input: {
      command: "npm install remark-gfm@4.0.1",
      description: "Add GitHub tables to the docs",
    },
    rule: "package-install",
    reason: "Installing a package runs its install scripts on this computer.",
    risk: 42,
    ago: 40_000,
  }),
  request(3, {
    session: "s1",
    project: "billing-service",
    tool: "Edit",
    input: {
      file_path: "C:/dev/billing-service/src/invoices/export.ts",
      old_string:
        "export function toRows(invoices: Invoice[]) {\n  return invoices.map((i) => [i.id, i.total])\n}",
      new_string:
        "export function toRows(invoices: Invoice[]) {\n  return invoices.map((i) => [i.id, i.customer, i.issuedAt, i.total.toFixed(2)])\n}",
    },
    rule: "edit-source",
    reason: "Edits to source files wait for you while this session is in Manual mode.",
    risk: 24,
    ago: 12_000,
  }),
]// The layout check: ?tabs=N adds N live sessions with long titles, each a tab in the Soft look's top bar.
for (let i = 0; i < Math.min(40, Number(params.get("tabs") ?? 0) || 0); i++)
  sessions.push({
    id: `t${i}`,
    cwd: `C:/dev/a-project-with-a-rather-long-folder-name-${i}`,
    project: `a-project-with-a-rather-long-folder-name-${i}`,
    title: `Refactor the invoice export pipeline and its retry handling, part ${i + 1}`,
    model: "claude-sonnet-5-5",
    mode: "default",
    state: i % 3 === 0 ? "running" : "idle",
    pendingApprovals: 0,
    createdAt: iso(-(i + 1) * 60_000),
  } as SessionInfo)


function transcript() {
  const h = useStore.getState().handleEvent
  const say = (sessionId: string, message: unknown) =>
    h({ type: "sdk_message", sessionId, message })
  say("s1", {
    type: "system",
    subtype: "init",
    model: "claude-opus-5-5",
    slash_commands: ["compact", "review"],
    skills: [],
    mcp_servers: [{ name: "companion", status: "connected" }],
    plugins: [],
  })
  say("s1", {
    type: "user",
    message: { role: "user", content: "Add a CSV export to the invoices page, with tests." },
  })
  say("s1", {
    type: "assistant",
    message: {
      content: [
        {
          type: "text",
          text: "I'll look at how the invoices page loads its data, then add the export.",
        },
        {
          type: "tool_use",
          id: "t1",
          name: "Read",
          input: { file_path: "C:/dev/billing-service/src/invoices/page.tsx" },
        },
      ],
    },
  })
  say("s1", {
    type: "user",
    message: {
      content: [
        {
          type: "tool_result",
          tool_use_id: "t1",
          content: "export function InvoicesPage() { ... }",
        },
      ],
    },
  })
  say("s1", {
    type: "assistant",
    message: {
      content: [
        {
          type: "tool_use",
          id: "t2",
          name: "TodoWrite",
          input: {
            todos: [
              {
                content: "Add the CSV export function",
                status: "completed",
                activeForm: "Adding the export",
              },
              {
                content: "Add a Download CSV button",
                status: "in_progress",
                activeForm: "Adding the button",
              },
              {
                content: "Write tests for the export",
                status: "pending",
                activeForm: "Writing tests",
              },
            ],
          },
        },
      ],
    },
  })
  say("s1", {
    type: "user",
    message: { content: [{ type: "tool_result", tool_use_id: "t2", content: "ok" }] },
  })
  say("s1", {
    type: "assistant",
    message: {
      content: [
        {
          type: "tool_use",
          id: "t3",
          name: "Bash",
          input: { command: "npm test -- invoices", description: "Run the invoice tests" },
        },
      ],
    },
  })
  say("s1", {
    type: "user",
    message: {
      content: [
        {
          type: "tool_result",
          tool_use_id: "t3",
          content: "Test Files  3 passed (3)\n     Tests  14 passed (14)",
        },
      ],
    },
  })
  say("s1", {
    type: "assistant",
    message: {
      content: [
        {
          type: "text",
          text: [
            "The export works and the tests pass. I'd like to add the customer and the issue date to each row, and then push the branch so you can open a pull request.",
            "",
            "**What I did:**",
            "- **The button:** Download CSV sits beside Print on the invoices page.",
            "- **The file:** one row per invoice, with the total in pounds and pence.",
            "  - Dates are written as 2026-11-13.",
            "  - A comma in a customer's name is quoted.",
            "",
            "**Checks:**",
            "1. The new test fails when the export is removed.",
            "2. `npm test` passes.",
            "",
            "Shall I add the two columns?",
          ].join("\n"),
        },
      ],
    },
  })
  say("s2", {
    type: "user",
    message: { role: "user", content: "Tables in the docs don't render. Fix it." },
  })
  say("s2", {
    type: "assistant",
    message: {
      content: [
        {
          type: "text",
          text: "The markdown renderer has no GitHub table support. Adding **remark-gfm** fixes it; that needs a package install, which is waiting for you.",
        },
      ],
    },
  })
}

useStore.setState({
  conn: "open",
  hasToken: true,
  sessions: {},
  pending: {},
  resolved: {},
  transcripts: {},
  setupDone: true,
  theme,
})
useStore.getState().handleEvent({
  type: "hello",
  sessions,
  pending,
  health: {
    approver: { state: "up", errors: [] },
    relay: { state: "connected", devices: 1 },
    signin: {
      signedIn: true,
      email: "alex@example.com",
      organization: "Example Ltd",
      managedPolicy: "detected",
      orgOk: true,
    },
    killSwitch: { engaged: false, approverConfirmed: true },
    pwsh: { running: true },
  },
  usage: {},
})
transcript()
useStore.getState().setUpdate(UPDATE)

// The stand-in for the Host's WebSocket: answers the commands screens send by themselves (earlier sessions, search,
// the context meter). Events still come from handleEvent above.
const HISTORY = [
  {
    sessionId: "h1",
    title: "Move the invoice emails to the new template",
    cwd: "C:/dev/billing-service",
    lastModified: now - 26 * 3_600_000,
    meta: { pinned: true },
  },
  {
    sessionId: "h2",
    title: "Why does the docs build take four minutes?",
    cwd: "C:/dev/docs-site",
    lastModified: now - 3 * 86_400_000,
    meta: {},
  },
  {
    sessionId: "h3",
    title: "Add a dry run to the backup script",
    cwd: "C:/dev/infra-scripts",
    lastModified: now - 9 * 86_400_000,
    meta: {},
  },
]
const CONTEXT = {
  totalTokens: 61_400,
  maxTokens: 200_000,
  percentage: 30.7,
  categories: [
    { name: "Messages", tokens: 38_900, kind: "used" },
    { name: "System tools", tokens: 12_100, kind: "used" },
    { name: "System prompt", tokens: 6_200, kind: "used" },
    { name: "Memory files", tokens: 4_200, kind: "used" },
    { name: "Free space", tokens: 138_600, kind: "free" },
  ],
}
function answer(command: { type: string; query?: string }): unknown {
  if (command.type === "list_history") return HISTORY
  if (command.type === "context_usage") return CONTEXT
  if (command.type === "search_history")
    return {
      complete: true,
      hits: HISTORY.slice(0, 1).map((h) => ({
        ...h,
        snippets: [`... send the ${command.query ?? ""} with the new template ...`],
      })),
    }
  return {}
}
class DemoSocket {
  static readonly OPEN = 1
  readyState = 1
  onopen?: () => void
  onmessage?: (m: { data: string }) => void
  onclose?: () => void
  constructor() {
    setTimeout(() => this.onopen?.(), 0)
  }
  send(raw: string) {
    const { cmdId, command } = JSON.parse(raw) as { cmdId: string; command: { type: string } }
    const data = answer(command)
    setTimeout(
      () => this.onmessage?.({ data: JSON.stringify({ type: "reply", cmdId, ok: true, data }) }),
      120,
    )
  }
  close() {}
}
window.WebSocket = DemoSocket as unknown as typeof WebSocket
sessionStorage.setItem("gatehouse.token", "demo")
startConnection()
if (view === "workspace")
  useStore.setState({ route: "workspace", selectedSession: "s1", panes: ["s1", "s2"] })
// One session filling the window, for the README's first picture.
else if (view === "workspace-one")
  useStore.setState({ route: "workspace", selectedSession: "s1", panes: ["s1"] })
else if (view === "settings") useStore.setState({ route: "settings" })
else if (view === "policy") useStore.setState({ route: "policy" })
else if (view === "sessions") useStore.setState({ route: "sessions" })
else if (view === "usage") useStore.setState({ route: "usage" })
else if (view === "dashboard") useStore.setState({ route: "dashboard" })
else if (view === "mcp") useStore.setState({ route: "mcp" })
// O55: the phone's More tab.
else if (view === "more") useStore.setState({ route: "more" })
else if (view === "setup") useStore.setState({ route: "setup" })
// The little fighter at work: the workspace with nothing waiting, while the first session runs a command.
else if (view === "working")
  useStore.setState({
    route: "workspace",
    selectedSession: "s1",
    pending: {},
    activity: { s1: { phase: "running", since: Date.now() - 12_000, tool: "Bash", toolUseId: "t9", target: "npm test" } },
  })
// R-496 (owner FI-149): Everworld's programme session with 80 open worker runs, for phone-browser.test.ts to open the
// HQ panel and check the session's own text keeps its place.
else if (view === "hq-programme")
  useStore.setState((st) => {
    const s1 = st.sessions.s1
    if (!s1) return {}
    const workers = Object.fromEntries(
      Array.from({ length: 80 }, (_, i) => [`w${i}`, { ...s1, id: `w${i}`, hq: "worker" as const, state: "idle" as const, title: `Worker run ${i + 1}` }]),
    )
    return { route: "workspace", selectedSession: "s1", pending: {}, sessions: { ...st.sessions, ...workers, s1: { ...s1, hq: "programme" as const } } }
  })
// REV-047 H1: the first session working with four background tasks, for phone-browser.test.ts to press Stop once
// and check that nothing moves where the second press goes.
else if (view === "stop-armed")
  useStore.setState((st) => ({
    route: "workspace",
    selectedSession: "s1",
    pending: {},
    sessions: st.sessions.s1
      ? { ...st.sessions, s1: { ...st.sessions.s1, state: "running", background: ["Sweep the auth module", "Sweep billing", "Sweep docs", "Sweep tests"] } }
      : st.sessions,
  }))
else if (view === "perf") {
  // W1-18: one session with 10,000 messages, for scripts/perf-check.ts to scroll and measure.
  const fence = "```"
  const items = Array.from({ length: 10_000 }, (_, i) =>
    i % 2 === 0
      ? {
          id: `p${i}`,
          kind: "user" as const,
          at: Date.now() - (10_000 - i) * 1000,
          text: `Message ${i}: carry on with the next item.`,
        }
      : {
          id: `p${i}`,
          kind: "text" as const,
          at: Date.now() - (10_000 - i) * 1000,
          text: `Reply ${i}. Built the item and ran the tests.\n\n${fence}ts\nconst n = ${i}\n${fence}`,
        },
  )
  useStore.setState({
    route: "workspace",
    selectedSession: "s1",
    panes: [],
    transcripts: { s1: { items, todos: [], seq: items.length } },
  })
  // The demo only: a way for a scroll check to stream output in, as a working session does (scripts/scroll-check).
  ;(window as unknown as { __demoStream?: (text: string) => void }).__demoStream = (text: string) =>
    useStore.setState((st) => {
      const t = st.transcripts.s1!
      const last = t.items.at(-1)
      const items =
        last?.kind === "text" && last.id.startsWith("live")
          ? [...t.items.slice(0, -1), { ...last, text: last.text + text }]
          : [...t.items, { id: `live${t.items.length}`, kind: "text" as const, at: Date.now(), text }]
      return { transcripts: { ...st.transcripts, s1: { ...t, items } } }
    })
} else if (SCREEN_ROUTES.includes(view as Route)) useStore.setState({ route: view as Route })
else useStore.setState({ route: "approvals", selectedRequest: "r1" })
for (const r of ["r1", "r2", "r3"]) useStore.getState().markSeen?.(r)

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    {view === "notch" ? (
      // Mac fork: the wing beside the notch, on a stand-in for the menu bar and the notch it sits against.
      <div style={{ display: "flex", background: "#2b2b30", height: 520, alignItems: "flex-start" }}>
        <div style={{ width: 180, height: 32, background: "#000", borderRadius: "0 0 10px 10px", marginLeft: 120 }} />
        <NotchMac />
      </div>
    ) : (
      <div className="h-full">
        <App />
      </div>
    )}
  </StrictMode>,
)

// Views that need a click or a scroll once the page is up.
setTimeout(() => {
  if (view === "update")
    [...document.querySelectorAll(".rail button")]
      .find((b) => b.textContent?.startsWith("Update"))
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  if (view === "settings")
    [...document.querySelectorAll("legend")]
      .find((l) => l.textContent === "Updates")
      ?.scrollIntoView({ block: "start" })
  document.body.dataset.ready = "1"
}, 800)
