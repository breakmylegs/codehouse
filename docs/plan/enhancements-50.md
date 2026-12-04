# Codehouse: 50 enhancements to make it the best of the best

Research for the owner, 30 Nov 2026. Read-only review of `C:\dev\gh-o56` (main at 58b4bed5) plus web research on the current state of the art. Nothing was built.

## Status (the programme, owner 29 Nov: "deep research 50 enhancements ... and then implement them")

Built in rank order; each with tests, break checks and an ADR, and a threat-model entry where it touches security.

- Rank 1, deferred-execution guard: built (ADR 0036, T181).
- Rank 3, settings kept in step between the PC and the Mac: your rules built, through CNW, end to end encrypted (ADR 0040, T183); remembered choices, prompts, launch profiles and appearance not yet.
- Rank 5, plan notes and revision diff: built (ADR 0039).
- Rank 50, reading comfort: built (ADR 0085), spacing to WCAG 1.4.12 and three system fonts.
- Rank 49, weekly retrospective: built (ADR 0084), counts only on push channels.
- Rank 48, tell me when this one finishes: built (ADR 0083); set from the desktop, the phone's bell waits for a Relay update.
- Rank 47, phone's last view offline: built (ADR 0081), kept as ciphertext, read only.
- Rank 46, plain requests in the palette: built (ADR 0080), plain matching, nothing that allows.
- Rank 45, approval drills: built (ADR 0079), off by default, page only.
- Rank 44, sandboxed dry run: not built on the PC; it runs inside Rank 8's sandbox (Seatbelt), which needs the Mac.
- Rank 43, Shortcuts and Siri: not built on the PC; App Intents are Mac files only and need the Mac's build (App Intents metadata) to prove them.
- Rank 42, agent-readiness score: built (ADR 0078), read only, on Insights.
- Rank 41, jump list and Dock menu: built (ADR 0077); the Mac side to build on the Mac.
- Rank 40, read aloud: built (ADR 0076), on request only.
- Rank 39, pairing mode: built (ADR 0075), one way, a clean checkout only.
- Rank 38, image diff: built (ADR 0074), side by side, swipe and overlay.
- Rank 37, sound cues: built (ADR 0073), off unless switched on.
- Rank 36, "Decide at my desk" from the phone: built (ADR 0072, T194); it only defers.
- Rank 35, cost anomaly notice: built (ADR 0071), a notice only.
- Rank 34, a shared scratchpad per project: built (ADR 0070, T193), notes carry their writer's taint.
- Rank 33, compare best-of-N runs file by file: built (ADR 0069), with Take this file.
- Rank 32, two-person rule for Severe: built (ADR 0068, T192), per project; Max approval leaves these to the two.
- Rank 31, suggested follow-up tasks: built (ADR 0067), suggest_task and cards; Manual mode, no profile yet.
- Rank 30, duplicate work detector: built (ADR 0066), in the session's menu, this conversation only.
- Rank 29, line-level AI attribution (Agent Trace): built (ADR 0065), git notes and Why is line N; no gutter marks yet.
- Rank 28, turn waterfall: built (ADR 0064), in the session's menu, for turns seen live.
- Rank 27, model and effort advisor: built (ADR 0063), in the start form; learns from sessions from now on.
- Rank 26, each computer's health on the CNW board: built (ADR 0062, T191), numbers only, words by CNW.
- Rank 25, Windows taskbar badge and progress: built (ADR 0061); the full exe build waits for package:check.
- Rank 24, keep worktree branches current: built (ADR 0060), offered and done on your click; no automatic mode yet.
- Rank 23, reorder queued messages: built (ADR 0059), Move up and Move down on held messages.
- Rank 22, follow the agent: built (ADR 0058), in the session's menu.
- Rank 21, policy lint: built (ADR 0057), on the Policy page's Rules tab; overlays and remembered choices not checked yet.
- Rank 20, assisted merge-conflict resolution: built (ADR 0056), from E-051's prediction; a merge already stopped is not read yet.
- Rank 19, prompt-cache efficiency: built (ADR 0055), per session in its menu; not kept over a restart.
- Rank 18, honeytoken tripwires: built (ADR 0054, T190), off unless switched on.
- Rank 17, escalation storm brake: built (ADR 0053, T189), on at 8 requests in five minutes; the near-identical-after-denial trigger not yet.
- Rank 16, retry and service status banner: built (ADR 0052, T188); the status page a connector, off until named.
- Rank 15, a readable diff on the phone for edit requests: built (ADR 0051), E-013's drawing shared with the phone.
- Rank 14, badge count on the phone app's icon: built (ADR 0050), a number only, set on the phone.
- Rank 13, word-level diffs and moves: built (ADR 0049) in the session's edits, the Changes pane's patches and the approval card; the side-by-side view already marked changed characters (CodeMirror's merge view), moves there not yet.
- Rank 12, worktree setup scripts: built (ADR 0048): your Setup actions, files copied in, a teardown.
- Rank 11, launch profiles: built on Sessions (ADR 0044); the palette, routines, phone and command line not yet.
- Rank 10, move a session between the PC and the Mac: needs both computers to prove; not built yet.
- Rank 9, secret paste guard: built (ADR 0043, T184).
- Rank 8, OS sandbox on the Mac and in WSL: not built on the PC; it needs the Mac (Seatbelt) or WSL (bubblewrap) to prove it.
- Rank 7, usage-limit forecast: built in the plan meter (ADR 0042); a pause button not yet.
- Rank 6, one triage list with Ready for review and peek: built on Approvals (ADR 0041); answering a question from peek not yet.
- Rank 4, MCP tool-definition pinning: built for the servers you build in Codehouse (ADR 0038, T182). Scanning the first listing for poisoning is not built: owner decision O58 says a flag holds nothing unless asked, and these servers are the session's own work.
- Rank 2, Windows away detection: built (ADR 0037); actionable Windows notifications (Deny and Open on a toast) not yet: they need a WinRT notification helper in the window app, a packaging change.

## How this list was made

1. **What Codehouse has.** Read CLAUDE.md, PRODUCT.md, ROADMAP.md, every heading of BUILD_REPORT.md, frontier-status.md, expansion-status.md, t3code-status.md, backlog.md, queue-2026-11-18.md, cnw-features.md and the list of ADRs (0001 to 0033). Codehouse already has a very large feature set: the whole frontier programme (D-001 to D-100), the expansion waves E3 to E6, the t3code items, CNW O56.1 to O56.7b, and the Mac work. Each candidate below was then checked against the source with a scan of `apps/*/src`, `packages/*/src`, `policy` and `packaging` (a small script, `C:\dev\.agentic-scratch\research\scan.cjs`, with the patterns in `p1.txt` to `p7.txt` beside it). The **Evidence** line for each item says what was checked. A zero means the scan matched nothing.
2. **State of the art.** Web research on Claude Code (desktop changelog, Agent View, sandboxing, Remote Control, auto mode), Cursor, Codex app, Conductor, Sculptor, Vibe Kanban, Superset, Claude Squad, Warp, Zed, Devin Review, Copilot Agent HQ, Jules, Happy, Plannotator, Agent Trace, MCP security papers, approval fatigue research and canary tokens. Sources are given for each item. Where a source is a standard platform document I cite it without having fetched it this session, and say so.
3. **Ranking.** Each item has a rank from 1 to 50 across the whole list: value to one power user running many sessions on a Windows PC and a Mac, weighed against effort and risk. Items are grouped by theme as asked, so the ranks are not in order inside the groups. Sizes: S is up to a few days, M about a week or two, L more.
4. **Rules kept.** Nothing here weakens an invariant. Where an idea touches one, the concern line says how the design keeps it. Ideas that could not be made safe are listed at the end as rejected. Nothing copies another product's look or name.

Left out because already built or already queued: CNW start or queue work remotely (O56.8 in cnw-features.md, not built yet but planned), in-turn batch approvals (D-022, listed for the owner), update tracks (T-133), copy-on-write worktrees on the Mac (T-090), and the browser-automation items (E2, listed for decision).

## The top 15 at a glance

| Rank | Item | Group | Size |
|---|---|---|---|
| 1 | Deferred-execution guard | Approvals and safety | S |
| 2 | Windows "away" detection and actionable Windows notifications | Approvals and safety | M |
| 3 | Settings, rules and prompts kept in step between the PC and the Mac | Running many sessions | M |
| 4 | MCP tool-definition pinning | Approvals and safety | S |
| 5 | Plan annotations and plan revision diff | Approvals and safety | M |
| 6 | One triage list with a Ready for review state and peek | Running many sessions | M |
| 7 | Usage-limit forecast and pacing | Insight and cost | S |
| 8 | OS sandbox for shell commands on the Mac and in WSL | Approvals and safety | M |
| 9 | Secret paste guard in the prompt box | Approvals and safety | S |
| 10 | Move a session between the PC and the Mac | Running many sessions | L |
| 11 | Launch profiles | Running many sessions | S |
| 12 | Worktree setup scripts | Running many sessions | S |
| 13 | Word-level diffs and moved-code detection | Reviewing and trusting changes | M |
| 14 | Badge count on the phone app's icon | Neighbourhood Watch and mobile | S |
| 15 | A readable diff on the phone for edit requests | Neighbourhood Watch and mobile | M |

---

## Approvals and safety

### Rank 1. Deferred-execution guard
- **What it does:** escalates any agent write that plants code to run later outside the Approver: `.git/hooks/*`, `git config core.hooksPath`, `.husky/*`, `.envrc` (direnv), `.vscode/tasks.json` tasks with `runOn: folderOpen`, `.vscode/launch.json`, `.devcontainer` post-create commands, and new or changed `scripts` lifecycle entries (`prepare`, `postinstall`, `pre*`) in package.json. The card shows what would run, and when.
- **Why it matters:** these files run code the next time you commit, open the folder or install, long after the call that wrote them was allowed. The Miasma worm (June 2026) used `.claude/settings.json`, `.cursor/rules` and `.vscode/tasks.json` together; the Cuckoo Attack paper describes project config files as a persistence vector because nobody revisits them. Sources: [CSA research note on instruction-file poisoning, Oct 2026](https://labs.cloudsecurityalliance.org/research/csa-research-note-agent-instruction-file-poisoning-20261027/), [Cuckoo Attack, arXiv 2509.15572](https://arxiv.org/html/2509.15572v1), [Miasma worm write-up](https://dev.to/toniantunovic/miasma-worm-how-opening-a-repo-in-claude-code-became-a-credential-theft-vector-5408), [tasks.json report](https://www.webpronews.com/cursors-hidden-trap-how-tasks-json-turns-ai-coders-into-silent-saboteurs).
- **Size:** S (a rule pack in `packages/policy`, golden cases, beside D-060).
- **Invariants:** only tightens. Escalate, never allow. Max approval answers rule escalations (owner, 14 Nov), so the owner may want this, like `.claude` settings, in the floor instead; list that choice for him.
- **Evidence:** `packages/policy/src/config-tamper.ts` (D-060) covers `.claude/settings*.json`, `.vscode/settings.json`, `.cursor`, `.codex` and Codehouse's own folders only. `expand.ts` names the git hooks a command would *fire* (D-013) but nothing guards *writing* them. No match for `tasks.json`, `.husky`, `.envrc` or `hooksPath` in `policy/` or `packages/policy/src`.

### Rank 2. Windows "away" detection and actionable Windows notifications
- **What it does:** brings the Mac's presence work to Windows. The Host reads idle time (`GetLastInputInfo`) and screen lock (`WTSRegisterSessionNotification`) so the escalation ladder (E-094) tells the phone at once when you are away, and waits when you are at the desk. The tray's plain balloon becomes a Windows toast with **Deny** and **Open** (and, only if the owner chooses, **Allow** under risk 70, never Severe, matching the push rules), hidden from the lock screen.
- **Why it matters:** the owner's standing rule O37 is that a Mac-only feature gets a Windows version. Windows today waits on the ladder even when you have walked away, and a waiting decision shows only "Open Codehouse from the tray icon". Sources: [Microsoft, interactive toasts](https://learn.microsoft.com/en-us/windows/apps/design/shell/tiles-and-notifications/adaptive-interactive-toasts) and [GetLastInputInfo](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getlastinputinfo) (standard docs, not fetched this session); Claude desktop's finish notifications ([desktop changelog](https://code.claude.com/docs/en/desktop-changelog)).
- **Size:** M (C# in `packaging/*.cs`, a Host hook, tests that skip on the Mac).
- **Invariants:** an Allow button must keep "allowing is deliberate" (PRODUCT.md) and D-092; safest is Deny and Open only. Toast text carries no command or path (same rule as the balloon today). Audited as a desktop decision.
- **Evidence:** `apps/host/src/away-mac.ts` and `presence-mac.ts` exist; `bootstrap.ts` line 396 wires `away` only when `process.platform === "darwin"`. `packaging/CodehouseApp.cs` line 991 is a plain `ShowBalloonTip`. `packaging/mac/AppDelegate.swift` lines 465 to 470 have Deny and Allow notification actions.

### Rank 4. MCP tool-definition pinning
- **What it does:** hashes each MCP server's full tool list (names, descriptions, input schemas) when you first approve it. If it changes, the server's tools escalate (never allow) until you look at a diff of what changed and approve it again. The first listing is also scanned for poisoning patterns (instructions in descriptions, hidden Unicode, as G21 does for calls).
- **Why it matters:** the "rug pull" is a recognised attack (OWASP MCP03): a server shows clean tools, is trusted, then changes a description to steer the model. Codehouse runs MCP servers that sessions themselves write (O39) and Home Assistant servers, so the risk is real here. Sources: [CSA whitepaper on MCP tool poisoning, May 2026](https://labs.cloudsecurityalliance.org/research-rb/csa-whitepaper-mcp-security-tool-poisoning-20260506-csa-styl/), [arXiv 2512.06556](https://arxiv.org/pdf/2512.06556v2), [rug-pull write-up](https://dev.to/node9_ai/the-mcp-rug-pull-when-the-tool-you-trusted-yesterday-becomes-malicious-today-4om).
- **Size:** S.
- **Invariants:** only tightens. Pins live in the data folder (D-060 already stops sessions writing there). Audited.
- **Evidence:** `apps/host/src/mcp-builder/bridge.ts` line 19 forwards `runner.client(name)?.tools` to sessions as they are, with no pin or comparison; no match for tool hashes or pins elsewhere.

### Rank 5. Plan annotations and plan revision diff
- **What it does:** on the plan card, select text to comment on, mark for removal or replace, plus an overall note. **Keep planning** sends it back as structured feedback. When the revised plan comes, the card shows what changed since the last version. Both versions and the notes go in the audit and the evidence pack.
- **Why it matters:** the plan is the cheapest place to steer. Today the choice is Approve or a free-text deny. Sources: [Plannotator](https://github.com/backnotprop/plannotator) (annotate, structured feedback, plan diff), [Jules plan editing](https://dev.to/dmaxdev/google-jules-review-the-async-coding-agent-worth-20month-4no).
- **Size:** M.
- **Invariants:** desktop only, because the phone cannot edit inputs (invariant 11). Feedback is a deny with a message, so no new permission path. C-012's dry run runs again on the revised plan.
- **Evidence:** `apps/web/src/components/ApprovalCard.tsx` lines 293 to 370 and 793: a plan is shown (or chunked, D-093) with Approve plan or deny. No match for a plan history or plan diff in `apps/host/src` or `apps/web/src`.

### Rank 8. OS sandbox for shell commands on the Mac and in WSL
- **What it does:** passes the Agent SDK's `sandbox` option so Bash and PowerShell commands run inside Seatbelt on the Mac and bubblewrap for WSL2 projects: writes only in the project and temp, network only through the existing G26 egress proxy's list, Codehouse's data folder and the Claude credential locations on the deny list. `failIfUnavailable: true` and `allowUnsandboxedCommands: false`, so it fails closed.
- **Why it matters:** rules decide what may run; a sandbox limits what a command that was allowed (or slipped through) can reach. Anthropic's own guidance is that both file and network isolation are needed. Native Windows is not supported by Claude Code's sandbox, so this is the Mac and WSL first; Windows keeps G26. Sources: [Claude Code sandboxing](https://code.claude.com/docs/en/sandboxing), [Anthropic engineering on sandboxing](https://anthropic.com/engineering/claude-code-sandboxing), [sandbox-runtime](https://github.com/anthropic-experimental/sandbox-runtime).
- **Size:** M (record the option in `docs/sdk-notes.md` first, as CLAUDE.md requires).
- **Invariants:** never set `autoAllowBashIfSandboxed` and never let the sandbox stand in for the Approver: the floor hook still answers ask and canUseTool still decides (invariant 2). Fail closed if the sandbox cannot start (invariant 1). The credentials deny list must name locations, never read them (invariant 6).
- **Evidence:** the Agent SDK in node_modules documents `sandbox` (`sdk.d.ts` around line 2333); no use of a sandbox option, Seatbelt or bubblewrap anywhere in Codehouse source; `docs/sdk-notes.md` does not mention it.

### Rank 9. Secret paste guard in the prompt box
- **What it does:** before a prompt or pasted text leaves for Anthropic, scans it with the same patterns the commit scan uses. If it finds a credential, it says so and offers: send it redacted, or turn it into a one-command secret (T-135 `request_secret`) so the value never enters the transcript.
- **Why it matters:** the commonest leak is the user pasting a log or `.env` into the chat. Codehouse guards what Claude commits and fetches, but not what you send. Source: [OWASP LLM02, sensitive information disclosure](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/) (standard reference, not fetched this session).
- **Size:** S.
- **Invariants:** local only, the value is never logged or audited (only that a finding was shown and what you chose). Redaction first (invariant 12).
- **Evidence:** `apps/web/src/surfaces/Workspace.tsx` `onPaste` (around line 3213) handles pictures and large pastes only; `secret-holds.ts` and `commit-scan.ts` cover commits and pushes; nothing scans outgoing prompts.

### Rank 17. Escalation storm brake
- **What it does:** when one session raises many escalations in a short time (say 8 in 5 minutes) or keeps asking near-identical things you denied, it pauses at the turn boundary and shows one summary card ("12 requests in 4 minutes, mostly network calls to new hosts") instead of a stream.
- **Why it matters:** approval fatigue is now an attack technique ("Human Approval Fatigue Exploitation", added to an open threat ruleset in March 2026), and a study of 409,000 commands found people approved about a third of malicious ones. Sources: [WorkOS on approval fatigue](https://workos.com/blog/approval-fatigue-agent-governance), [The Register on the approval game](https://www.theregister.com/a/5284236).
- **Size:** S.
- **Invariants:** only pauses, never allows. Audited.
- **Evidence:** D-018 risk budget is opt-in and sums risk; D-021 watches how fast *you* approve; D-075 watches repeated *failures*. None counts escalations per session per minute (frontier-status.md; `apps/host/src/hooks.ts` "burst" refers to checkpoints).

### Rank 18. Honeytoken tripwires
- **What it does:** plants a fake credential per project (for example a decoy `.env.decoy` and a fake cloud key, excluded from git through `.git/info/exclude`). Any read of the decoy file, or the decoy string appearing in a tool input, egress or commit, is a floor deny, freezes the session and tells the phone.
- **Why it matters:** a decoy catches misbehaviour whatever caused it (injection, a bad plan, a poisoned dependency), with almost no false positives because nothing legitimate touches it. Sources: [Tracebit on canaries for AI](https://tracebit.com/blog/canaries-in-the-era-of-generative-ai), [TechTarget on agent canaries](https://www.techtarget.com/cybersecurity/news/366650694/Can-agent-canaries-catch-rogue-AI-before-it-escapes), [arXiv 2603.28655](https://arxiv.org/html/2603.28655v1).
- **Size:** M.
- **Invariants:** only tightens. The decoy value is generated, never real, and must be on the redaction list so it never reaches the relay or logs in clear (invariant 12).
- **Evidence:** no match for honeytoken, canary token or decoy in the source. (E-100's "invariant canaries" test Codehouse's own guards, not the agent.)

### Rank 21. Policy lint
- **What it does:** on every save of the rules, and on the Policy page, lists rules that can never fire (shadowed by an earlier rule), rules that overlap with different outcomes, user rules a managed or pack rule overrides, and rules that have not matched anything in 90 days, each with a suggested fix.
- **Why it matters:** with base rules, packs, signed rule packs, the managed overlay, GPO and remembered choices, it is easy to write a rule that silently does nothing. Source: [AWS IAM Access Analyzer policy validation](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-policy-validation.html) (standard docs, not fetched this session).
- **Size:** S to M.
- **Invariants:** read only; fixes go through the normal save, D-024 and D-026.
- **Evidence:** no match for shadowed, unreachable or overlapping rules. G29 tracks use of remembered rules only; D-026 replays history, not rule structure.

### Rank 32. Two-person rule for Severe, opt-in per project
- **What it does:** for a project you mark, a Severe allow needs both the desktop chord and a passkey assertion from the phone within a short window. Either one alone is not enough; a timeout is a deny.
- **Why it matters:** for client production work, a second, independent confirmation is the classic control against a single mistaken or rushed approval. Sources: [WorkOS on blast radius](https://workos.com/blog/agent-permissions-blast-radius); D-024 already proposed a passkey for loosening.
- **Size:** S to M.
- **Invariants:** only tightens; reuses the WebAuthn path (invariant 8). Max approval answers every rule escalation by owner decision, so whether this still waits in Max (like locked tests) is the owner's choice.
- **Evidence:** no match for a co-sign or two-person rule; D-024's passkey option is listed for security in frontier-status.md, not built.

### Rank 44. Sandboxed consequence dry run (Mac first)
- **What it does:** for a risky shell command, offers **Try it in a copy**: the command runs in a throwaway copy of the project inside the sandbox (Rank 8) with no network, and the card shows the real files it created, changed or deleted before you decide.
- **Why it matters:** D-014 reads effects from the command's words; seeing them is stronger. D-014 listed shadow execution for later because Windows needs Sandbox or AppContainer; the Mac's Seatbelt makes it feasible there now. Source: [sandbox-runtime](https://github.com/anthropic-experimental/sandbox-runtime).
- **Size:** L.
- **Invariants:** the dry run is a Codehouse action, audited, never counts as approval; fails closed if the sandbox cannot start.
- **Evidence:** frontier-status.md D-014: "Shadow execution (Windows Sandbox, AppContainer) listed for IT and security".

### Rank 45. Approval drills
- **What it does:** opt-in practice: now and then the desktop shows a clearly marked practice card built from a known-bad pattern (never tied to a session, impossible to run), and Insights shows how often you caught them over time.
- **Why it matters:** the same research that found a third of malicious commands approved suggests attention can be trained, as phishing drills do. Codehouse already has code reading drills (E-074). Source: [The Register on the approval game](https://www.theregister.com/a/5284236).
- **Size:** S.
- **Invariants:** a drill can never reach canUseTool or a session; it must be visibly a drill so it never trains you to doubt real cards. Off by default.
- **Evidence:** E-074 drills are about code (`apps/web/src/lib/drills.ts`); nothing exercises approvals.

---

## Reviewing and trusting changes

### Rank 13. Word-level diffs and moved-code detection
- **What it does:** highlights the exact words that changed inside a line, and shows code that was moved or copied as a move rather than a delete plus an add, in the Changes pane, the approval card and the file view.
- **Why it matters:** agents often reformat or move blocks; line diffs then hide the one real change. Devin Review shows moves cleanly for this reason. Source: [Devin Review docs](https://docs.devin.ai/work-with-devin/devin-review).
- **Size:** M.
- **Invariants:** none.
- **Evidence:** no match for intra-line, word or character diffs, or move detection, in `apps/web/src` (`CodeViews.tsx` draws line diffs).

### Rank 20. Assisted merge-conflict resolution
- **What it does:** when a worktree's branch will not merge (E-051 predicts it, or a merge stops), shows a three-way view (base, yours, theirs) per conflict, with **Ask the session that made it** to resolve, and the result checked by the project's tests before you commit it.
- **Why it matters:** running many sessions in parallel makes conflicts routine; today Codehouse warns but leaves the fix to you. Sources: [Conductor](https://www.conductor.build/workflows/run-parallel-claude-codes), [Vibe Kanban](https://github.com/BloopAI/vibe-kanban).
- **Size:** M.
- **Invariants:** the session's edits go through the floor and Approver as usual; nothing commits by itself.
- **Evidence:** no match for conflict resolution or a merge tool; `git-panel.ts` only detects conflict markers; E-051 is a pre-check.

### Rank 22. Follow the agent
- **What it does:** a toggle on a session: the file viewer opens each file Claude edits or reads, at the line, as it happens.
- **Why it matters:** watching the work as it lands is the quickest way to catch a wrong turn early. Source: [Zed agent panel](https://zed.dev/docs/ai/agent-panel) ("follow the agent").
- **Size:** S.
- **Invariants:** none (read only, inside the session's folder).
- **Evidence:** no match for follow mode in `apps/web/src`.

### Rank 29. Line-level AI attribution in the open Agent Trace format
- **What it does:** records which line ranges in each commit came from which session and model, as Agent Trace records in git notes beside D-030's lineage, and shows them in the file view and in "Why is line N like this?" (D-081).
- **Why it matters:** it answers "did a person or an agent write this?" a year later, and is an emerging cross-tool standard (Cursor, Cline, OpenCode, Git AI). Sources: [Agent Trace spec](https://github.com/cursor/agent-trace), [InfoQ](https://www.infoq.com/news/2026/02/agent-trace-cursor), [Thoughtworks Radar](https://www.thoughtworks.com/radar/platforms/agent-trace).
- **Size:** M.
- **Invariants:** the record holds ranges, hashes and model names, never prompts or transcripts (invariant 12).
- **Evidence:** D-030 notes are per commit; D-081 cites the blamed commit; no match for authorship or Agent Trace in source.

### Rank 33. Compare best-of-N runs file by file
- **What it does:** beside the run bars (C-044), a diff between any two runs, and **Take this file from run B** to combine the best parts into the run you keep.
- **Why it matters:** two runs are often each right in different places; today you keep one whole run. Source: [Vibe Kanban attempts per task](https://github.com/BloopAI/vibe-kanban).
- **Size:** M.
- **Invariants:** taking a file is a desktop git action, audited.
- **Evidence:** help content for Runs: "a bar compares them ... Keep this one ... closes the other runs"; no run-to-run diff.

### Rank 38. Image diff
- **What it does:** changed images (PNG, JPEG, SVG) in Changes shown side by side, as a swipe and as an overlay, with sizes.
- **Why it matters:** agents change icons and screenshots; a binary "changed" line tells you nothing. Source: [GitHub, rendering and diffing images](https://docs.github.com/en/repositories/working-with-files/using-files/working-with-non-code-files#rendering-and-diffing-images) (standard docs, not fetched this session).
- **Size:** S.
- **Invariants:** SVG must be drawn sandboxed, as artifacts are (ADR 0003).
- **Evidence:** no match for image diff, swipe or onion views.

### Rank 39. Pairing mode for a worktree
- **What it does:** **Pair with this session** checks the worktree's branch out in your main checkout (when it is clean) and mirrors new edits there, so your editor, dev server and debugger see them; turning it off puts your branch back.
- **Why it matters:** reviewing by running the code in your own setup is the strongest check. Source: [Sculptor Pairing Mode](https://docs.imbue.com/features/pairing-mode).
- **Size:** M.
- **Invariants:** git operations from the desktop, refusing a dirty checkout; audited.
- **Evidence:** `apps/host/src/worktrees.ts` creates, merges and cleans up; no mirror or pairing; T-116 opens one file in VS Code.

---

## Running many sessions

### Rank 3. Settings, rules and prompts kept in step between the PC and the Mac
- **What it does:** your rules, remembered choices, prompt library, launch profiles, writing rules and appearance kept in step between your two computers, end to end encrypted through CNW (or a private git repository you name), each change signed by the machine that made it. Anything that tightens applies at once; anything that loosens arrives as a proposal that needs D-024's typed confirmation on the receiving machine.
- **Why it matters:** the owner works on both machines every day and today each has its own policy. Signed rule packs (C-055) and knowledge packs (D-080) exist but are manual export and import. Source: [VS Code Settings Sync](https://code.visualstudio.com/docs/configure/settings-sync) (standard docs, not fetched this session).
- **Size:** M.
- **Invariants:** relay holds ciphertext only (invariant 8); no credentials or tokens ever sync (invariant 6); managed policy and GPO still win; "remember" stays in the policy overlay (invariant 5). Read tolerantly (older versions).
- **Evidence:** no match for settings sync in source; `docs/plan` and BUILD_REPORT have no sync item.

### Rank 6. One triage list with a Ready for review state and peek
- **What it does:** one keyboard-first list across every session, grouped Needs you, Ready for review (finished with changes you have not marked viewed, sorted by D-089 review minutes), Working, Completed. **Space** peeks: the full question or last result, how long it has waited, linked PRs; number keys answer a question; arrows move on.
- **Why it matters:** with many sessions the bottleneck is review, not starting work. Claude Code's Agent View built exactly these groups; Codex's automations land in a review queue. Sources: [Agent View](https://code.claude.com/docs/en/agent-view), [Codex app](https://developers.openai.com/codex/app/features).
- **Size:** M.
- **Invariants:** permission requests still open the full card (Agent View refuses them from peek too); questions only from peek.
- **Evidence:** `apps/web/src/lib/needsYou.ts` lists sessions that need you on Approvals; no Ready for review state (no match) and no peek.

### Rank 10. Move a session between the PC and the Mac
- **What it does:** **Continue on my Mac** packages the session (Claude Code's session file, the worktree branch as a git bundle or pushed branch, and its Codehouse settings), sends it end to end encrypted through CNW, and the other computer resumes it under its own sign-in, org guard, policy and instruction pins.
- **Why it matters:** the owner moves between machines; today a session is tied to the computer that started it. Claude Code's teleport and community tools (commuter, codeteleport) show the demand. Sources: [teleport write-up](https://hackernoon.com/claude-code-launches-teleport-workflow-start-anywhere-continue-everywhere), [teleport across machines issue](https://claudeissues.com/issue/93892-docs-say-teleport-is-cloud-only-but-it-works-on-remote-control-sessions-from-ano).
- **Size:** L.
- **Invariants:** transcripts only as ciphertext through the relay (invariants 8 and 9), redacted where stored; never credentials (invariant 6); the receiving machine re-checks D-059 pins and its own org guard (invariant 14); audited on both sides.
- **Evidence:** no match for teleport or moving a session; "another computer" in source refers to chat hand-off between models (`chat/handoff.ts`).

### Rank 11. Launch profiles
- **What it does:** named presets: folder, model, effort, mode, worktree, resource level, limits, goal, and a first prompt with blanks (for example "Fix issue {url}"). Start one from the palette, a routine, the phone's startable routines or `npm run codehouse -- start --profile`.
- **Why it matters:** repeated set-up is the friction in running many sessions. Agent View sets defaults for the next dispatch; Codex has automations with presets. Sources: [Agent View](https://code.claude.com/docs/en/agent-view), [Codex app features](https://developers.openai.com/codex/app/features).
- **Size:** S.
- **Invariants:** a profile can never carry a mode above the project's autonomy cap (C-015) or bypass limits.
- **Evidence:** T-017 remembers only your last choices; no match for session templates or profiles.

### Rank 12. Worktree setup scripts
- **What it does:** per project, a setup step for each new worktree (install dependencies, copy listed untracked files such as `.env.local`, seed a database) and a teardown step, run as Codehouse actions with their output shown.
- **Why it matters:** a fresh worktree usually cannot run until it is set up, which wastes the first turns of every parallel session. Conductor and Superset both have this. Sources: [Conductor](https://www.conductor.build/workflows), [Superset](https://github.com/superset-sh/superset).
- **Size:** S.
- **Invariants:** steps go through the floor and policy as Codehouse actions (frontier section 6); copied secret files must stay out of the transcript and match the floor's secret globs.
- **Evidence:** no match for setup scripts or worktree includes; `worktrees.ts` creates the checkout only.

### Rank 23. Reorder queued messages
- **What it does:** messages waiting for the turn to end can be dragged or moved with Alt+Up and Alt+Down.
- **Why it matters:** small but daily; the Claude desktop app has it. Source: ROADMAP.md research notes ("queued messages you can reorder"), [desktop docs](https://code.claude.com/docs/en/desktop).
- **Size:** S.
- **Invariants:** none.
- **Evidence:** T-039 lists, edits, removes and sends now; no reorder (no match).

### Rank 24. Keep worktree branches current
- **What it does:** when main moves and a worktree is clean between turns, offers (or, if you allow it per project, does) a rebase onto main, runs the tests, and puts it back if they fail.
- **Why it matters:** long-running parallel branches drift and then conflict; small rebases are cheap. Source: [Conductor](https://www.conductor.build/workflows).
- **Size:** S to M.
- **Invariants:** a Codehouse git action through policy; never with uncommitted work; audited.
- **Evidence:** rebase appears only in the pull request actions (`forge/actions.ts`); T-083 fast-forwards the main checkout only.

### Rank 31. Suggested follow-up tasks
- **What it does:** at the end of a turn, Claude's suggested side tasks ("add a test for the empty case") appear as cards you can start as new sessions with a profile, or drop.
- **Why it matters:** captures good ideas without derailing the session in hand. The Claude desktop app added this. Source: [desktop changelog](https://code.claude.com/docs/en/desktop-changelog).
- **Size:** S.
- **Invariants:** starting needs your click (as T-121's start does).
- **Evidence:** T-020 suggests the next prompt only; no match for suggested tasks.

### Rank 34. A shared scratchpad per project
- **What it does:** a notes file per project that concurrent sessions can read and append to through the Companion (decisions, gotchas, "do not touch X, session B is on it"), visible and editable in the interface.
- **Why it matters:** parallel sessions repeat each other's discoveries. Agent teams with a shared task list are where agent tools are heading. Source: [Claude Code desktop: cross-session work](https://code.claude.com/docs/en/desktop-changelog).
- **Size:** M.
- **Invariants:** what a session that read untrusted content writes there carries its taint (D-016, D-017), so the notes cannot launder an injection; never shared across projects; redacted.
- **Evidence:** no match for scratchpad or shared notes; E-050 locks and E-055 handover notes are per session.

---

## Neighbourhood Watch and mobile

### Rank 14. Badge count on the phone app's icon
- **What it does:** the Home Screen icon shows how many decisions wait, set from the service worker and cleared as they are answered.
- **Why it matters:** a glance tells you whether anything needs you, without opening the app or reading a notification. Supported in Home Screen web apps since iOS 16.4. Source: [WebKit, Badging for Home Screen Web Apps](https://webkit.org/blog/14112/badging-for-home-screen-web-apps/).
- **Size:** S.
- **Invariants:** a number only, no content (invariant 9).
- **Evidence:** no `setAppBadge` in `apps/phone/src` (`sw.ts` sets notification tags only).

### Rank 15. A readable diff on the phone for edit requests
- **What it does:** for Write and Edit requests, the phone shows a rendered, read-only diff (old and new, the risky lines marked) instead of the raw input text.
- **Why it matters:** most phone decisions are about edits, and raw JSON is hard to judge on a 390 px screen. Remote Control and Happy show diffs on the phone. Sources: [Remote Control](https://code.claude.com/docs/en/remote-control), [Happy](https://github.com/slopus/happy).
- **Size:** M.
- **Invariants:** inside the end to end encrypted detail only, never in push channels (invariant 9); read only (invariant 11).
- **Evidence:** `apps/phone/src/App.tsx` Detail (around line 595) shows "What will run" as text with the escalating part marked; no diff view in the phone app.

### Rank 26. Each computer's health on the CNW board
- **What it does:** per computer: memory pressure and the memory governor's state, on battery or mains, disk free, Approver latency and evaluator timeouts (O30), and how many sessions are suspended, with a warning when one is struggling.
- **Why it matters:** when a session stalls remotely you want to know whether the machine is the cause. CNW shows its own server's health but not the computers'. Source: [agent-fleet resource quotas](https://github.com/k-k1/agent-fleet), cited in cnw-features.md.
- **Size:** S.
- **Invariants:** numbers only, sent by the computer, redacted; nothing CNW can act on.
- **Evidence:** `apps/cnw/src/server.ts` line 1402 reports CNW's own memory; `board.ts` has no computer resource fields.

### Rank 36. "Decide at my desk" from the phone
- **What it does:** a button on the phone card that stops further pings for that request and moves it to the top of the desktop queue, for things you would rather see on a big screen.
- **Why it matters:** today the only phone choices are decide now or ignore it and keep being told. Source: E-094's ladder and Agent View's peek model ([Agent View](https://code.claude.com/docs/en/agent-view)).
- **Size:** S.
- **Invariants:** only defers; the request still times out to deny as now (invariant 1).
- **Evidence:** the phone Detail offers allow, deny, answer; snooze exists for sessions in the desktop sidebar (T-025), not for a request on the phone.

### Rank 43. Shortcuts and Siri on the Mac
- **What it does:** App Intents in the Mac app: "How many Codehouse decisions are waiting?", "Pause project X", "Open the next decision", usable from Shortcuts, Spotlight and Siri.
- **Why it matters:** hands-free status and quick tightening actions fit the Mac and the owner's "away from the desk" use. Source: [Apple App Intents](https://developer.apple.com/documentation/appintents) (standard docs, not fetched this session).
- **Size:** M (Mac files only, per the two-machines rule; Windows equivalent is the existing CLI).
- **Invariants:** read and tightening actions only; nothing can allow.
- **Evidence:** no match for AppIntent or Siri in `packaging/mac`.

### Rank 47. The phone keeps its last view when offline
- **What it does:** the phone app keeps the last session list, statuses and pending requests it received (still encrypted at rest under the phone's key) and shows them, marked with their age, when there is no signal; decisions still need a live connection.
- **Why it matters:** on a train or plane you can still see what was happening and plan, instead of a blank screen. Source: [Happy](https://github.com/slopus/happy) (encrypted client-side storage).
- **Size:** S to M.
- **Invariants:** stored only as ciphertext or under the non-extractable key (invariant 9); no decision from stale data (nonce and expiry still checked, invariant 8).
- **Evidence:** `apps/phone/src/storage.ts` keeps the device key and settings; drafts are kept (T-101) but sessions and requests are fetched live only.

### Rank 48. "Tell me when this one finishes" per session
- **What it does:** a bell on a session (desktop and phone) for one notification when that session's turn or goal ends, whatever the global notification settings.
- **Why it matters:** often only one session in ten matters right now. Source: [Marc Nuri's dashboard](https://blog.marcnuri.com/ai-coding-agent-dashboard) (per-session alerts, cited in cnw-features.md).
- **Size:** S.
- **Invariants:** push channels carry the redacted summary only (invariants 9 and 12).
- **Evidence:** Notifications by kind are global (BUILD_REPORT, 4 Nov); no per-session watch in `apps/phone/src/App.tsx` or the web app.

---

## Insight and cost

### Rank 7. Usage-limit forecast and pacing
- **What it does:** beside the plan meter: "at this rate you reach the 5-hour limit at 15:40; these three sessions are 70% of it", with **Pause the lowest priority** and an earlier warning to limit-pause.
- **Why it matters:** limits are the main brake on running many sessions, and a forecast lets you choose what to slow before everything pauses. The ROADMAP listed a usage forecast (item 13.7) that was never built. Source: [agent-fleet](https://github.com/k-k1/agent-fleet) (resume after limits, cited in cnw-features.md).
- **Size:** S.
- **Invariants:** advice only; pausing is your click.
- **Evidence:** `plan-usage.ts`, `PlanMeter.tsx` and `limit-pause.ts` use `resetsAt` and thresholds; no projection (no match for forecast or rate).

### Rank 16. Retry and service status banner
- **What it does:** shows when the SDK is retrying a request (the `api_retry` message: why, and the next try in N seconds), and, through an opt-in connector, whether Anthropic's public status page reports an incident, so "Anthropic is slow" is told apart from "this session is stuck".
- **Why it matters:** a quiet session today could be thinking, stuck or waiting on an outage. Source: Agent SDK `SDKAPIRetryMessage` (`sdk.d.ts` around line 3878).
- **Size:** S.
- **Invariants:** the status connector is off until switched on and can only inform (owner, 9 Nov); record the SDK message in sdk-notes.
- **Evidence:** no handling of `api_retry` anywhere in source.

### Rank 19. Prompt-cache efficiency
- **What it does:** per session, the share of input served from cache and the events that broke it (a model switch, an instruction file edited mid-session, idle past the cache lifetime), with the estimated cost of each.
- **Why it matters:** cache misses are the largest hidden cost in long agent sessions, and some causes are under your control. Source: [Anthropic prompt caching docs](https://docs.claude.com/en/docs/build-with-claude/prompt-caching) (standard docs, not fetched this session).
- **Size:** S to M.
- **Invariants:** none.
- **Evidence:** `usage.ts` and `model-pricing.ts` read cache tokens for pricing; no cache insight (no match).

### Rank 27. Model and effort advisor
- **What it does:** from your own history (D-076 cost per change, D-078 claim calibration, D-072 failures), suggests a model and effort when you start a kind of task in a project ("Sonnet at High has had the same verified rate here at a third of the cost").
- **Why it matters:** most users default to the biggest model; your own outcomes are the best guide. Source: [Anthropic, choosing a model](https://docs.claude.com/en/docs/about-claude/models/choosing-a-model) (standard docs, not fetched this session).
- **Size:** M.
- **Invariants:** advice only, never switches by itself.
- **Evidence:** no match for a model recommendation; the data exists in Insights.

### Rank 28. Turn waterfall
- **What it does:** for each turn, a bar showing where the time went: model, each tool, hooks and the Approver, and waiting for you, with the slowest steps named.
- **Why it matters:** it shows whether a slow session is the model, a slow test or you. The OpenTelemetry GenAI agent spans describe exactly these parts. Sources: [OTel GenAI agent spans](https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-agent-spans/), [Dash0 explainer](https://www.dash0.com/knowledge/opentelemetry-genai-semantic-conventions-explained).
- **Size:** M.
- **Invariants:** from the audit and timings already kept; nothing new leaves the computer.
- **Evidence:** B36 exports decision spans to a file and `TracesPanel.tsx` (E-040) shows the project's own app traces; no per-turn waterfall (no match).

### Rank 30. Duplicate work detector
- **What it does:** per session, repeated reads of an unchanged file, identical searches and test runs repeated with nothing changed, with the tokens they cost and a suggested CLAUDE.md line.
- **Why it matters:** waste you can fix once and save on every later session. Source: [Dash0 on comparing tool and inference calls](https://www.dash0.com/knowledge/opentelemetry-genai-semantic-conventions-explained).
- **Size:** S.
- **Invariants:** none.
- **Evidence:** D-077 covers unused instructions; no match for duplicate reads.

### Rank 35. Cost anomaly notice
- **What it does:** a calm notice when a session spends at several times its project's usual rate per turn or per change.
- **Why it matters:** catches a runaway loop or a context blow-up early, before a budget alert. Source: [agent-fleet usage tracking](https://github.com/k-k1/agent-fleet).
- **Size:** S.
- **Invariants:** notice only (budgets never stop work unless switched on, ADR 0030).
- **Evidence:** no match for anomaly or spike detection on spend; budgets (O56.4b) alert on totals.

### Rank 42. Agent-readiness score per project
- **What it does:** one score with fixes: CLAUDE.md present and fresh (D-082), a test command found and fast, lint and type checks, locked tests, architecture and fitness files, autonomy cap set.
- **Why it matters:** projects set up well need far fewer approvals and produce better work; this makes the set-up visible. Source: [Vibeyard readiness score](https://raw.githubusercontent.com/elirantutia/vibeyard/main/README.md) (cited in cnw-features.md).
- **Size:** S.
- **Invariants:** read only.
- **Evidence:** `ReadinessPanel.tsx` is release readiness (E-058); no project agent-readiness score.

### Rank 49. Weekly retrospective
- **What it does:** once a week, trends of approvals, autonomy, cost per change and failures, with what to tighten and what could be loosened (as proposals through D-024).
- **Why it matters:** the daily digest says what happened; a weekly view shows direction. Source: [Mission Control](https://raw.githubusercontent.com/builderz-labs/mission-control/main/README.md) (cited in cnw-features.md).
- **Size:** S.
- **Invariants:** counts only on push channels (invariant 9).
- **Evidence:** no match for a weekly report; the digest (O56.5) is daily.

---

## Polish and accessibility

### Rank 25. Windows taskbar badge and progress
- **What it does:** the taskbar button shows the number of waiting decisions as an overlay, and progress while Extreme or goal runs carry on.
- **Why it matters:** the Mac's Dock already shows a badge; parity under O37, and a glanceable signal without notifications. Source: [Microsoft, taskbar overlay icons](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-itaskbarlist3-setoverlayicon) (standard docs, not fetched this session).
- **Size:** S.
- **Invariants:** a count only.
- **Evidence:** `packaging/mac/AppDelegate.swift` sets `badgeLabel`; no `ITaskbarList3` or overlay in `packaging/*.cs`.

### Rank 37. Sound cues
- **What it does:** optional short, distinct sounds for needs you, finished and failed, following quiet hours and the interruption budget (D-087).
- **Why it matters:** with many sessions across two screens, a sound is the least disruptive way to know something needs you without looking. cnw-features.md recommends "sound only for what needs you". Source: [Marc Nuri's dashboard](https://blog.marcnuri.com/ai-coding-agent-dashboard).
- **Size:** S.
- **Invariants:** none.
- **Evidence:** no audio code in the web app (no match for `Audio` or `AudioContext`).

### Rank 40. Read aloud
- **What it does:** speaks a session's ten-minute summary (O42), a turn's result or the decision card on request, through the system voice.
- **Why it matters:** hands-free updates while away from the screen, and a help for low-vision users beyond screen reader mode. Source: [MDN Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API) (standard docs, not fetched this session).
- **Size:** S.
- **Invariants:** on request only; untrusted content is read only when you ask for it.
- **Evidence:** no match for `speechSynthesis` or read aloud.

### Rank 41. Jump list and Dock menu
- **What it does:** right-click on the taskbar or Dock icon: new session in a recent folder, start a launch profile, open the next decision, pause everything.
- **Why it matters:** starts common work without opening the window. Source: [Microsoft jump lists](https://learn.microsoft.com/en-us/windows/win32/shell/taskbar-extensions) (standard docs, not fetched this session).
- **Size:** S.
- **Invariants:** no allow from a menu.
- **Evidence:** no match for `JumpList` or `applicationDockMenu` in `packaging`.

### Rank 46. A palette that understands plain requests
- **What it does:** Ctrl+K accepts "pause every session in tripboard" or "show yesterday's Severe denials" and maps it to existing commands, showing what it will do before it does it.
- **Why it matters:** with hundreds of commands, finding the right one is work. Source: [Warp agents](https://docs.warp.dev/agent-platform/warp-agents).
- **Size:** M.
- **Invariants:** only commands that exist; never policy loosening; the usual confirmations; a model through 127.0.0.1 only if one is used (ADR 0010), otherwise plain matching.
- **Evidence:** `apps/web/src/lib/commands.ts` and `shortcuts.ts` register commands by name; no request parsing.

### Rank 50. Reading comfort settings
- **What it does:** letter and line spacing and an alternative reading font for transcripts and diffs, beside the existing text size.
- **Why it matters:** long reviews are reading work; spacing helps people with dyslexia and tired eyes (WCAG 1.4.12 text spacing). Source: [WCAG 2.2, text spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html) (standard docs, not fetched this session).
- **Size:** S.
- **Invariants:** none.
- **Evidence:** `apps/web/src/lib/appearance.ts` has text size; no spacing or reading-font choice (no match).

---

## Rejected because they would break an invariant

| Idea | Seen in | Why rejected |
|---|---|---|
| Continue a session in Anthropic's cloud, or pull a cloud session in (teleport from the web) | Claude desktop "Continue in cloud" | The cloud session runs without the floor hook, the Approver and the audit (invariants 2 and 13). The PC to Mac move (Rank 10) is the safe form. |
| Connect sessions to Remote Control on claude.ai and the Claude apps | Claude Code Remote Control | A second remote control path with no passkey, outside Codehouse's relay rules and phone scope (invariants 8, 9 and 11). |
| Let the sandbox approve commands by itself (`autoAllowBashIfSandboxed`, retry with `dangerouslyDisableSandbox`) | Claude Code sandboxing | Would let Claude Code approve without the Approver and is an equivalent of bypassing permissions (invariants 2 and 3). Rank 8 sets both off. |
| Approve High or Severe from a notification button | Community ntfy hooks, Remote Control requests | No longer rejected: the owner decided on 30 Nov (ADR 0047) that a channel's own limit is the only ceiling, Severe included when it is set to any risk. |
| Agent-driven browser preview, auto-verify and computer use | Claude desktop preview and computer use, Vibe Kanban devtools | Needs browser automation or a debugging protocol, which CLAUDE.md and `scripts/forbidden.mjs` forbid (expansion conflict 1); already listed for the owner. |
| Other coding agents on their own sign-ins or API keys, provider routers | Conductor, Superset, Vibe Kanban, t3code | Codehouse sends no key or token and signs in only through Anthropic's flow (invariant 6, ADR 0010); already T-009 and T-011 "Conflicts". |
| Run a whole session in a dev container or over SSH | Sculptor containers, Claude desktop SSH sessions | The sign-in would have to live inside the container or remote host (invariant 6); T-095 already "Conflicts". E-026 runs Codehouse actions in containers instead. |
| Rotate to another signed-in account when one hits its limit | Requested in community tools | Risks breaching plan terms, and each account's org guard is its own (invariant 14). The forecast (Rank 7) is the safe help. |
| Search every computer's transcripts on the CNW server | Fleet dashboards | The relay may only hold ciphertext (invariants 8 and 9). Any search must run on a device that holds the key. |
| Plan annotations or edited inputs from the phone | Plannotator on mobile | The phone cannot edit inputs or create rules (invariant 11), so Rank 5 is desktop only. |
| Synced loosening applied automatically | Settings sync tools | Loosening needs a person on that machine (D-024; invariant 5 keeps the Approver the single decider). Rank 3 makes loosening a proposal. |

## Sources used (main ones)

- Claude Code: [desktop changelog](https://code.claude.com/docs/en/desktop-changelog), [Agent View](https://code.claude.com/docs/en/agent-view), [sandboxing](https://code.claude.com/docs/en/sandboxing), [Remote Control](https://code.claude.com/docs/en/remote-control), [preview, review and merge](https://claude.com/blog/preview-review-and-merge-with-claude-code), [auto mode](https://www.anthropic.com/engineering/claude-code-auto-mode).
- Orchestrators and agents: [Conductor](https://www.conductor.build/workflows), [Sculptor pairing mode](https://docs.imbue.com/features/pairing-mode), [Vibe Kanban](https://github.com/BloopAI/vibe-kanban), [Superset](https://github.com/superset-sh/superset), [Claude Squad](https://raw.githubusercontent.com/smtg-ai/claude-squad/main/README.md), [Codex app](https://developers.openai.com/codex/app/features), [Warp code review](https://docs.warp.dev/agent-platform/warp-agents/interactive-code-review), [Zed agent panel](https://zed.dev/docs/ai/agent-panel), [Devin Review](https://docs.devin.ai/work-with-devin/devin-review), [GitHub Agent HQ](https://github.blog/news-insights/product-news/welcome-home-agents/), [Happy](https://github.com/slopus/happy), [Plannotator](https://github.com/backnotprop/plannotator).
- Safety research: [CSA MCP tool poisoning](https://labs.cloudsecurityalliance.org/research-rb/csa-whitepaper-mcp-security-tool-poisoning-20260506-csa-styl/), [CSA instruction-file poisoning](https://labs.cloudsecurityalliance.org/research/csa-research-note-agent-instruction-file-poisoning-20261027/), [Cuckoo Attack](https://arxiv.org/html/2509.15572v1), [WorkOS approval fatigue](https://workos.com/blog/approval-fatigue-agent-governance), [The Register approval game](https://www.theregister.com/a/5284236), [Tracebit canaries](https://tracebit.com/blog/canaries-in-the-era-of-generative-ai), [Agent Trace](https://github.com/cursor/agent-trace).
- Observability and mobile: [OTel GenAI agent spans](https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-agent-spans/), [WebKit badging](https://webkit.org/blog/14112/badging-for-home-screen-web-apps/).
