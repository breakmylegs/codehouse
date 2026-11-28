# Neighbourhood Watch: what its own pages should do (O56)

Owner, 25 Nov: make CNW's own pages much more useful. Today they are the Board (computers and how many requests wait
on each), the Inbox, Server, You and People; anything else means opening one computer's whole interface at `/app/`.
This note compares CNW with comparable tools, ranks the owner's list by value and by risk, and sets the order they are
built in. Each is released as it is done, with an ADR.

CNW stays a relay. Nothing here stores a transcript on the server. Where a feature keeps something (an activity
record, a usage total), the design says what, for how long, and that it can be switched off.

## What comparable tools do

Sources were read on 26 Nov 2026.

| | Overview | Alerts | Usage | Remote work | Care and admin | Security |
|---|---|---|---|---|---|---|
| Claude Code Remote Control and Agent View ([Remote Control](https://code.claude.com/docs/en/remote-control), [Agent View](https://code.claude.com/docs/en/agent-view)) | Grouped by Needs input, Working, Ready for review and Completed; a one-line summary, age and PR badge per row; filters | Two push toggles: when Claude decides, when action is needed | `/usage` only | Server mode, capacity, worktrees | Online dot; sign out everywhere | Outbound only; short-lived scoped credentials; trusted devices; a permission cannot be answered from the peek panel |
| [Marc Nuri's dashboard](https://blog.marcnuri.com/ai-coding-agent-dashboard) | Cards by device: project, branch, PR, model, context %, status | Browser push for needs you, PR opened and done, with a deep link; sound only for needs you | Context % | Start on a device; Implement issue and Review PR templates from a GitHub URL | A session that stops reporting is flagged stale | Pre-shared key or password |
| [Kandev](https://github.com/kdlbs/kandev) | Kanban | None stated | Experimental budgets | Schedules, webhooks, YAML workflows | Executors over SSH, Docker, Kubernetes | Owner-only executors |
| [agent-fleet](https://github.com/k-k1/agent-fleet) | Cards with state, model and context | Slack or Discord thread per session with buttons; web push | Tokens by agent and model over 24 h, 7 d and 30 d; calls with no count shown as unmeasured, not free | Schedules; resume a turn after a usage limit lifts | Resource quotas | OAuth; a threat model |
| [Vibeyard](https://raw.githubusercontent.com/elirantutia/vibeyard/main/README.md) | Tabs and grid | Smart alerts: context bloat, missing tools, session health | Spend per session | Kanban spawns | Readiness score | Shares with a PIN |
| [Mission Control](https://raw.githubusercontent.com/builderz-labs/mission-control/main/README.md) | Sessions, fleet, pipeline | Alerts and webhooks | Tokens and cost | Queue API, cron templates | Logs, audit, heartbeats | Roles, API keys, an approval record before done |
| [Agent Trail](https://camtrik.github.io/agent-trail/) | Activity across agents | None | Tokens and US dollars by session, project and model | None | None | Local and read-only |

What the research adds, and what it warns against:

- **Added:** a *stalled* state distinct from offline (Nuri); grouping and filters like Agent View's; sound only for
  what needs you, and a deep link to it; usage that counts unreported calls as *unmeasured*; a PR badge; *sign out
  everywhere* for a person; health warnings such as a nearly full context.
- **Warned against:** answering an approval from a notification with no proof of who you are (Agent View will not
  even answer from its peek panel); starting work from a webhook or a write-scoped API token; a digest that names
  projects in clear text (invariant 9); a server-side kill switch that the relay alone could pull.
- **Dropped:** Wake-on-LAN. No comparable tool offers it, CNW runs in a VM that is rarely on the same network segment
  as a sleeping laptop, and a computer that is asleep is shown as offline already.

## Ranked, and the order they are built in

Value is what it saves the owner each day; risk is what it could let through if it went wrong.

| Order | Feature | Value | Risk | Why here |
|---|---|---|---|---|
| 1 | **Fleet view** | High | Low | Read-only, from what each computer already sends; the biggest gap today |
| 2 | **Better alerts** | High | Medium | Alerts are why CNW is opened; Approve and Deny in a push need care |
| 3 | **Computer care** | Medium | Medium | Version, history and update nudges are cheap; safe mode and the kill switch from CNW need a passkey to undo |
| 4 | **Usage and spend** | Medium | Low | Totals only; budgets alert and never stop anything unless switched on |
| 5 | **Activity feed and digest** | Medium | Medium | Kept as metadata only, 30 days, switchable off; the digest carries counts unless end to end encrypted |
| 6 | **Server admin** | Medium | Low | Certificate, disk, logs, backups, audit filters and CSV, `/metrics` behind a token |
| 7 | **Integrations** | Low | Medium | Per-person API tokens read-only by default; MQTT status only |
| 8 | **Start or queue work remotely** | High | High | The only one that makes a computer act; off by default and allowed per computer on that computer; last, with a threat-model entry |

### 1. Fleet view
Every session on every paired computer on one page, grouped as Needs you, Working, Stalled, Error, Idle and Ended. Each
row: the computer, the project, the branch, the model, how full the context is, last activity, and a PR badge. Filters
by computer, project and state, and a search box. A row opens that session on its computer in a new tab. A session is
**stalled** when its computer is online but the session has sent nothing while it says it is working, for longer than
the owner's setting (default 10 minutes). The computers already send their session list to CNW for the Board's counts;
the fleet view needs only more of each row, redacted on the computer first (invariant 12), and nothing is kept.

### 2. Better alerts
Per computer and per channel (web push, ntfy, Slack): needs me, finished, PR opened, error, stalled, computer offline,
computer's Codehouse out of date. Quiet hours per person. A notification opens the request or session it is about.
Web push carries **Approve** and **Deny** only for Low and Moderate risk (under 70), with the existing single-use codes,
audited as a push decision; Severe needs a passkey or a recent sign-in and always opens the page, and High opens the
page too. Sound only for what needs you.

### 3. Computer care
Online and offline history per computer, its Codehouse version, a button to tell an out-of-date computer to update
(it updates through its own in-app updater, signed as now), and safe mode and the kill switch from CNW. Turning either
**on** is one click and logged; turning either **off** needs a passkey or a recent sign-in, and the computer checks the
signature, so the relay alone cannot undo a stop. Also **sign out everywhere** for a person (Remote Control).

### 4. Usage and spend
Tokens and the API-equivalent cost by computer, project and model over 24 hours, 7 days and 30 days, from each
computer's own usage report; calls without a count shown as unmeasured. How close each account is to its plan limits.
Optional budgets per computer or project that alert; stopping work at a budget is a separate switch, off by default.

### 5. Activity feed and daily digest
What finished, what waits, PRs opened and errors across all computers, by day. CNW keeps the event metadata (time,
computer, session, kind, project) for 30 days, which can be switched off; never a transcript or a command. The morning
summary goes to one chosen channel; to a push channel it carries counts only, and names only through the end to end
encrypted phone app.

### 6. Server admin
A warning before the certificate expires, disk space, a log viewer with full output, a backup schedule with a copy kept
off the server (to a WebDAV or S3-compatible store the owner names, encrypted first), audit log filters and CSV
export, and a read-only `/metrics` endpoint behind its own token for Prometheus or Uptime Kuma.

### 7. Integrations
Per-person API tokens with scopes, read-only unless a write scope is chosen, shown once, kept as hashes. An optional
MQTT publisher for Home Assistant: counts and states only (how many need you, per computer online or not), never
names; nothing can be approved or started over MQTT.

### 8. Start or queue work remotely
Off by default, and allowed per computer in that computer's own Codehouse settings, never from CNW. When allowed:
start a new session in one of that computer's recent project folders; queue a prompt to go into a session when it next
goes idle (and when a usage limit lifts, from agent-fleet); templates such as Implement issue and Review PR that take a
GitHub URL. Everything goes through that computer's rules and Approver exactly as if typed there, and is signed and
audited like a phone prompt (invariant 11). A threat-model entry covers it.

## Every page

Works on a phone (the phone layout's rules: one column, 44 px targets, nothing sideways) and matches the Mac look.
