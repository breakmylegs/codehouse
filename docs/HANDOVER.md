# Handover: moving the build session to a new laptop (15 Dec 2026)

The owner is replacing the Windows laptop this repository's long-running Codehouse session ran on. This note is what
the next session needs to carry on. `CLAUDE.md` points here, so a new session reads it first. Remove the pointer and
this note once the move is done and the work below is picked up.

This repository is public: nothing private is in this note. Keys, tokens and personal data move by hand (below).

## 1. Setting up the new laptop

**Since 2.0.830 the easy way is Settings, System, Move to another computer** (ADR 0089). Pair both laptops with
Neighbourhood Watch, Send on the old one (tick Include secrets to bring Slack, ntfy, the tokens, the GitHub sign-in and
the SSH keys your MCP servers use), type the code on the new one, Collect, tick the secrets, Apply, Restart. That brings
the settings, rules, MCP servers, sessions with their conversations and briefs, handovers and links. Still by hand: the
release key and update routes (below), Claude's memory folders outside the session projects, and the Claude sign-in.
The steps below are for what the move does not cover, or a laptop without the move.

1. Install Codehouse from the newest release (github.com/breakmylegs/gatehouse/releases, `Codehouse-Setup.exe`). Sign
   in through Anthropic's own flow, and set the expected organisation in Settings (invariant 14).
2. Clone the repository to `C:\dev\gatehouse` (`gh repo clone breakmylegs/codehouse C:\dev\gatehouse`; the old name
   redirects), then `npm ci` (never `--omit=optional`).
3. Move these by hand, never through GitHub, never into the repository:
   - **The release signing key:** `%USERPROFILE%\.codehouse-release\release-key.pem`. Without it `npm run release`
     cannot sign. Copy the folder to the same place. Losing it means no installed copy can be updated again.
   - **The update routes:** `release-channels.local.json` at the top of the old checkout (ignored by git). Copy it to
     the new checkout, and keep a copy as `channels.json` beside the key. `npm run release` refuses without it.
   - **Claude's memory for this project** (working rules and standing traps learned with the owner):
     `%USERPROFILE%\.claude\projects\C--dev-gatehouse\memory\` and `...\C--dev\memory\`. Copy them to the same paths;
     the folder name follows the checkout's path, so keep `C:\dev\gatehouse`.
   - **Codehouse's own data**, if the history is wanted: `%LOCALAPPDATA%\Gatehouse` (sessions, audit log, settings,
     the policy overlay, handover notes, links between sessions). The sealed files in it (`*.sealed`, Slack and other
     secrets, the Neighbourhood Watch key) are bound to the old Windows account with DPAPI and do not open on a new
     laptop: enter those secrets again in Settings, and pair the new laptop with Neighbourhood Watch again.
4. In Codehouse, open a code session in `C:\dev\gatehouse`, title it as before, and link it again to the home lab's
   session ("Home Ops", on the Details panel, Linked sessions): links are kept on the laptop, not in the repository.
5. Run `npm run gate -- --dry`, then `npm run gate`, to check the new machine builds and tests.

## 2. Where things stand

- **main** is pushed to GitHub. **Codehouse 2.0.828** is the newest release, and Neighbourhood Watch (CNW) on its
  server runs the same commit.
- **Every commit is on GitHub.** The 43 older local branches whose commits were on no GitHub branch were pushed as
  `archive/laptop-2026-12/<branch>`. Most are earlier copies of work that reached `main` rebased. They are kept, not
  to be merged. The release round's "every branch with commits not on main" step leaves `archive/*` out.
- Released in the last week, newest first (details in `docs/BUILD_REPORT.md`):
  - 2.0.828: one Codehouse at a time. The Host holds `host.lock` and a second stops with exit code 3, which both
    windows treat as "already running" (`apps/host/src/instance-lock.ts`).
  - 2.0.824 and 2.0.821: the phone layout made slimmer. There is no deck on a phone, the session bar is one line, the
    prompt box is always on screen, and the controls fold into a Session sheet. Headed by the design rules in
    `docs/design/phone-layout.md`.
  - 2.0.820: CNW on a phone puts the canvas and the prompt first. Folders are chosen on the page (`/api/folders`), the
    CSRF token is fetched in a CNW tab (Dismiss works), and a linked message reaches its session once.
  - 2.0.817: Update now in a CNW session updates and restarts that computer.
  - 2.0.814 to 2.0.816: Ask about code is a button on every code session (`AskPane`), a file you sent opens to be read
    again, the prompt box's caret is right on a phone, and the password can be changed in CNW.
  - 2.0.809 to 2.0.811: linked sessions (ADR 0088), and a picture is not an encoded payload.

## 3. Open items, in order

0. **Bring in and keep in step: built (ADR 0090), check it on both real laptops.** Released after 2.0.830 (see
   `docs/BUILD_REPORT.md`). Settings, System, Bring in from another computer asks a paired computer for what is ticked;
   secrets need one Allow on the source; MCP servers, skills and loosening settings or rules wait as proposals. "Keep in
   step with" (or CNW's Transfer page) sends only the changed files every five minutes. Code: `apps/host/src/move/`
   (`transfer-*.ts`, `instep-service.ts`) and `apps/cnw/src/transfer.ts`. Skills are `~/.claude/skills/<name>/`;
   `skills.json` is only a log of skill use. What to watch: the first real round on both laptops (Settings, System shows
   "Last sent" per computer), and a file changed on both within five minutes (the later wins, the other kept as
   `.before-move`).
1. **The Mac: done 16 Dec.** The Mac's gate over everything since 63e76eda (these nine commits, the Swift change
   among them) passed: 97 test files, `api.test.ts` passing on its retry (logged as flaky). `npm run package:mac --
   --check` compiled the change and its check passed; the Mac copy installs when Codehouse next quits.
2. **The second Host's cause:** each Host start now logs `starting (process N, started by ...)` in host.log. When a
   second start happens again, that line names what launched it. Fix that cause too.
3. **The phone:** the owner checks the CNW phone layout on 2.0.828. Further changes come from screenshots. The phone
   screens need not match the desktop (owner, 12 Dec).
4. **Tidy-up:** `apps/web/src/components/Rail.tsx` still has the old Ask about code side's branches (the rail mode is
   always code since 11 Dec). Removing them only tidies a file both machines edit often.
5. **Follow-up from ADR 0088:** linked sessions on two computers, through CNW.
6. **Tests that fail on main on the old laptop**, to look at separately: `apps/host/test/add-dir.test.ts` (flaky
   under load) and `apps/host/test/code-intel.test.ts` ("finds where a name is defined").

## 4. Working rules the owner set for this session

These were kept in Claude's memory on the old laptop. They are repeated here in case it is not copied.

- **The build queue.** The owner usually says "Carry on with the next item in your build queue, without asking me
  anything". Choose the recommended option yourself, record decisions in BUILD_REPORT, and end with `QUEUE EMPTY`
  when nothing is left. A request made mid-task joins the queue in order, unless it is urgent.
- **Ship it.** Each finished change goes to `main` and is released (`npm run release`), following CLAUDE.md's release
  steps: fetch and rebase, list every contributor's branches, gate, then release.
- **CNW goes with every release.** After a release that changes `apps/web` or `apps/cnw`, send the linked "Home Ops"
  session a request to update CNW on its server, by version and commit. Its rules allow it without asking the owner
  again.
- **Home lab work is not done here.** Home lab work and alerts (the home server, its containers, a cloud VM, Slack
  alerts from them) belong to the Home Ops session. Pass them on as a linked request, and never run them from this
  session.
- **Standing traps:**
  - Never `sed -i` a tracked file here (it rewrites line endings).
  - Break checks edit source in place, so restore after any interruption.
  - Never edit the repository while `npm run release` runs: it refuses a dirty tree at the signing step.
  - Backticks inside `apps/web/src/help/content.ts` break the web build.
  - A Bash command that names `.claude`, `Program Files` or the SDK's folder is denied by the floor, so use the file
    tools.
  - Raise the session's resources for heavy runs (the release, the full suite), and restore them after.
- **Clean up as you go:** temporary files, scratch folders, background processes.

## 5. Not moved, and why

- `HANDOVER.md` and `HANDOVER-approvals.md`, untracked at the top of the old checkout, are notes from 30 Oct to early
  Nov, long superseded by this one and BUILD_REPORT. Copy them by hand if they are wanted.
- `.jcvc/` and `.jcvd/` hold pictures pasted into earlier sessions. They are not needed.
