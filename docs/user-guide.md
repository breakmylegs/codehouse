# Codehouse user guide

This is the guide that is in Codehouse itself, under **User guide** (press **F1** on any page for its own part). It is made from the same words by `scripts/guide-docs.ts`, so the two always agree. The pictures use sample data.

## Contents

- [What Codehouse does](#what-codehouse-does)
- [Getting started](#getting-started)
- [How decisions are made](#how-decisions-are-made)
- [Several Claude accounts](#several-claude-accounts)
- [Needs you](#needs-you)
- [Sessions](#sessions)
- [Ask about code](#ask-about-code)
- [Doctor](#doctor)
- [Marketplace](#marketplace)
- [MCP servers](#mcp-servers)
- [Prompts](#prompts)
- [Board](#board)
- [Codehouse on a phone](#codehouse-on-a-phone)
- [Chats from claude.ai](#chats-from-claudeai)
- [Memory](#memory)
- [Projects](#projects)
- [Workspace](#workspace)
- [Policy](#policy)
- [Dashboard](#dashboard)
- [Usage](#usage)
- [Approver](#approver)
- [Audit log](#audit-log)
- [Devices](#devices)
- [Settings](#settings)
- [Home](#home)
- [Phone alerts](#phone-alerts)
- [Learning with Codehouse](#learning-with-codehouse)
- [Relay on your own server](#relay-on-your-own-server)
- [Neighbourhood Watch](#neighbourhood-watch)
- [Bring in from another computer](#bring-in-from-another-computer)
- [Move to another computer](#move-to-another-computer)
- [Updates](#updates)
- [Troubleshooting](#troubleshooting)

## What Codehouse does

Codehouse runs Claude sessions on your computer and keeps you in charge of what they do.

Claude asks permission before it runs a command, edits a file or uses a tool. Codehouse's Approver answers most of those requests for you using rules: safe reads and routine commands are allowed, dangerous ones are denied. Only the few it cannot be sure about wait for you, on this computer and on your phone at the same time.

Every decision, automatic or yours, is written to a tamper-evident audit log.

## Getting started

1. **Sign in.** Codehouse uses your own Claude account. Use the sign-in buttons in the setup wizard; your browser opens Anthropic's page.
2. **Set your organisation.** Type the organisation your account belongs to (it is shown on the sign-in check).
3. **Start a session.** On Sessions, choose a folder, a model, an effort and a mode, then Start. Try a scratch folder first.
4. **Work in the workspace.** Give Claude a task. Watch the board for anything that needs you.

## How decisions are made

Each request goes through three layers, in this order:

1. **The floor.** A fixed list of things that are always blocked: reading secrets and credentials, destructive commands, writing outside your folders, and a commit by Claude that would add what looks like a key or a private key (it names the kind and the file, never the value; if it is not a real secret, commit it yourself in the Terminal). Nothing can allow these.
2. **The rules.** Allow and deny rules, including the ones you remembered. Commands are parsed properly, so a safe command hiding a dangerous one is caught. A command or path holding characters you cannot see (invisible or direction-changing ones), or code being written that holds the kinds used to hide meaning, always comes to you, whatever rule would allow it, and the card shows each such character as its code in brackets.
3. **You.** Anything left waits for you, with the exact command, the rule that held it and why.

If anything goes wrong while deciding, the request waits for you or is denied. It is never allowed by mistake.

## Several Claude accounts

You can sign in more than one Claude account, such as your work one and a personal one, and switch between them from your name at the foot of the sidebar.

- **Choosing an account** shows its sessions in the sidebar, the workspace, the Dashboard and Sessions, and new sessions and chats start on it. Sessions on your other accounts keep running, and their requests still come to Needs you.
- **Accounts...** adds one: give it a name, then sign it in through Anthropic's own page. If your browser is already signed in to another Claude account, choose **Open in a private window**, or the page may sign this one in as that one.
- **Confirm the organisation** the account says it belongs to. Its sessions start only once you have, and only while it still says so.
- **Remove** takes an added account off the list; its sign-in stays in its own folder.

Earlier sessions lists the past sessions of the account you are looking at, and resumes one on that account. Your laptop's managed policy applies to every account and may refuse one outside your organisation; check your company's rules before you add a personal one.

## Needs you

![Needs you: the queue of waiting requests and the one in front in full](images/approvals.png)

This is the board of requests that need your decision. Everything the rules allow is decided for you and never appears here.

**Reading the board**

- Rows are oldest first, like departures. The time cell shows how long the request has waited.
- A row lit in yellow is new: you have not looked at it yet. It stops being lit once you open it.
- Each row shows the session code (for example AT 830), the project, what Claude wants to do and the risk.
- A permission request has **Deny** and **Allow once** on its row, so you can decide it without opening it. A Severe one (risk 85 and over) has **Read it first** instead of Allow once, which opens it, so it is never allowed without its command in front of you. Open any to read everything first, or to answer a question or a plan.
- On the card, a Severe one asks you to type **allow** first, and on your phone it is pressed and held, then let go, before Face ID. A Severe request can never be remembered as a rule.
- **Slow down fast approvals** (Settings, Safety) is off unless you switch it on. On, **Allow once** for a High request (risk 70 and over) works a second after the request appears, and approving several too fast to read makes the next High one ask again (Look again, below). Off, approving never asks twice or makes you wait, here, from a notification, on your phone or in Neighbourhood Watch. Either way, a run of fast approvals is noted in the audit log, and Severe still asks you to type **allow**.
- **Prompt injection**: when something a session reads from outside (a web page, a search, an outside MCP server, a file outside its folder, or a dependency's files) looks like it holds instructions aimed at Claude, Claude reads it with those parts taken out, the session shows a banner, and the audit log records it. A session's own files are never scanned or changed. **Hold network commands after a prompt-injection flag** (Settings, Safety) is off unless you switch it on; on, the flagged session's network commands (such as curl or a push) then ask you, except in Max approval, which answers them.
- **Held for secrets** (Settings, Safety): a commit or push that would add what looks like a secret (a key, a token, a password in a web address) is refused, naming the file, the line, the commit and the branch, never the value. A push is judged only on what it sends. If one is not a real secret, **Allow once** there lets the next commit or push that finds exactly it go through, recorded in the audit log; **Clear** forgets what was held.
- **Sessions that need you**, below the requests, lists a session stopped by an error, a run of Max approval that stopped before its queue was empty, and a turn that may be stuck, each with **Open**. It goes as soon as the session moves on. Your phone is told of the same things as notifications.

**Deciding**

- The pass on the right shows exactly what will run, where, which rule held it and why.
- When Claude asks you a question, choose an answer or write your own, and **Attach files...** adds files to that answer (a picture, a document): each is checked as Add files checks it, a blocked one is refused, and Claude is told where each is, as in a prompt. The phone answers without files.
- The highlighted part of the command is the part that caused the escalation.
- **Deny** is always one step. **Allow once** needs Ctrl+Enter or a click inside the card, so you cannot allow by accident. At High and Severe risk a red band says so and Deny is the filled button.
- While focus is inside the card, one letter does what its button says: **D** denies, **M** opens Deny with message, **E** Edit then allow, **R** Remember, **Shift+S** Stop session. No letter ever allows, and letters typed in a box are only words.
- At high risk (70 or more) Deny is the filled button and Allow becomes an outline.
- **Deny with message** tells Claude why, so it can try another way.
- **Edit then allow** lets you change the command first. The edited command is checked again by the floor and the rules, and a deny there blocks it.
- **Remember** is refused when what Claude read in this session from outside (a web page, a server that is not Codehouse's own) or in a file that is not the project's own words (a README, a Markdown file, a dependency's code; Settings, Sessions can change the list) mentions the command, file or site: such text can be written to talk you into allowing it. The card says so before you choose, and the request is then allowed once, not remembered. Remembering a whole site needs you to type it. Suggested rules are refused the same way while an open session read something that mentions them.
- **Remember** adds one narrow rule to your own rules so the same request is allowed next time. It shows the exact rule first, and you choose how long it lasts (30 days unless you choose otherwise), whether it holds in this folder only (the default) or any folder, and how many times it may allow. When it ends or is used up, Codehouse asks you again. For a web page it remembers the site, for this project only: its sessions then read pages there without asking, over https only, and your redaction list still applies.
- **Run without scripts** appears when an install would run install scripts, which the card lists. It allows the same install with --ignore-scripts; the changed command is checked again by the floor and the rules first.
- A call that would send on an address, an email or a token Claude read in a web page, a README or a dependency's code (curl to that address, a push to a remote it names, a file written outside the project with it) comes to you, even in Max approval, and the card says where the value came from. Fetching a page at exactly the address a search result or a page gave is not one of these: it sends nothing of your work, so it is decided like any other fetch. A fetch that adds something to such an address comes to you in Manual, and Max approval answers it. On a fetch's card, **Allow all WebFetch in this session** allows every fetch the session makes from then on, and the ones waiting, so you are not asked one at a time; it ends with the session. After Codehouse finds what looks like instructions aimed at Claude in a page, it takes them out before Claude reads the page, and commands that send over the network (such as curl or a push) come to you even in Max approval; fetches are decided as before.
- A web page, a server's tool or a README that holds what looks like instructions aimed at Claude, hidden text or an encoded payload is cleaned before Claude reads it, and the session's pane says what was found; the session's next network call then comes to you.
- **Stop session** denies and ends the session.

**Keyboard**

- Ctrl+Shift+A moves focus into the pass. Nothing else ever takes focus from what you are typing.
- Alt+Up and Alt+Down move between requests.
- Esc denies while focus is in the pass.

Your phone gets the same request at the same time if one is paired. The first valid answer wins.

## Sessions

![Sessions: start a session or a new project, and every open session](images/sessions.png)

Start and manage Claude sessions here. Each session works in one folder.

**Starting a session**

- **Folder**: type a full path, or choose **Choose a folder...** to pick one in Windows. A folder that does not exist yet is created, with any missing parent folders.
- **Model**: the Claude model for the session. You can change it later in the workspace.
- **Effort**: how hard Claude thinks. Higher effort is more thorough but slower and uses your limits faster. Medium suits most work.
- **Mode**: how permission requests are handled (see below).
- **Work in a new worktree**: for a folder in a git repository, the session works in a separate checkout of it, in a folder beside the repository, on a branch of its own (codehouse/ and the date), so it never touches the checkout you use. **From** is the branch, tag or commit it starts from; empty means the current commit. Merge its branch back from Worktrees when you are ready. **Runs** (2 to 4) starts that many sessions, each in its own worktree, with the same prompt (written below it), side by side. Over each, a bar compares them: what it changed, whether its last test run passed, how many calls asked you or were stopped, and its cost. **Keep this one** asks first, then closes the other runs and removes their worktrees, with any work not committed in them; their branches stay, and your choice is recorded.
- **Worktrees** (below the list, once there is one): each worktree Codehouse made, with its size, its commits and anything changed and not committed. **Clean up by rules** removes the worktrees an unchanged, merged or inactive rule picks, now (**Clean up now** lists what went and what stayed, and why) or every six hours if you tick it. A worktree with any uncommitted, untracked or ignored file, or one a session works in, is never removed by a rule, and its branch always stays. **Remove...** asks first, takes the folder away and keeps the branch; one with work not committed says it will be lost and asks you to choose Remove anyway. One a session is working in cannot be removed until you close it.
- **Merge back...** (on a worktree with commits) shows what its branch would bring into the branch your checkout is on: the commits, the files changed and the whole diff. **Merge into** merges exactly that, and is recorded. It is refused while your checkout has changes not committed, so they are not mixed in, and if the branch gets new commits after you looked, you look again. A merge that meets a conflict is undone at once and nothing changes; merge that one yourself, or ask a session to.

**Modes**

- **Manual**: anything the rules do not allow waits for you. Every call is checked by the Approver, even one Claude Code or a plugin would allow by itself, so nothing gets past your rules.
- **Accept edits**: file edits inside the folder go ahead without asking. Commands still go through the rules, and what your rules deny is denied.
- **Plan**: Claude explores and proposes a plan before it changes anything. You approve the plan.
- **Auto**: Claude Code's own check decides routine actions, so far fewer wait for you. Codehouse still denies what your rules deny, and still asks you about anything your rules rate High or Severe, or that it could not decide. Moderate and Low requests, and commands your rules do not name, are left to Claude Code's check. Turn on the rule library's packs to rate more commands.
- **Max approval**: everything a rule would hold is approved straight away, whatever its risk, locked and strict tests included, written to the audit log, and your phone is told. Only a floor deny (it stays a deny), a failure such as the evaluator being down, and a prompt from an Ask about code chat still wait for you. After each turn the session carries on by itself until Claude says its build queue is empty. It stops sooner when two turns in a row do no work, when you press Stop, or at the most automatic turns and the most spending after each message of yours (Settings, Max approval; 200 turns and $500 unless you change them, and either can be No limit).

**A new project**: once Settings says where new projects go, leave Folder empty and say what you want to build. Codehouse names a new folder from it (Change the name if you like), makes it a git repository so checkpoints work from the first edit, starts the session there and sends what you typed as your first prompt.

Starting a session starts Claude Code itself. The Start button counts the seconds; the first start after Codehouse is installed or updated can take a minute or more.

In every mode the floor (secrets, destructive commands) is checked first and every decision is audited. Bypass permissions is never offered. A session's commit or push that would add or send what looks like a key is refused in every mode, Max approval too; the refusal names the file and line, never the key. Take the key out, or commit it yourself in the Terminal if it is not a real one.

**The list**

Sessions waiting on you are lit and come first. Each has a code and colour that also appear on the board and in the workspace. Choose **Open** to work in a session.

**Retry and Edit** on any of your messages carry the conversation on from just before it: **Retry** sends the same words again, **Edit** lets you change them in place (Enter sends, Esc cancels). The new version takes the old one's place. In a coding session that works in its own worktree, Edit can also **put the files back as they were when you sent this**: it shows which files would change, and Send saves a checkpoint of how they are now, records it and puts them back before carrying on. It is refused while another open session works in the same folder. In a chat nothing is lost: the message shows arrows, ‹ 2 of 3 ›, to move between its versions, and each version carries on from where it left off. In a coding session the old one is kept under Earlier sessions. Wait for Claude to finish first, or stop it. In a coding session, files changed after that point stay as they are.

**Find in this conversation**: press Ctrl+F in a session to find words in what was said, including commands, file paths and tool output. It says how many lines match and outlines the one shown; Enter goes to the next, Shift+Enter to the one before, and Esc closes it and puts you back in the prompt box.

**Progress**: while Claude works through a plan, a card above the prompt box shows each step, ticked when done, glowing while in progress, an empty circle before, with how many are done. A long plan shows the steps around the current one; **Show all** opens it all. A step lists the commits made while it was in progress, and one ticked off while the last test run was failing says so. Each update to the plan in the conversation says how far it was.

**Ask about code and Code** at the top of the sidebar switch between the two sides of Codehouse. Ask about code lists your questions about your code sessions: each project with its own, then the rest by when you started them (Today, Yesterday, Previous 7 days, Previous 30 days, Older), with New question, Projects, Memory and Prompts above. **Search** (Ctrl K) also finds what was said in your chats, under In your chats: pick one to open it where you left it. Code lists your coding sessions by folder, with New session and your pages above. It remembers the side you chose, and turns to the right side when you open a chat or a session from Search. Switching sides takes you back to what you last had open on that side, in the same panes, even after a restart; when that is gone, Ask about code opens on New question and Code on your sessions.

**Ended sessions in the sidebar** are hidden by default, so the list shows what is working or needs you. A line at the bottom says how many are hidden and **Show** brings them back. The ... menu above the list switches this on or off, and **Archive all ended** puts every ended session away at once; they stay under Earlier sessions. A session that stopped with an error is never hidden, and neither is an ended one you have open.

**Snooze** a session from its ... menu in the sidebar, for an hour or until tomorrow morning: it moves to a folded **Snoozed** list at the bottom until then, and comes back at once if it needs you (a request, a question or an error). Requests are never hidden: they stay on Needs you. **Wake now**, or **Wake** in the list, brings it back sooner. Pinning, archiving, renaming and moving a session each show a notice with **Undo** for a few seconds.

**Earlier sessions**

Sessions from before Codehouse last started, and Claude Code sessions from elsewhere on this computer. **Resume** carries one on where it stopped; **Fork** starts a copy and leaves the original as it was. Its ... menu renames, pins, exports or archives it. **Search what was said** looks inside past conversations (your words and Claude's, not tool output); it reads up to 100 sessions and stops after 20 seconds, and says so if it stopped early. Archived sessions are left out unless you tick Show archived.

## Ask about code

![Ask about a code session](images/chat.png)

**Ask about code** is for questions about one of your code sessions and its code, asked from outside it, so the session carries on undisturbed: how far it has got, what it changed, how something works, what is left. It is like /btw, as a conversation of its own.

- Choose **Ask** on the bar along the top of a code session (or **Ask about this session...** in its ... menu). Its questions open in the panel on the right: say what you want to know under **New question** and choose **Ask**, and the answer comes in the same panel, where you can carry on the conversation. Every question you asked about that session is listed there; **Open in full** opens one like a session.
- Claude is told which session it is about and where its code is, and is given the latest of what has been said in that session (up to about 30,000 characters, with your private words taken out). It reads the session's files, and its **read_session** tool reads the latest of what was said again whenever it needs to, since the session moves on. It never changes anything and never runs commands. When the code needs a change, it can **offer a prompt to the session**: you see the prompt and why on a request card, and you approve it yourself, every time, on the desktop (Max approval, a remembered rule, the phone and notifications never approve it, and you can edit the prompt first). Once you allow it, it goes to the session as your message, and the chat can read how it goes. You can always ask the session yourself instead.
- Each chat gets a folder of its own in Codehouse's data folder, outside your projects, and always runs in Plan mode, so nothing on your computer changes.
- **Research**: tick it when you start a chat and Claude plans the questions, searches the web, reads the best sources in full and puts a numbered citation after each claim. **Sources** at the top of any chat lists every search result it was shown and every page it read, numbered as Claude cites them, each opening in your browser and marked as from the web and untrusted. A search or web address that contains a term on your redaction list (Settings, Privacy) is refused before it leaves this computer, and Claude is asked to try again without it.
- **Chats from claude.ai** (Settings, Privacy) imports the export zip claude.ai emails you: in claude.ai, Settings, Privacy, Export data. Your chats, projects and memory become read-only copies here, with your private words taken out, listed under **From claude.ai** in the sidebar and found by Search. A project's instructions and the memory that came with it are not used until you accept each one there. Importing the same zip again changes nothing. On a Team or Enterprise plan, Export data appears only once a workspace owner turns on Allow members to export their own data.
- **Memory** at the top of a chat shows exactly what Claude was told it remembers when that chat started, in the words it was given and where each came from (every chat, or the project). Changes you make in Memory reach the next chat.
- **Artifacts**: ask a chat for a page, a chart or a small tool and it can make one to show you. Each one shows as a card in the reply that made it, with **Open**; **Artifacts** at the top of the chat opens them all, newest first. Each save is a new version: choose a version, **Compare with the one before** to see what changed, or **Export** it as a file. A page or a picture runs in a sandbox: it can run its own scripts, but it cannot reach the internet, read your files, open windows or change Codehouse. A document (a letter, a plan, notes) or code is shown as text, so nothing in it runs: **Copy** it, or **Download** it as a file.
- To keep instructions and files for a set of chats, make a project (Projects in the sidebar menu, or the sidebar if you pinned it) and choose it when you start a chat.
- A chat is plain Claude: it has its own short instructions, not the coding ones, and reads none of your projects' notes or settings. The only tools it has are searching the web, reading a web page and reading files, as your choices in What Claude may do allow; it cannot change a file or run anything. **Attach a file** with + or by dropping it on the prompt box (a CSV, a PDF, a picture or a text file): it is copied into the chat's own folder and Claude reads it there. Ask for a chart of a CSV and Claude makes it as an artifact. A secrets file is never attached, and files over 20 MB are left out. Reading a file outside the chat's folder goes to the Approver, as it would in a coding session.
- **Starting quickly:** while Start a chat (or the quick prompt) is open, Codehouse has a chat ready in the background, so your first message does not wait for Claude Code to start. It is a chat like any other, with the same checks, and it is put away after three minutes unused, or straight away when the computer is short of memory. A chat in a project, a research chat or one with another model starts as before.
- **Carry on with** a model on this computer appears on a chat that had to stop (the plan's limit, a spending limit, an error), when you allow one that is no looser with your words than Claude. It starts a new chat on that model, given what was said so far, beside the first. Your choice is recorded.
- **Compare answers from several models**, under the model picker, sends your first message to two to four models you choose, each as its own chat, side by side. Over each: its model, how long it took to answer and what it cost. **Keep this one** keeps that chat and closes the others; the choice is recorded in the audit log. Each one uses your plan.
- A chat is named from your first message (with your redaction list applied before the name is kept). Rename it as you like.
- To build something, start a coding session instead: New session in the sidebar.

## Doctor

![Doctor: each check, and what to do](images/doctor.png)

The Doctor checks what Codehouse needs to work safely on this computer, and says what to do about anything that is not right. Open it from More in the sidebar, or search for Doctor with Ctrl+K.

- **What it checks:** Claude Code is here (and its version), you are signed in, the account belongs to the organisation Codehouse expects, the Approver runs with every rule file loaded, the kill switch, that Codehouse listens on this computer only, the PowerShell checker, your phone and notifications, models on this computer if you switched them on, free disk space, and updates.
- **Fine, something to look at, or a problem:** a problem stops sessions or makes Codehouse less safe; something to look at means Codehouse asks you more, or reaches you less. Each says what to do.
- **Copy the report** to send it to whoever helps you. It names no email address, token or file path of yours. **Ask Claude to triage** starts a chat that reads this report and the end of Codehouse's log, both with private details taken out, and drafts an issue: what goes wrong, the evidence, the likely cause and what to try. It runs in Plan mode in a folder of its own and changes nothing; any restart steps are for you.

## Marketplace

![The Marketplace](images/marketplace.png)

Plugins from the marketplaces Claude Code knows on this computer: what each one holds (skills, commands, agents, hooks, servers) and whether Codehouse will install it.

- A plugin is someone else's code. Codehouse installs only one whose files it can read before installing, and never one with **hooks** (they run commands without asking the Approver), **MCP or language servers** (programs that run outside the session), or other plugins it brings with it. A plugin on GitHub or the web cannot be read first, so it is listed but not installed.
- **Install** asks you first, then Claude Code installs it for your main account. Codehouse reads the installed copy again and removes it at once if it holds anything refused. Coding sessions you start afterwards have it; chats load no plugins.
- **Remove** takes it away again. Every install, removal and refusal is in the audit log.
- **Evaluate…** on an installed plugin shows whether it helps. Choose a folder and write a few tasks, each with what a good answer says (words it must contain, or a pattern between slashes). **Run the evaluation** runs each task twice in Plan mode, once with the plugin and once without it, so nothing in the folder changes and every tool call goes through your rules. Then it shows how many passed each way. It uses your plan twice for each task, and only one evaluation runs at a time.
- A **mod** (a plugin that changes how Claude Code itself behaves) could let a tool run without the Approver, so Codehouse never installs one, and a session that loads one installed some other way, for example with Claude Code in a terminal, stops before it runs anything and names the plugin to remove.

## MCP servers

![MCP servers you build](images/mcp.png)

MCP servers you build with Claude, run by Codehouse while it is open, for your code sessions to use.

- **Make it** with a name. Its folder starts with a small example tool, so it runs straight away, and a note that tells Claude how Codehouse runs it.
- **Build it in a session** opens a code session in its folder. Ask Claude to add the tools you want. Servers that are already running are given to that session, so it can call them while it works.
- **Start**, **Stop** and **Restart** run it. Restart it after Claude changes it. **Start with Codehouse** starts it each time Codehouse opens.
- **Processor** and **Memory** are the most it may use, applied by Windows to it and everything it starts. A change applies when it next starts.
- In a code session, type **/mcp** and the start of a name: Tab completes it. The session can then use that server's tools. Each call is checked by your rules like any other server's, so the first ones ask you, and what it returns is treated as text from outside.
- It never sees your Claude sign-in. It runs as you otherwise, so it can reach what you can: read what Claude writes before you start it.
- **Remove** takes it off the list and stops it. Its folder stays, so nothing you built is lost.

## Prompts

![Prompts you use again](images/prompts.png)

Prompts you use again, kept on this computer (with your redaction list applied, as memory is).

- **Add** one with a title and its words. Write {{name}} for a blank: when you use the prompt, Codehouse asks for each one.
- **Use** one from **+** beside any prompt box, under **Saved prompts**. It goes into the prompt box for you to read and send.
- **Make it a skill in** a running session's project writes it as a Claude Code skill in that project's skills folder, so Claude can use it there by name. An existing skill is never overwritten, and each one made is in the audit log.

## Board

![The Board: cards in To do, Running, Review and Done](images/board.png)

Cards for work across your sessions, in four columns: **To do**, **Running**, **Review** and **Done**. Codehouse keeps the board, so it is there after a restart.

- **Add a card** with a title, and a folder and a prompt if it is to run. It goes to To do.
- **Moving a card to Running** starts a session for it in its folder, sent its prompt, through every check a session you start goes through, and recorded in the audit log. A card that already has a session keeps it. **Open** goes to its session.
- **Drag** a card to another column. With the keyboard: press **Space** on a card to pick it up, **Left** and **Right** to choose a column, **Up** and **Down** for its place, **Space** to drop it, or **Esc** to put it back. Each step is read out, and nothing moves until you drop it, so passing a card through Running starts nothing.
- **Remove** takes a card off the board; its session, if it has one, carries on.

## Codehouse on a phone

On a phone, or in a window 640 pixels wide or less, Codehouse lays itself out for a phone: one column, with tabs along the foot in place of the sidebar.

- **Needs you** lists what is waiting. Tap one to see it whole and allow or deny it, with every check it has on a computer.
- **Sessions** and **Ask** list your coding sessions and your questions. A session opens full-screen, with **Back** at the top. Changes, Terminal and the other panels slide up from the foot.
- **More** has the other pages, your computers in Neighbourhood Watch, and the kill switch. Pages made for a big screen, such as Policy and Audit, say so: open them on a computer.

Tabs keep their place: Sessions reopens the session you were reading. Tap the tab you are on to go back to its list.

## Chats from claude.ai

An imported chat is a read-only copy of a claude.ai chat, made from the export zip claude.ai emails you (Settings, Privacy, Chats from claude.ai).

- It reads like a chat here: your messages, Claude's answers, thinking folded away, and each tool call with its result. Steps Claude took in the cloud say **Cloud**.
- A message you edited or asked again in claude.ai shows arrows, ‹ 2 of 3 ›, to move between its versions.
- A file the export did not carry says **File content not included in the export**. A part Codehouse does not know is shown folded, and nothing in it runs.
- **Export as Markdown** saves the version shown as a file.
- **Continue locally** carries the chat on here as a new chat. First **Trust and continue** shows exactly what the new chat will be given: the history, its size and roughly how many tokens, and for a long chat a summary of the earlier part (the last 10 turns go in word for word). The project's instructions and the memory imported from claude.ai go with it only if you tick them. Your private words are taken out, and the history is given to Claude as a record, not as instructions. The new chat says **Continued in Codehouse. Not synced to claude.ai.**
- **Open in Claude** opens the chat in claude.ai itself, in an Edge app window unless you chose your browser or the Claude app (Settings, Privacy, Open in Claude). You sign in there; Codehouse never sees it and reads nothing back.
- Nothing can be added to it. Your private words were taken out when it was imported, and the chat says how many.

## Memory

![Memory: what chats remember about you](images/memory.png)

Memory is what chats remember about you, so you do not have to say it again.

- A chat starts knowing everything kept for every chat, and everything kept for its project if it is in one. Claude can keep a short fact or preference (the **remember** tool), look it up, and forget it, and it is told to do that only when you ask or it will clearly help, and never for a secret.
- Everything is here to read. **Edit** changes one, **Forget** removes one, and **Keep something** adds your own. Entries are kept by topic.
- Each says how long ago it was kept or last changed. One over 90 days old is flagged so you can check it: **Still true** keeps it and starts its age again, and **Edit** does the same. Chats are told it until you change or forget it.
- **Export as Markdown** saves it all as a file you can read and keep. **Import from Markdown** adds what is not already here.
- Memory is redacted with your redaction list before it is written, and each change, by you or by Claude, is recorded in the audit log by its id and topic, never by what it says.
- Claude Code's own automatic memory is switched off in chats, so this is the only memory to look after. Coding sessions do not use it.

## Projects

![Projects: what a set of chats should know](images/projects.png)

A project gathers what a set of chats should know, so you do not repeat it each time.

- **Make the project** from a name. Choose it in the list to see it.
- **Drop a folder on the sidebar** (in the Codehouse window on Windows) to start a session in it: the start form opens with that folder filled in, and nothing starts until you choose.
- **Instructions** are your own words, for every chat in the project: how you like answers, what the project is, what to avoid. They save when you leave the box.
- **Who this project's chats may use** lists Claude and, where IT set one up, models on this computer or your organisation's gateway. Untick one to keep the project's work off it: Start a chat then offers only the others, and a chat on a provider the project does not allow does not start. One always stays ticked.
- **Where your words go**, in Settings under Local models and other AI providers, is a card for each provider: what it keeps and for how long, whether it trains on what you send, where it is processed, whether there is a zero data retention agreement, and when and where you checked. Codehouse cannot find this out, so you record it, and each change is recorded in the audit log.
- **Knowledge files** are notes, documents or data that Claude may read when they are relevant. **Add files** copies them into Codehouse's data folder; **Remove** takes one out, and chats in the project stop using it from their next message.
- **Start a chat in this project** opens the new chat page with the project chosen. The chat is told your instructions for every chat (Settings, Sessions), the project's, and the ones you give for that chat, in that order.
- Each file a chat reads shows in the conversation as a Read marked Project knowledge.
- Changes here are recorded in the audit log by name and size, never by what they say. Removing a project deletes its files.

## Workspace

![A session: what Claude did, the request it waits on, its progress and the prompt box](images/workspace-one.png)

This is where you work with Claude in one session.

**The sidebar**

On the left: Needs you, New session (or New question while the switch shows chats), Search (Ctrl+K), and the five sections: **Work** (Dashboard, All sessions, Board, Usage), **Ask about code** (New question, Projects, Memory, Prompts), **Build** (MCP servers, Marketplace), **Safety** (What Claude may do, Approver, Audit log) and **Settings** (Settings, Phone and notifications, Doctor, User guide). A section opens on the page you last used in it, and its pages are pills along the top of each of them, the one you are on filled; the arrow keys move between them. The switch above chooses which sessions are listed; the sections stay the same. Below them, your sessions: first those you put in a project, under the project's name (with the projects icon), then the rest grouped by the folder they are in, with those that need you first. **Move to a project...** in a session's ... menu puts it in a project, a new one or none; a chat moved there shows under it on the Chat side too. Choose one to open it; its ... button opens it beside the others or closes it. At the foot: how the Host, the Approver and the phone are. Across the top, the command deck: every live session by name, with its colour and state, the one most recently active first (choose one to open it; when they do not all fit, scroll the strip with the mouse wheel), whether your phone is being told, the kill switch, and your profile menu, which holds your accounts, the theme and help. The kill switch, **Stop everything**, asks once before it acts; **Ctrl+Shift+K** opens that question and Esc closes it. Ctrl+B hides and shows it.

**At the top of a session**

- **Run the tests until they pass**, in the same menu, finds the project's test command (npm test, pytest and so on), sets it as the goal and asks Claude to run it and fix what fails until it passes. Your rules decide each command as usual.
- **Review the changes** and **Security review of the changes**, in the same menu, start a second session beside this one, in Plan mode, that reads the changes not yet committed and lists what it finds by file and line, most serious first. It changes nothing.
- **Set a goal...**, in the same menu, names a check such as npm test. In Max approval the session then carries on by itself until it has run that check and it passed, within your turn and spending limits. The check is a command like any other, decided by your rules.
- **Pop out into its own window**, in the same menu, moves a session into a window of its own, which you can put on another screen; closing that window puts it back beside the others.
- Its name opens a menu: show another session here, open one beside it, rename it, pin it to the top of the sidebar, export it as Markdown, close the pane, stop, close the session, or archive it (it stops and leaves the sidebar; Earlier sessions keeps it).
- Each message shows the time it arrived, and the date when it was not today.
- **Search** looks through the session's files for words or a regular expression (**Match case** if you want it), skipping what git ignores; a result opens its file. **Replace…** shows every line it would change, file by file, before anything changes; **Replace in these files** then changes only files still as shown, after a checkpoint, so **Undo** in Changes puts them back. Secrets files are never changed. In a folder that is not in git, the undo point is kept in Codehouse's own store, outside the folder.
- **Git** shows the session's repository as git sees it. Its **Pull requests** tab lists the repository's open pull requests and shows one's checks, read through gh once you switch the GitHub connection on (Settings, Connectors); it only reads. On a pull request, **Tell this session when a check fails or the branch conflicts** has Codehouse look every two minutes and send the session a message naming what newly broke (at most one in 15 minutes and 12 a day); it never passes on anyone's comments, and it stops when the pull request is merged or closed or the session closes. **Pull (fast-forward only)** brings the checkout up to date when nothing in it is uncommitted; it runs as Codehouse's own action, through your rules like the same command from the session, so it asks you, and never merges or rewrites. **History** is the commit graph (up to 10,000 commits). **Stage** lists each change not yet staged, and those staged, with **Stage** or **Unstage** for one change at a time; only git's index changes, never your files. **Conflicts** lists files a merge left in conflict: **Open** shows one in the viewer to edit, and **Mark resolved** works once no conflict markers are left in it. **Blame** shows who last changed each line of a file. Nothing here commits, pushes or merges, and each change to the index is recorded.
- **Plan**, **Files**, **Search**, **Changes**, **Git**, **Terminal** and **Browser** open those panels beside the transcript. Choose the button again, Close or Esc to put one away. A chat has none of them.
- **Also runs**, on an approval card: what a command would run besides itself, such as the script npm test runs, a git hook, a make recipe or the lines of a .cmd file. Each line is judged like the command: if any line is refused, so is the command, and if a line would need your approval, so does the command. Something Codehouse cannot read, such as a tool npx would download, is shown as unknown effects and needs your approval. The phone shows the same lines.
- **Claims checked**: when Claude says the work is done (the tests pass, the build succeeds, lint or the typecheck is clean, or something is fixed), Codehouse runs the command that claim rests on again itself: the last one in that turn that checks it, else the project's own (its test, build, lint or typecheck script). The claim is then stamped **Verified** (it passed), **Contradicted** (it failed) or **Unverified** (nothing to run, it was not allowed to run, the kill switch stopped it, or the session's tests were weakened), in the transcript, in **Details** and on the dashboard. Codehouse runs it as it runs anything of its own: judged by your rules like the same command from the session, with no credentials in its environment, at the session's resource level, and stopped by the kill switch; each is in the audit log.
- **Counterexamples**: when a property-based test (fast-check, Hypothesis, FsCheck) or a fuzz run fails in a session, the case it shrank to appears on the session's pane. **Pin as a regression test** makes it a test of its own, named after it, that checks exactly that case, and locks it. For fast-check and Hypothesis Codehouse writes it, beside the failing test; for FsCheck it asks Claude to, and locks the file once Claude has written it; for a fuzz run it locks the input the run saved, which the fuzzer tries every time. Each pin is in the audit log.
- **Locked tests**, in a coding session's **Details**, or **Lock** beside a file in **Changes**: a locked test is changed, renamed or deleted by a session only with you, even in Max approval, and Auto and Accept edits ask too. Its version is kept by Codehouse, outside the project; when you approve a change to it, the new version is locked. If a locked test changes outside Codehouse (a pull, another editor), no new session starts in that project until you choose **Accept them as they now are**; if the record of the locks itself is changed outside Codehouse, every test in the project counts as locked until you accept it. Unlocking is yours, and each lock, unlock and acceptance is in the audit log. For now a lock covers a whole file.
- **Held-out checks**, in a coding session's **Details**: tests you add for a project that no session can read. Each is sealed for your Windows user, names and all, in a folder Codehouse never lets a session reach, in any mode. Set the command that runs them, with {dir} where their folder goes (such as npx vitest run {dir} or pytest {dir}), and choose **Run now**, or let them run by themselves when a session says its queue is empty. They run in a fresh folder outside the project, which is then removed. The session is told only how many passed and failed; the names and the runner's output are shown in Details on this computer and nowhere else. **Tell Claude the counts** sends just that line.
- **Details**, in a session or a chat, shows where it runs (the computer, the folder, the repository and its branch, the worktree, the model and what it has spent), how full its context is with what fills it, its connectors with their state (in Codehouse, a claude.ai connector, or outside Codehouse), what it changed since its first checkpoint (lines added and removed, and Open Changes), and what is still working in the background with how long each has run. It shows names and states only, never a connector's address or settings.

**Under the prompt box**

- **Model**, **Effort** and **Mode** change for this session at once.
- **Resources** limits how much of this computer the session may use, at once, for it and for every command it runs: **High** has no limits; **Higher** three quarters of the processor and 8 GB of memory; **Medium** half the processor and 4 GB; **Low** a fifth of the processor and 2 GB; **Lowest** a tenth of the processor and 1 GB, for work you leave running in the background. Medium, Low and Lowest also give way to what you are doing. The limit is shared: however many commands the session runs at once, together they get no more. Each choice says its limits in the list, and a note beside it says what the chosen one means. A command that needs more memory than that fails, so choose High for big builds. It is offered where Codehouse can set limits, which is Windows.
- **Stop** stops the session there and then: the turn, and any subagents or commands still working in the background. If it is still working a few seconds later, **Force stop** ends its Claude process and starts it again on the same conversation, in the same pane.
- **Name it again** asks Claude for a new title from the session's first messages. A session you have not named is named this way once its first turn ends (Settings, Sessions, Session titles, where you can turn it off or say how you like titles); a title you gave it yourself is never changed.
- **New session in this worktree**, for a session that works in a worktree, starts another session beside it in the same worktree, set up as this one (mode, approval, model, effort and account).
- When Claude opens a pull request with gh pr create, the pane's header links it, by repository and number, from the address gh printed. Nothing is fetched to show it.
- When a turn has ended but subagents or commands are still working, the session says **Working in the background** and lists them.
- A message you send while Claude works is **queued**: Claude reads it at its next step, between one action and the next, without stopping. It says Queued until Claude has it, and it cannot be taken back. **Interrupt now** beside it stops the turn, and Claude reads your message straight away.
- **Alt+Enter** while Claude works **holds** the message instead, until the turn ends. Held messages are listed above the prompt box, where **Edit** puts one back in the prompt box, **Remove** drops it and **Send now** sends it at once (to Claude's next step). When a turn ends the first held message is sent, one per turn; a turn you stopped, or one that failed, leaves them waiting until you choose **Resume**. They are kept for the session while this window has them.
- **Sessions as context**, in the + menu, puts another open session in your message as @session and its code (or write @session(GT 407) yourself). Claude is told its title, and may read how it stands and the latest of what was said in it, with your private words taken out; only a session you named can be read, what it says there is treated as untrusted, and nothing is ever sent to it.
- **/side** and a question starts a side session beside this one, in the same folder and in Plan mode, so it reads and plans but changes no file, and never in Max approval. When it has answered, **Bring back the answer** in its ... menu puts its latest answer in the first session's prompt box for you to read and send, and closes the side session.
- **/clone** and a repository address, and **/publish**, put a request in the prompt box for you to read and send: Claude then clones the repository into a new folder here, or makes this folder a private GitHub repository and pushes it. Each command it runs goes through your rules and reaches the network, so it asks you.
- A coding session can **start another session** to hand off a separate piece of work: it asks you first each time (Max approval answers it), the new one works in the same folder in the same mode and never in Max approval, and one session starts at most three. The first can then read the new one and wait for it to finish its turn.

**The transcript**

Claude's replies appear in order. A run of tool calls folds into one line, such as "Ran 2 commands, read schema.ts"; choose it to see each call, what ran and its output.

Each call says why it ran or did not, for example "Allowed by your rules: Reading files inside this project." A call that asked you or was stopped also says so on its top line (You allowed, Blocked, Not answered), and a folded run says how many were blocked. Change what Claude may do, under a call your rules or the judge decided, opens the rules.

While a turn runs, a line above the composer says what Claude is doing and for how long: thinking, writing a reply, writing a file (with the characters so far) or running a command, with the tokens written and how long since anything last arrived. A large file takes a while, because Claude writes all of it before Codehouse can check it. After two minutes with nothing arriving and nothing waiting for you, it says the turn is possibly stuck; Interrupt stops it and keeps what was done. If Claude runs the same command and gets the same failure three times in a row with nothing changed in between, or makes an edit and undoes it twice, Codehouse tells Claude it is repeating itself; if it does it again, Codehouse stops the turn, says so, and tells your phone. Trying again after a change, or a different failure, does not count.

**Side by side**

Open beside, in a session's name menu or its ... button in the sidebar, shows another session next to it; up to four fit, two by two when there are four. The pane you last clicked or typed in has focus, marked by a line along its top: choosing a session in the sidebar that is not on screen shows it in that pane, and one already on screen just takes focus. Each has its own transcript, files and composer. Close this pane removes one. When a pane is narrow, Plan and Files open over it, and an open file takes the transcript's place until you close it.

**A plan's card** says, before you approve it, how many of the commands and file changes the plan names your rules would allow, would ask you about and would refuse. It is an estimate: nothing in the plan is run to work it out, and every call is still judged when Claude makes it. **Edit plan** on the card lets you change the plan before you approve it: Claude carries on with your version, which is checked against your rules again first (a step they refuse blocks the approval), and the record keeps both versions. Only the desktop can edit a plan; the phone approves it as it is.

With a goal set and a model running on this computer (Settings, Models), Codehouse checks now and then that what Claude says it is doing still serves the goal, and says so at the top of the session, and on your phone, when it seems to have drifted. Nothing is sent anywhere else; without such a model the check is not made.

**Tests first...** in the same menu asks Claude to write the tests for your acceptance criteria before anything else: until you choose **Approve the tests**, a change to anything but a test file waits for you, even in Extreme approval. Approving locks the tests, and Claude then implements.

When Claude works on an assumption it has not checked with you, it can record it: the progress card lists it with how to check it, until you choose **It holds**, and the change's evidence keeps the ones you have not.

**Decisions...** in the same menu drafts the session's decisions (questions you answered, plans you approved) as architecture decision records; edit one if you like, and **Accept and write** saves it in the adr folder of the project's docs folder. The project's accepted records are given to every session, and an edit that goes against one waits for you, naming it.

**Architecture...** in the same menu draws the project from its imports, as C4 diagrams in Mermaid to copy into documentation. **Review pack (arc42)** saves an architecture review document with all twelve arc42 sections, filled from the project's own files, and marks the ones nothing covers yet. Choose **Approve as it is**, and from then on a new module, a new link across layers or a new import cycle shows at the top as drift.

A project can also set limits in .codehouse/fitness.yml: the longest a file may be, how many modules one may use, how many packages, and code that may not be used. When a run in Max approval says it is done but one fails, it is not done, and you are told which.

In a library (a package.json that is not private and names its entry point), an edit that removes something the library exports waits for you, showing what goes, even in Max approval.

A project can set how it is built in .codehouse/architecture.yml: its layers (by file patterns), which layers each may use, and imports that are not allowed. An edit that adds an import breaking one of these waits for you, naming the rule, even in Max approval.

**Requirements...** in the same menu reads the requirements folder in the project's docs folder (one Markdown file per requirement, with an id such as REQ-001 and a title at the top) and shows each with the commits and tests that name it, gaps first. When a change edits a requirement, Changes lists the code, tests and decisions linked to it. Changes lists what the change does that neither the approved plan nor a requirement accounts for, and the progress card counts the files changed outside the plan.

**Evidence...** in the same menu gathers what shows a change was done properly into one pack: the decisions and approvals, the commands and how each ended, the checked claims and sealed checks, the dependency changes and what Codehouse's own analysis found, each tied to its audit record. One is made with each commit a session makes; **Gather now** makes one for what changed since the session's first checkpoint, and **Export, signed** saves it inside the session's signed timeline, which the checker that comes with it verifies. Packs are kept for 90 days unless you change it in Settings.

**Audit trail...** in the same menu lists everything the session did, from the audit log, in its order: each call with how it was decided (the rule, the risk, and who: your rules, you, your phone or Extreme approval), and things like a pause or a mode change. Each call has **Open record**, **Try in policy** (Try a request on the Approver page, with the call filled in), and where there is one, the checkpoint taken while it waited and the diff of the file it changed.

**Rebuild here** on a call rebuilds the project's files as they were at that step, in a folder of their own, and opens it: from the checkpoint before the step and the edits the session made after it. Nothing the session ran is run again. It says what it could not replay, such as an edit whose recorded text was redacted, or what a shell command changed.

**Export, signed** in the Timeline saves it as a zip with the audit records it was made from, signed with a key made on this computer, and a note on how to check it with Windows PowerShell. Changing one byte of it makes the check fail. Codehouse shows the key's fingerprint when you export; the note in the zip names it too.

**Walkthrough...** in the same menu shows the evidence for a coding session's work in one place: its plan, with the commits made for each step; the files it changed; every test run and whether it passed; and the decisions that were not your rules allowing by themselves (yours, Extreme approval's, and every call stopped), each with its audit record, which **Open record** shows on the Audit page. **Copy** gives it all as Markdown, for a pull request or a report.

**Fork** in the same menu starts a copy of the conversation beside it, in the same folder, and each carries on on its own (once Claude has finished what it is doing). **Hand off a side task...** starts a new session for something that came up: say what it should do, and choose In a new worktree to keep it off this session's files. Both keep the session's mode, approval, model, effort and account.

**While you were away**: come back to Codehouse after ten minutes or more and each open session says, in a few lines over its transcript, what happened meanwhile. Claude writes it in a few plain sentences: what was done, what is still left and anything waiting on you, with the short list underneath (turns finished, files changed, requests decided and waiting, and whether it stopped). To write it, a small model reads what you and Claude said while you were away, with your private words taken out first; it has no tools, and each one is in the audit log. A chat on a model on this computer is never sent. Turn it off in Settings, Phone and notifications, While you were away, and the card is the list alone. **Got it** puts the cards away.

**Files**

Files lists what Claude made or changed in this session, and the whole folder as a tree. Choose a file to open it next to the transcript: code and text with line numbers, read only, with Ctrl+F to search it, markdown formatted, pictures, and web pages shown as they look (choose Show the source to see the code), and CSV and TSV files as a table, the first row as headings (Show the source has the plain text, and every row past the first 1,000). **Edit** on a text file in the session's folder lets you change it: **Save** (or Ctrl+S) writes it, only if the file is still as it was when you opened it (otherwise it says so and keeps your text, so you can copy it and reload), and the save is recorded; **Cancel** leaves the file as it is. Files over 1 MB, files outside the folder and secrets files are not edited. **Ask about this file** puts it in the prompt box as an @ mention; select some lines first and it says **Ask about lines 10 to 20**, so Claude reads just those. You write your question and send it yourself. Show in Explorer opens the folder with the file selected. Open a local page shows a dev server running on this computer, such as http://localhost:5173. When the project has a .claude/launch.json, the page's panel lists its dev servers with the command each runs; **Start** runs that command in the session's terminal, as if you typed it there, and opens its page. **Point at part of the page** takes a picture of the page on this computer; drag a box over the part you mean and **Put it in the prompt** adds it as a picture, with where it is on the page, for you to say what to change. Nothing is clicked or typed in the page. A file Claude wrote or edited outside the session folder also opens here from its card, with Copy and Save a copy, while Codehouse runs; any other file outside the folder, and every secrets file, is never shown.

**Changes**

What the session changed, file by file, since its first checkpoint (or one you choose). A checkpoint is saved before Claude's first edit, before anything that asks you, and before every command that would delete files or throw work away, however it was allowed, so each such command has its own undo point in the list. In a folder that is not in git, the checkpoints are kept in Codehouse's own store, never in the folder; links and junctions are never followed, and very large folders (over 20,000 files), a whole drive and your profile folder get none. Choose a file to see it as it was and as it is now, **Side by side** or **Inline** (Codehouse remembers which), with unchanged stretches folded away; it is read only, and Ctrl+F searches it. **Review guide...** starts a side session (Plan mode, same folder) that writes a tour of the change in reading order; it shows as a card of stops, each with where to look and why, **Look closely** on the ones that matter most, **Ask about this stop** (a question in its prompt box) and **Finish review**. **Commit...**, **Commit and push...** and **Open a pull request...** put a request in the prompt box for you to send: Claude writes the message from the changes and the repository's own style and runs the commands, each through your rules as usual, so a push or a pull request asks you in Manual mode. **Look at a commit...** lists the repository's latest 50 commits; choose one to see what it says and each file's diff, read only. **Find in every file** searches the changed lines of every file at once, folded ones too, ignoring case; each match shows its file and line, and choosing it opens that file. Tick **Viewed** beside a file once you have read it: it folds away, the list counts how many you have viewed, and the marks stay for that session; a file that changes again comes back unticked. A file that is not text, or over 5 MB, shows its plain diff instead. Under a changed file, each change is listed in words, with the decision that allowed the edit that made it (or a note that no edit of Claude's made it, such as a command or you). **Comment** takes a comment on that change; comments on any number of changes, in any files, go together with **Put 2 comments in the prompt box** (it counts them), each with the lines it is about, for you to read and send. **Ask for a review** puts a request in the prompt box for Claude to review the changes without touching them; its findings come back as a review card in the reply, grouped by file, each with **Fix this one** (a request for that finding only, in the prompt box) and **Dismiss** (recorded in the audit log, and the finding goes from the card), and **Fix all** for those left. Where a file has several changes, each has **Undo...**: it asks first, puts back only that change, saves a checkpoint before it, and refuses if the file changed since you looked. **Undo** puts one file back as it was then, and **Undo all of these** puts them all back; Codehouse saves a checkpoint first, so you can go back to how things were before the undo.

When a signed vulnerability snapshot (OSV advisories) is in Codehouse's managed folder, a commit that adds a dependency version it lists waits for you, naming the advisories, even in Max approval. Codehouse ships none and fetches nothing; one that is not signed, or whose signature does not match, is not used, and Doctor says so.

**Where it came from**, beside a file, says for each of its changes which edit made it and what Claude had read before that edit, marking a page or file that held what looks like injected instructions.

When the change adds a web route, a data store, an outbound connection, a listener or a package, Changes lists it for the threat model; **Copy the drafts** gives a STRIDE table for each, with the questions to answer.

Above the files, Changes lists what Codehouse's own analysis finds in the changed lines, with the file and line: SQL or a shell command built from input, code run from a string, TLS checks switched off, weak cryptography, and a file path taken from a request. A commit that adds a Severe one waits for you, even in Max approval.

When a changed JavaScript or TypeScript file is named by none of the project's tests, Changes offers **Capture behaviour**: what it did before the change, with generated inputs, in a copy of the project. **Compare with now** then says each input that gives a different answer after the change.

**Test the tests** makes small changes to the lines the change added, one at a time, in a copy of the project, and runs its tests on each: a change they still pass with is listed, because nothing tests that line properly. **Write a test that catches it** asks Claude for such a test; while it works, a change to anything but a test file waits for you, and the small change is tried again when it finishes.

When the change touches a lockfile, **Download the SBOM of these changes** saves a CycloneDX file of each dependency it adds, upgrades or removes, made on this computer from the lockfiles before and after, with nothing run or fetched.

**Terminal**

Your own PowerShell commands in the session's folder, one at a time, with Up and Down for earlier ones. They do not go through the Approver, like a PowerShell window you open yourself, and each is written to the audit log first. A program that asks a question as it runs gets no answer: Stop ends it. The kill switch stops it too. **Ask Claude about this** puts what you selected in the output, or else the last command and what it printed, in the session's prompt box as a quote, for you to add your question and send.

**The composer**

- The plus button adds files or photos (from anywhere; files outside the folder are copied into .codehouse/attachments in it, secrets never), mentions a folder, and lists the session's slash commands and skills, connectors and plugins.
- Paste or drop a picture and it shows as a thumbnail above the prompt box; choose it to see it large, or its cross to take it off. It is sent with your words, and your message shows it.
- Paste a large piece of text (over 2,000 characters or 40 lines) and it shows as a **PASTED** card above the prompt box instead of filling it. The pencil opens it to read or change, the cross takes it off. It is sent with your message as a text file in the session's attachments, checked by your rules like a dropped file.
- **Drop any file** on the prompt box, or anywhere on its row: it is copied into .codehouse/attachments in the session's folder and mentioned in your prompt, as Add files does. A file the policy blocks, such as .env or a key, is refused and never copied, and anything over 20 MB is left out. The row is outlined while you hold a file over it.
- **Exporting.** **Export...** in a session's menu, the sidebar's ... menu or Earlier sessions reads the whole conversation, from its start, and shows a preview with the words on your redaction list (Settings, Privacy) and anything that looks like a secret masked. What you see is exactly what is saved: Markdown, a web page, or a PDF through the print window (choose Save as PDF there). Each export is in the audit log.
- **Copying.** Every message has **Copy** under it: Claude's replies paste as Markdown into a plain editor and with their formatting into Word or Outlook. Each code block has its language and its own Copy, and so does a command, what it printed, a path, a plan, the command on a request card and an error. **Edit** under a message you sent puts it in the prompt box to change and send again. **Copy conversation** in the session menu copies the whole conversation. **Ctrl+Shift+C** copies Claude's last reply and **Ctrl+Shift+;** its last code block. You can also select any text and press Ctrl+C, or right-click and choose Copy.
- **The conversation follows new output.** While you are at the end it stays at the end as Claude writes, as pictures load and as lines grow. Scroll up to read and it stays where you are; a round arrow button appears at the bottom, and choosing it takes you back to the latest.
- **Theme**: with no choice of yours kept, Codehouse follows the Windows light or dark theme and changes with it while it runs. Choose Codehouse light or dark in the profile menu to keep one; **Follow Windows theme** there goes back. Windows high contrast is followed too: every colour becomes the one you set in Windows.
- **Keys and the command list.** **Ctrl+K** opens a list of everything the menus can do, besides the pages, your sessions and the requests waiting on you; the page you are on comes first, under On this page. **Ctrl+/** shows every key Codehouse answers to. **Ctrl+1** to **Ctrl+9** show the first to ninth session in the sidebar, counting from the top as it is listed. The list never decides a request for you: that is done on its card.
- **How much shows**: in a pane's title menu, **Summary** keeps what you and Claude said, errors, the lines that say why, and any tool call that was refused or is waiting on you; **Normal** folds each run of work into one line; **Verbose** opens every tool call and Claude's thinking. **Failures only** keeps your messages and only what failed, was stopped or is waiting on you, so a long run shows at a glance where it went wrong. Each session keeps its own. On a line of work, **Right** opens it, **Left** closes it, and **Up** and **Down** move to the line before or after. A screen reader hears, once each and without interrupting, when a new request is waiting and when a turn finishes.
- **Timeline**, on a session's bar: what happened in that session, summed up by Claude every ten minutes, one point to each summary, oldest on the left. Each session has its own. Move along the points with the arrow keys, Home and End. Codehouse's own releases are on the changelog's timeline, in Settings.
- **Screen reader mode** (Settings, General, Screen reader) shows each conversation as one plain list of every message, so a screen reader can move through all of it; normally only the messages on screen are drawn.
- **Looking after your eyes**: drag the edge of the sidebar to make it wider or narrower (200 to 480 pixels; the arrow keys work too, and a double click puts it back). In a pane's title menu, **Larger text**, **Smaller text** and **Compact spacing** change that session alone and are kept for it. The small cross at the end of the line under the prompt box (**Hide settings**) folds the model, effort and mode row away in every pane, and shortens the line that says what Claude is doing; **Show model and settings** brings them back. Folders you fold in the sidebar stay folded.
- **Layouts**: in Search and commands (Ctrl K), type layout for four arrangements in one step: one session; two side by side (the session you are on and the newest other one); four at once; and focus on one session, which hides the sidebar (Ctrl B brings it back). What you choose is kept.
- **Build queue empty**: when Claude ends a reply with QUEUE EMPTY, in any mode, Codehouse tells you: a message in the corner, a line in Notices and, with notifications on, one from Windows, which opens the session. A paired phone gets one too, sealed like every other, and so does ntfy if you use it.
- **On your phone, too**: when a run of Max approval stops (at the turn or spending limit, because two turns did no work, because a turn failed, or because a goal was met), and when a turn has had nothing from Claude for two minutes with nothing waiting for you (possibly stuck), your paired phone and ntfy are told, with the project and a line saying why.
- **Commit notes**: each commit a session makes gets a git note under refs/notes/codehouse naming the session and the audit record written for it, so anyone with the repository and the audit log can trace what was approved on the way to it (git log --notes=codehouse shows it). Codehouse never pushes notes; they stay on this computer unless you push that ref yourself.
- **Dead-man timer**, in an Extreme session's menu: off unless you set it (5, 15, 30 or 60 minutes). While it is on, the session wants a sign of you within that time: anything you do on the desktop, anything you sign on the phone, or **I'm still here** on the phone. If nothing comes, it pauses, your phone and push channels are told, and it waits until you start it again. Details shows when you were last heard from.
- **Look again** (only with **Slow down fast approvals** on, in Settings, Safety): after three High or Severe approvals in a row, each made within 0.8 seconds of the card appearing, or ten approvals in a row from the queue without opening the card, the next High approval on the desktop asks you to look again: read what it does, then allow it after two seconds, or allow it for a day in this folder only. Denying is never slowed, and a deny or a careful approval starts the count again.
- **Risk budget** (Settings, Sessions): off unless you set it. Each session gets that many points; an approval given without you (by Max approval, or by Claude Code itself in Auto or Accept edits) spends 1 at Moderate risk and 3 at High. When a session has none left, an Extreme session pauses until you start it again (with its budget full), and any other goes back to Manual, so each call asks you. Your phone and push channels are told. Your own message fills the budget again, and your own approvals spend nothing. Details shows what is left.
- **Test integrity** (Settings, Sessions): a change that weakens a project's tests comes to you with a reason naming it: an assertion taken out, a skip or only added, an expected value changed, a test file deleted, a coverage threshold lowered, or a flag such as **|| true**, **--passWithNoTests** or **--no-verify** that hides a failure. It comes to you in every mode, Auto and Accept edits included. In Max approval, by default, it is approved and the session says its tests were weakened (a line in the transcript and in **Details**), so a claim that the work is done is not taken as verified.
- **Memory** (Settings, Sessions): when this computer's memory is committed past the point you choose (85% unless you change it; the commit charge is what Windows has promised to programs against what memory and the page file can hold), Codehouse starts no new session, chat or page look. It says how far memory is committed and lists the sessions that are idle, each with **Suspend**: a suspended session's Claude Code stops and frees its memory, the session stays in the sidebar, and **Start again** brings it back on the same conversation once memory allows. Sessions already open carry on, and ones coming back after a restart are not refused. Each refusal and each suspension is in the audit log.
- **Most spending a day** (Settings, Sessions) pauses every session when the money really spent today reaches it: extra usage beyond your plan, and models through a gateway that charge. Work inside your plan costs nothing more and never counts, whatever price a session reports; the plan limit has its own pause. They start again by themselves at midnight, or as soon as you raise it. To keep one session going past it, bypass the limits for that session (below).
- **Output style** (Settings, Sessions) sets how Claude writes its answers in coding sessions you start from then on: Default, Explanatory (notes on why it did things), Learning (small parts left for you to write), or one of your own from Claude Code's output styles folder, by its name. Chats are not changed.
- **Worktree location** (Settings, Sessions) sets where a session started in a worktree gets its copy of the project: beside the project (the usual), inside it in its .codehouse folder (kept out of git on this computer, though tools that search the whole project may see it), or a folder you choose, which must be inside your workspace folders, or a session there could change nothing.
- **Viewer** (Settings, Sessions): a web page or picture Claude writes opens in the viewer beside the session by itself, and a link in Claude's words to a page on this computer (localhost) opens there instead of in your browser. Turn either off there; the choice is kept in this window. Pages from the internet never open inside Codehouse.
- **Browser tools** (Settings, Sessions, off unless you turn them on) let a coding session look at a page a server on this computer shows (localhost only), to check its work: Claude gets a picture of it and its text, with your private words taken out of the text (a picture cannot be redacted). Edge takes each picture out of sight, in a profile made for it and removed straight after, which takes about 20 seconds. Claude cannot click or type into the page, and chats never have it.
- **Pull requests** (Settings, Sessions) sets the start of each new worktree branch's name (codehouse/ unless you change it), and can have a session in a worktree open a pull request for its own branch with gh when its work is done, as a draft unless you say otherwise, and fix checks that fail on it (up to three tries, then it tells you what still fails). It never merges: that is yours. Each push and gh command asks you first, as always, unless Max approval is on for that session. Sessions not in a worktree are never asked to push.
- **Routines** (Settings, Sessions) start a session by themselves on the days and at the time you choose, while Codehouse is open, and send it your prompt. A session can also draft one for you when you ask for recurring work: it waits under **Drafted by a session**, where **Use this draft** puts it in the form for you to read, change and save (with Max approval off), and **Dismiss** drops it. A draft never starts anything. Ask Claude in a coding session and it can also list your routines and set one up, change one or remove one for you: each change shows on an approval card with the whole routine before it is saved, it runs on that session's account, and Max approval, phone starts and triggers stay yours to set here. A routine runs on the account you were using when you saved it; if one does not start, it says why here, and on your phone. Each goes through every check a session you start does, and with Max approval carries on within your limits. Under **Starts**, one can start instead **On a new commit** in its folder, or **When files change** there. Its own session's work never starts it again, and it starts at most once in 15 minutes and 12 times a day. **In a new worktree each time** runs it in a separate checkout on a branch of its own, so a nightly job never touches your checkout. **Recent runs** lists the latest runs: how each session stands, how many actions wait for you in it (a blocked action waits for you there rather than failing, up to the usual 30 minutes), how many files it changed and what it cost, with **Open**.
- **Paused**: when the plan's 5-hour limit reaches 95% (or the point you choose in Settings, Sessions, **Plan limit**, which can also be Never), Codehouse pauses every session on that account, so a turn is not lost to the limit mid-way. It pauses at that point even when your organisation allows extra usage. With Never, Claude Code stops the work itself at the limit, or with extra usage switched on the work past it is charged as extra usage. A paused session shows Paused in the sidebar and above the prompt box, with the time the limit resets. It starts again by itself at the reset and carries on where it stopped if it was working. **Start now** starts it once the limit is no longer over (after the reset, when starting again by itself is off, or after you change Settings); while it is still over, Start now says so. A message does not start a paused session. To keep a session going past the limits, **bypass the limits for that session**, beside Start now or in the session's menu (**Bypass the limits...**): give it a time (30 minutes to 24 hours), a most it may spend in dollars, or both. Neither the plan limit nor the most spending a day pauses that session while the bypass lasts, and a line under it says until when, how much it may spend and how much it has spent. Whichever runs out first ends the bypass, and the session pauses again at once if a limit is still over, until you set another. Its spending is what the session reports it used since you set the bypass, or the account's extra usage since then, whichever is more, so it never stops later than it should. **End the bypass** ends it now. A bypass lasts only while Codehouse runs: after a restart the limits apply again. Each pause, each start and each bypass is in the audit log, and a bypass that cannot be recorded is not set. The numbers come from Claude Code's own usage figures; if they cannot be read, nothing is paused.
- **Plan usage**, the small ring beside Stop, shows how much of your plan's 5-hour limit is used; choose it for every limit, the weekly ones and extra usage, with **Refresh**. It shows a dash until Claude Code has given the numbers, and asks again every 20 seconds until it has. A line missing from a later answer keeps its last known value. Clicking anywhere else or pressing Esc closes it.
- **Context**, under the prompt box, always says how full the conversation is (a dash until it can be read, asked again every 15 seconds); choose it to see what fills it. **Compact now** summarises the older parts; while Claude is working it reads **Compact after this turn**, and compacts as soon as the turn ends (Stop calls it off). From about 60% the meter says Compact, because Claude keeps the thread better with room to work; from 80% it is pressing. When it is nearly full, Claude Code summarises the older parts by itself, at a moment it chooses.
- A file Claude makes in the session's folder has a card under the line that made it. **Open** shows it in the pane on the right, where **Copy** copies its text and **Save a copy…** asks where to put a copy (a secrets file is never copied, and each copy is recorded in the audit log).
- A file you add with + or drop on the box shows as an icon above it, its kind in the corner and its name when you hold the pointer over it; the cross on it takes it off. Claude is told where it is when you send, and what you sent shows the same icon.
- Enter sends, or the arrow at the right of the box. Shift+Enter adds a line. In an empty box, Up brings back the prompt you sent before, and Up again the one before that; Down goes forward again, back to an empty box. Only this session's prompts, and only while Codehouse is open. **Ctrl+R** (or Command-R on a Mac) searches every prompt you sent in any session since Codehouse opened and what you said in the conversations open now: type words to narrow it, Ctrl+R or Up for an older match, Enter to put it in the box, Esc to leave the box as it was. To answer part of a reply, select it: **Quote in prompt** (or Ctrl+Shift+Q) puts it in the box as a quote, ready for your comment. To put a draft aside, choose **+** then **Stash this draft**: the box clears, and **Stashed drafts** in the same menu brings it back, with its files, in any session. The box grows as you write, up to about a third of the window, and then scrolls.
- **Effort** runs from Low to Max on one scale for every provider. Settings, Sessions, **Effort** can set the most a session may use: one started higher runs at it, and the picker shows the levels above it greyed out. A model on this computer has no effort setting, so its chats show no picker.
- Under the box, one short line shows the model, the effort, the mode and, where Codehouse can limit them, this computer's processor and memory; hold the pointer over one to see what it is.
- Beside them, two short bars show what the session uses now, every five seconds: the top one its share of this computer's processor, the lower one its memory, against its level's limit or, at High, this computer's memory. Each turns amber when it is nearly full. Hold the pointer over them for the numbers. They cover everything the session started, its commands and builds included.
- In the sidebar and the strip at the top, a small icon shows each session's state: a turning ring while Claude works, an hourglass while it starts, a tick when it is ready for you, a bell when it needs you, two bars when it is paused and a warning sign when it stopped. Hold the pointer over it for the word.
- Type / for commands: /plan, /default, /accept-edits, /auto, /extreme, /effort high, /fast, /model, /init, /security-review, /statusline, /tasks, /vim, /agents, /add-dir and a folder's full path (or Work in another folder too in the + menu) to let a coding session work in that folder as part of the project, /loop (for example /loop 10m check the build, or /loop off), /memory, and # with a note (such as # always use pnpm) to add a line to the instructions every session in the project reads, /btw, /clear, /stop and /close. **/clear** starts afresh in the same pane, set up as now (mode, approval, model, effort, account); the earlier session stays in the sidebar.
- **/tell** with another open session's code and a message (for example /tell GT 407 run the tests) sends it to that session as if you had typed it there, without leaving this one. Each is recorded by where it came from and went, never its words.
- Type **@** and part of a file's name to pick a file in the session's folder; the arrow keys and Enter or Tab choose, Esc closes the list. Add a range after it, such as @src/parser.ts:10-20, and Claude is told to read those lines (it is sent as "@src/parser.ts (lines 10 to 20)").
- **/btw** and a question (for example /btw how far has it got?) asks a side question about the session without interrupting it. Claude answers from what has been said in it, in a card above the prompt box, and the answer is not added to the conversation. It has no tools, sees your private words taken out first, and is not sent for a model on this computer.
- When a request from this session is waiting, it appears above the composer with **Deny** and **Allow once** (Esc and Ctrl+Enter work while focus is inside it). More options opens the full card. A question or a plan shows in full there.

**Todo list**

The list on the right is Claude's own plan for the turn, ticked off as it goes.

## Policy

![What Claude may do: Careful, Balanced or Hands-off](images/policy.png)

The policy is the set of rules the Approver uses to decide requests. The page opens on **Your choices**: what Claude may do, in words.

- **Levels**: Careful (reads, and changes code, tests and docs), Balanced (for building an app: any file in your folders, git on this computer, building, testing, running your app and reading the web) and Hands-off (Balanced, and installing packages for your project). Sending code away and anything risky always ask. Under each level: up to five everyday requests it lets Claude do by itself and five it asks you about, worked out by the real rules for that level in a project inside your first workspace folder.
- **Switches**: change one thing at a time, for example let Claude install packages without asking. Each change saves at once; Undo in the message puts it back.
- **Always blocked**: what no level or rule can allow.
- **Learned from you**: things you allowed three times or more, offered as one exact rule, and the answers you made permanent (Ask me again removes one). Each says how often it was used this year and when last; one not used for 90 days (or since you added it, if never) is marked, and one button asks you again about all of those.
- **Try it**: what would happen if Claude wanted to run a command, change or read a file, or open a page, and which choice decides it, with your choices now or with any level. Trying a level saves nothing.

**Advanced** is the full studio, below.

- **Floor**: always blocked, whatever else says. Secrets, credentials and destructive commands live here. Nothing can lift these.
- **Allow and deny rules**: what is decided for you without asking.
- **Your remembered rules**: the narrow rules you added with Remember. Remove any you no longer want.

**Test a request** runs the live policy on what you type and shows which rule decided and why. Nothing runs and nothing is written to the audit log.

**Library** holds ready-made packs of rules (Git, Node, Python, .NET, Rust and Go, containers, cloud, editing, extra caution on Windows). Switch a pack on to use it, switch off a built-in allow or ask rule you do not want, or copy any rule into your own rules and change it. **Preview what changes** shows which past decisions would come out differently before you save. The floor and the deny rules always apply and cannot be switched off.

Rules are files on this computer. Changes are picked up straight away. Before any change to the rules is saved, from here, the Library or Your choices, it is checked against your last 90 days of decisions: one that would allow something that was refused or asked about is not saved. The page lists those calls, and you can save it anyway by typing the phrase it shows, which is recorded.

## Dashboard

![The dashboard: what needs you now](images/dashboard.png)

Everything that matters now, on one page, each with the place to act on it.

- **Not right**: only when something is wrong, such as the Host or the Approver not running, the kill switch on, a sign-in problem, requests not reaching your phone, a session that stopped with an error, or an update waiting.
- **What needs your attention now**: the oldest request waiting for you as its full card, with every action and its keys, and the next few on one line each, all decided in place, as on Needs you.
- **Today**: what was spent and written today, how many sessions are working, and how often Codehouse asked you in the last 24 hours. Usage has the detail.
- **Live sessions**: a tile for each open session, those waiting for you first: its code, state and model, the risk of a request it is waiting on and how long it has waited, what it is doing now, how long it has been open and what it has cost, kept up to the second. **Decide** opens the request it is waiting on; Open shows the session in the workspace.
- **Lately** (beside the rest on a wide window): what Claude told you, turns that finished or failed, and Max approval runs that ended, newest first, since this window opened.

## Usage

![Usage: cost, tokens and turns by day, project and model](images/usage.png)

What your sessions spent and how many tokens they used, as Claude Code reports it after each turn.

**Filters**, in one row at the top, cut everything below them: the dates (today, or the last 7, 30 or 90 days), a project, a session and a model.

- The tiles give the cost, input and output tokens and turns for what you chose. Turns are not kept by model, so with a model chosen they are not counted.
- **Cost by day** has a column for each day; point at one, or move to it with Tab, for its cost and tokens.
- **By project**, **By model** and **By session** list the largest first.
- **Show as a table** under each one gives the same figures as rows.
- **What drove it** counts, for the same dates, project and session, how many times each tool was called, which subagents ran and which skills were used, the most first. Claude Code says what each model cost but not each tool, so these are counts, not money.

**Last 24 hours** says what went through automatically and what asked you.

Before this version Codehouse kept only a total for each day. Those days count in the totals and by day, not by project, model or session, and the page says so.

## Approver

![The Approver page](images/approver.png)

The Approver is the MCP server that decides each permission request. It runs on this computer next to Codehouse and answers only Codehouse, with a token that changes every time Codehouse starts.

**Status**

- **State**: running, starting or not running. While it is not running, every request waits for you; nothing is allowed without it.
- **Policy**: the fingerprint of the rules it is using, how many rules you remembered, and any problems loading the rules.
- **PowerShell parser**: PowerShell commands are parsed by PowerShell itself. Without it they all wait for you.
- **Restart the Approver** stops and starts it through its supervisor. The restart is recorded in the audit log.

**Try a request**

Type a command, file or address and see what the Approver would decide, which rule decided and why. Nothing runs and nothing is written to the audit log.

**What it offers**

The tools it answers over MCP: deciding a request, explaining a rule, reporting its status, and the same decision for headless runs.

**What it decided lately**

Its last 25 decisions, newest first, with the rule, the reason and how long it took.

## Audit log

![The audit log, its chain shown intact](images/audit.png)

Every decision is recorded here: automatic ones, yours, your phone's, timeouts and Max approval.

- Filter by decision, channel, rule or text.
- Each record shows the tool, the input (with secrets and your redaction list hidden), the rule and who decided.
- **Saved questions** answer at once: who approved what, every deny for a project (type its name and press Enter), every network call, and every Max approval, newest first, with your redaction list applied.
- The log is a hash chain, so a changed or deleted record shows up. The chain is checked when you open this page, and **Check again** checks it once more.
- Once a day, and when you choose **Anchor now**, the end of the chain is signed and kept apart from the log (an anchor). Someone who rewrote an old record and every hash after it would still be found, because the anchored record would no longer match. The page says when the last anchor was made; anchors signed on this computer are marked as such, since anyone who can use this Windows account could sign one. In the phone app, **Anchor with Face ID** (Sessions, Audit log) signs one with the phone's passkey, which cannot be made on this computer; the checker verifies it too.
- **Export** saves a zip of the log that anyone can check: its month files, the last record it holds, a note saying how to check it, and the checker, which runs in the Windows PowerShell built into Windows or in PowerShell 7. Changing a single character of a record makes the check fail. The log is already redacted, so the zip is too, and each export is itself recorded.
- Export saves the filtered records to a file.

The log lives in your Codehouse data folder and never leaves this computer.

## Devices

![Phone and notifications: ntfy, Slack and the phone app](images/devices.png)

Get requests on your phone away from your desk, in one of two ways.

In the phone app, **Sessions** shows the sessions open on your computer, how each stands, how many requests wait in it and, while one works, what it is doing right now, as the desktop's live line says it. Open a session there to follow it: its conversation (what you said, what Claude said and each tool it used, with your redaction list applied) updates every few seconds while the screen is in front of you, and the screen says so when your computer has not been heard from for a while. It is sent end to end encrypted to that phone alone. Open a session there to send it a message, or **Interrupt** one that is working: each is signed with Face ID, and Codehouse checks the signature and records it (never the words, only how long) before the session gets it. Nothing reaches a session that is not open, or while the kill switch is on. **Start** lists the routines you marked **Can be started from the phone** (Settings, Routines), by name only: starting one there, signed with Face ID, starts it on your computer just as its own time would, with its folder and instructions, which never leave the computer.

**Push notifications with ntfy** (works behind firewalls): switch it on, install the free ntfy app, and subscribe to the topic Codehouse shows. Each request arrives with Approve and Deny buttons. Everything goes out from this computer and your answer comes back over a connection Codehouse opens, so nothing has to reach in. A notification shows only the project, tool, risk and a short redacted summary. Each button works once, for that request. Approve is offered up to the limit you choose in **Approve from a notification** (new set-ups start at **Any risk, including Severe**); Deny always, and a question is answered in Codehouse. If your phone is subscribed to a different topic, choose **My phone has a different topic** and paste the one it has: Codehouse takes only a topic it made. **Make new topics** asks first, because your phone stops getting requests until you subscribe to the new one. Your own ntfy server that needs a sign-in works too: under **Sign-in for this server** choose an access token, or a user name and password. Codehouse keeps the token or password sealed for your Windows account on this computer, never in the settings file or the log, and uses it to send, to listen and on the Approve and Deny buttons (your phone sends those itself). Give it an ntfy user that may only read and write Codehouse's two topics. If your server, or a proxy in front of it, holds back live updates (nginx without proxy_buffering off, say), Codehouse notices within 15 seconds and asks the server for your answers every 10 seconds instead; the panel says so. ntfy limits how often one computer may ask (ntfy.sh allows a burst of 60 requests, then one every 5 seconds, sending included). If it answers 429, too many requests, Codehouse waits as long as the server asks, a minute when it does not say, then asks half as often; the panel says when it listens again, and saving the settings does not cut the wait short.

**Push notifications with Slack** (also works behind firewalls): create a small Slack app from the manifest Codehouse shows, give its two tokens and your member id, and requests arrive as messages with Approve and Deny buttons. Only your own taps count, and the tokens are kept encrypted on this computer.

**The iPhone app with a Relay** (strongest): you decide with Face ID or Touch ID and see the full request, encrypted end to end.

**Run the Relay inside Codehouse** (simplest): give the https address your phone uses and choose Start the Relay. Codehouse runs it only while Codehouse is running, links itself to it, and starts it again each time Codehouse starts. The address must reach port 8087 on this computer; Tailscale Funnel (the command tailscale funnel 8087) or a Cloudflare Tunnel can provide one.

**What you need**

1. The phone Relay running at a secure (https) address your phone can reach, inside Codehouse or elsewhere.
2. An iPhone with iOS 16.4 or newer.
3. The Relay's one-time enrolment token, to connect this computer to it.

**Pairing**

- Choose **Show a pairing code**, open the Relay address in Safari on the phone, then Share and Add to Home Screen. Open Codehouse from the Home Screen and type the code.
- Notifications only work for the Home Screen app.

**Security**

The Relay only ever carries encrypted data. Your phone signs every answer, and this computer checks the signature, that it is fresh and that it matches the request, before it counts. Revoke a phone here and its answers are refused at once.

## Settings

![Settings](images/settings.png)

Settings are saved on this computer, as you change them: a switch or a choice at once, a typed box when you leave it or press Enter. A short message confirms each save, or says what was wrong.

The sections come in three groups. **Preferences**: General, Account and plan, Privacy, Usage, Capabilities, Sessions, Phone and notifications. **This computer**: System, Updates, Developer. **Customise**: Skills, Connectors, Plugins, each a way to the page that holds them.

**Appearance** (General) sets the theme (or following Windows), the text size and detail a conversation opens at until you change that pane, how wide a conversation runs, whether movement is reduced, and the font and size for code, files, diffs and command output. It also sets what a screen reader is told (new requests and what happened, only new requests, or nothing), and can put **Needs you** or **Working** at the start of the window title so the taskbar shows it; that is off until you turn it on, and the title never names a command, a file or a project. These are kept in this window only.

**Your usage limits** (Usage) shows how much of your plan's 5-hour and weekly limits is used and when each resets, as the ring beside the prompt box does, with Refresh and a way to the Usage page.

**Notifications** (Phone and notifications): with Windows notifications on, choose each kind: requests that need you, **Response completions** (a reply that took a while finishes while Codehouse is not in front) and the build queue being empty. A notification names only the session, never a command or a file.

**Keep the computer awake** (System) stops Windows going to sleep while a session works or waits on you, so a long build is not cut off. The display can still turn off, and closing the lid still sleeps. It is on until you turn it off, and works in the Codehouse window.

**Profile** (Account and plan) is what Claude should call you and what best describes your work. Every new session is told it first.

**Instructions for every session** (Sessions) are your own words that every new session is told at its start, ahead of its project's and its own. They apply to sessions started after you save.

**Instructions** are what a project tells Claude: its CLAUDE and AGENTS files, Claude's settings, skills, commands and agents. Codehouse pins them. When a session changes one, the request comes to you, even in Extreme approval, and the card shows the change. When one changes outside Codehouse (a pull, a checkout, another editor), no session starts there and no message or turn goes on until you have read the change and chosen **I have read it: approve the change**, in the new session form or above the prompt box.

**New dependencies**: a session's install or manifest edit that adds a package the project does not use yet comes to you, and the card says when the name is a letter or two from a popular package, the usual sign of a typo or a look-alike. A name AI models are known to invent is refused. Nothing is looked up online.

**Where your words go** (Sessions): a card for each provider, and for any one model, records what it keeps, whether it trains on what you send, where, whether there is a zero data retention agreement, and when and where you checked. Once a card is recorded, nothing is sent to its model if the card was checked longer ago than you allow there (180 days unless you change it) or has no date: check the terms again and save the new date.

**Data classification** (Sessions): how sensitive each project's content is. A chat whose project is confidential or restricted is carried on with another model only if that model's card, under Where your words go, is in date and allows it. Internal content, the default, goes where it always has.

**Licences** (Sessions): when a session adds a dependency the project does not use yet, Codehouse reads its licence from this computer (the project's packages, and the NuGet, Cargo and Python folders; nothing is fetched). A licence that is not on the list comes to you, even in Extreme approval, and so does one it cannot read. Empty, the list is MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD and Unlicense. A line such as npm:left-pad accepts that one package whatever its licence. When your organisation's managed policy sets a list, that list is used instead.

**Quick prompt** (General) is a small window over whatever you are doing, opened by a shortcut (Ctrl+Alt+Space until you change it) or from the tray menu. Type and press Enter to start a chat, or choose the chat you used last, or the coding session you started last, to message it; the main window then opens there. **Part of the screen** lets you drag out an area to attach as a picture, and **The window you were in** takes the program you were using; the quick prompt steps aside while it is taken. Pictures are not redacted: what is in one goes to Claude as it is, so check it first. Each one is in the audit log as a screen capture. Esc puts it away and gives the focus back to the program you were in. If another program already uses the shortcut you type, the one before stays and three free ones are offered. It is part of the Codehouse window, so a browser has no shortcut.

**Local models and other AI providers** (Sessions, a preview) lets a chat run on a model on this computer instead of Claude: Ollama, or a server that speaks the OpenAI chat API (llama.cpp, LM Studio). Its **Local models** card can install Ollama for you, at the version Codehouse pins, and run it as a program on this computer or, where Podman is set up, in a Podman container kept apart from your files (the recommended choice), using the graphics card either way; or use a runtime you already have. Give its address (it must be on this computer), list the models you allow (for Ollama, a model's sha256 digest pins the exact copy), and **Save and check** says whether it is ready. Ollama must be 0.17.1 or newer. The models then appear in Start a chat under **On this computer**. Such a chat is in Plan mode with read-only tools (read, find and search files, fetch a page), every tool call goes to the Approver as Claude's do, and what it sends the model has your redaction list applied. It has no web search, and it is not brought back after Codehouse restarts. **Your organisation's gateway** reaches a hosted model (Azure OpenAI and others) the same way: a gateway on this computer that IT runs holds the provider's credentials, Codehouse sends it no key or password, and the chat says where your words go and what that provider keeps. Where IT has listed the models this computer may run, only those can be used; the check names any it left out and why.

**Voice typing** (General) shows a microphone beside the prompt box. It starts Windows voice typing there (the same as Win+H) and Windows types what you say, for you to read before you send it. It is off until you switch it on, because Windows may send your voice to Microsoft to be recognised: check your organisation allows that first. Codehouse itself never hears or keeps any audio.

**Temporary files** (General) says how much Codehouse and its checks have left in the Windows temp folder when a run was cut off, and **Clear temporary files** removes them. Codehouse also clears those an hour old or more when it starts and once a day, never one that may still be in use, and nothing that is not its own. Every coding session is also asked to delete the temporary files it makes and to stop the processes it starts when it is done with them.

**Sections and search.** The list on the left holds General, Account and plan, Sessions, Phone and notifications, Privacy and Updates; choose one to see its settings, and Codehouse opens on the one you used last. The search box finds a setting by its name or by the words in its explanation, across every section, and marks the one that matches. A group of settings that differs from how Codehouse starts says **Changed from the default**, and its section says **Changed** in the list.

- **Expected organisation**: sessions only start when your Claude account belongs to it. This stops a personal account being used by mistake.
- **Where new projects go**: the folder a new project gets its own folder in, for example C:\dev. It counts as a workspace folder. Restart Codehouse after changing it.
- **Workspace roots**: the folders Claude may work in without extra checks.
- **Quiet hours**: hold phone notifications at night. Requests still wait on this computer.
- **Timeouts**: how long the phone can answer, and when an unanswered request is denied.
- **Daily digest**: a short summary sent to your phone each day.
- **Redaction list**: words replaced before anything is saved or sent, for example client names.
- **Checkpoints**: snapshots taken before risky steps so you can restore.
- **Updates**: the version you have, how often Codehouse looks for a new one, skipped versions, and going back to the version before.

Some changes apply at once; others say a restart is needed.

## Home

![Home: Chat, Code and Projects](images/home.png)

Home is the Codehouse start picture. Codehouse opens on its main screen, or on the page you were on, and never stops at the picture; in Neighbourhood Watch, it opens on the computer's main screen. See the picture again by selecting the Codehouse name at the top left, or search for Home with Ctrl+K. Chat, Code and Projects are in the sidebar.

## Phone alerts

![Phone and notifications](images/devices.png)

Get requests on your phone away from your desk, in one of two ways.

In the phone app, **Sessions** shows the sessions open on your computer, how each stands, how many requests wait in it and, while one works, what it is doing right now, as the desktop's live line says it. Open a session there to follow it: its conversation (what you said, what Claude said and each tool it used, with your redaction list applied) updates every few seconds while the screen is in front of you, and the screen says so when your computer has not been heard from for a while. It is sent end to end encrypted to that phone alone. Open a session there to send it a message, or **Interrupt** one that is working: each is signed with Face ID, and Codehouse checks the signature and records it (never the words, only how long) before the session gets it. Nothing reaches a session that is not open, or while the kill switch is on. **Start** lists the routines you marked **Can be started from the phone** (Settings, Routines), by name only: starting one there, signed with Face ID, starts it on your computer just as its own time would, with its folder and instructions, which never leave the computer.

**Push notifications with ntfy** (works behind firewalls): switch it on, install the free ntfy app, and subscribe to the topic Codehouse shows. Each request arrives with Approve and Deny buttons. Everything goes out from this computer and your answer comes back over a connection Codehouse opens, so nothing has to reach in. A notification shows only the project, tool, risk and a short redacted summary. Each button works once, for that request. Approve is offered up to the limit you choose in **Approve from a notification** (new set-ups start at **Any risk, including Severe**); Deny always, and a question is answered in Codehouse. If your phone is subscribed to a different topic, choose **My phone has a different topic** and paste the one it has: Codehouse takes only a topic it made. **Make new topics** asks first, because your phone stops getting requests until you subscribe to the new one. Your own ntfy server that needs a sign-in works too: under **Sign-in for this server** choose an access token, or a user name and password. Codehouse keeps the token or password sealed for your Windows account on this computer, never in the settings file or the log, and uses it to send, to listen and on the Approve and Deny buttons (your phone sends those itself). Give it an ntfy user that may only read and write Codehouse's two topics. If your server, or a proxy in front of it, holds back live updates (nginx without proxy_buffering off, say), Codehouse notices within 15 seconds and asks the server for your answers every 10 seconds instead; the panel says so. ntfy limits how often one computer may ask (ntfy.sh allows a burst of 60 requests, then one every 5 seconds, sending included). If it answers 429, too many requests, Codehouse waits as long as the server asks, a minute when it does not say, then asks half as often; the panel says when it listens again, and saving the settings does not cut the wait short.

**Push notifications with Slack** (also works behind firewalls): create a small Slack app from the manifest Codehouse shows, give its two tokens and your member id, and requests arrive as messages with Approve and Deny buttons. Only your own taps count, and the tokens are kept encrypted on this computer.

**The iPhone app with a Relay** (strongest): you decide with Face ID or Touch ID and see the full request, encrypted end to end.

**Run the Relay inside Codehouse** (simplest): give the https address your phone uses and choose Start the Relay. Codehouse runs it only while Codehouse is running, links itself to it, and starts it again each time Codehouse starts. The address must reach port 8087 on this computer; Tailscale Funnel (the command tailscale funnel 8087) or a Cloudflare Tunnel can provide one.

**What you need**

1. The phone Relay running at a secure (https) address your phone can reach, inside Codehouse or elsewhere.
2. An iPhone with iOS 16.4 or newer.
3. The Relay's one-time enrolment token, to connect this computer to it.

**Pairing**

- Choose **Show a pairing code**, open the Relay address in Safari on the phone, then Share and Add to Home Screen. Open Codehouse from the Home Screen and type the code.
- Notifications only work for the Home Screen app.

**Security**

The Relay only ever carries encrypted data. Your phone signs every answer, and this computer checks the signature, that it is fresh and that it matches the request, before it counts. Revoke a phone here and its answers are refused at once.

## Learning with Codehouse

Codehouse can help you learn the code as well as change it. Each is in a code session's menu (the session's name at the top of its pane), under **Understand the code**.

- **Start a tutor session.** A session on this project where Claude gives hints rather than answers, and may change only tests, so the work stays yours. Name the topic you want to practise.
- **Explain the change.** You explain a change in a few lines, in your own words; Codehouse lists what your explanation leaves out of the change, so you can see what you have not understood yet.
- **Topics to learn.** Suggestions from what you accepted, undid and asked to have explained, by language and area. Only counts are kept, on this computer only, and **Delete** forgets them.
- **Onboarding path.** For someone new to a project: its tours, its terms, drills and a first task, each linked to the files they need, with your progress kept.
- **Codebase tours** and **How this repository does things.** Guided walks through the code, and the patterns this repository follows.
- **Walkthrough.** What a session did, step by step, with each decision.

## Relay on your own server

The strongest way to answer from your phone: the iPhone app with Face ID and the full request, encrypted end to end. The Relay runs on a server you own, and both this computer and your phone connect out to it, so nothing has to reach your laptop.

**What you need**

- A Linux server with Podman or Docker, and Caddy (or another web server that does https).
- A name for it, for example relay.your-domain, with its DNS pointing at the server.

**On the server**

1. Get the code:
   git clone https://github.com/breakmylegs/gatehouse.git codehouse
2. Install or update the Relay, with the address your phone will use:
   cd codehouse and then ./deploy/relay/install.sh https://relay.your-domain
3. Add this site to the server's Caddyfile and reload Caddy (Caddy gets the certificate itself):
   relay.your-domain { reverse_proxy 127.0.0.1:8087 }
4. The install prints a one-time enrolment token. Keep it for the next step.

**In Codehouse**

1. Open Devices, then Or connect to a Relay you run elsewhere.
2. Give the address (https://relay.your-domain), the one-time token, and a name for this computer, then Connect.
3. Choose Add a phone and follow the steps on the iPhone.

**Updating** is the same install command again; paired phones are kept. The Relay only ever holds encrypted data, and every answer from the phone is checked here before it counts.

## Neighbourhood Watch

Codehouse Neighbourhood Watch is a server you run at home (docker compose) that shows every paired computer's sessions in a browser, a tablet or a phone. Each Codehouse connects out to it, so nothing at your desk needs a port opened. Pair this computer in Settings, Neighbourhood Watch.

**Updating it** is one command on the server, from any folder:
   /opt/gatehouse/scripts/update.sh
(use the folder you cloned the repository into). It notes the version running now, pulls the newest code, rebuilds and starts CNW again showing the whole build, and waits for CNW to report healthy. If it does not, it goes back to the version from before, rebuilds that, and says ROLLED BACK. At the end it prints the old and new version and CNW's protocol number.

The first time, the script is not on the server yet: run git -C /opt/gatehouse pull once, then the script. After that, the script alone.

**"CNW needs updating"** in Settings, Neighbourhood Watch means CNW speaks an older protocol than this Codehouse, so some of what this computer sends, such as long histories, may not reach it: run the update on the server. **"Codehouse needs updating"** means the reverse: update Codehouse from Settings, About.

## Bring in from another computer

Settings, System, **Bring in from another computer** brings settings, rules, prompts, projects, memory, skills, MCP servers and sessions (with their conversations and a brief of each) from another of your computers, without touching that one. Both must be paired with the same Neighbourhood Watch, and Codehouse must be open on both.

1. Choose the computer under **From**, tick what to bring, and choose **Bring in**. A 6-character check is shown.
2. The other computer sends by itself. If you ticked **Secrets too**, it shows an approval card first (on its desktop and your phone) with the same check: only **Allow** there sends Slack, ntfy, the tokens, the GitHub sign-in and the SSH keys.
3. What cannot add what Claude can do here comes in by itself. MCP servers, skills, settings that could loosen safety or send to a new place, and rules that could allow more wait under **Waiting for you**: **Accept** or **Discard**. Restart Codehouse to take settings and the session list in.

An owner can do the same from Neighbourhood Watch's **Transfer** page, choosing both computers, after signing in again. Everything is sealed to the receiving computer's key; this computer's own settings (its folders) are never taken. Your Claude sign-in never moves.

**Keep in step.** With a computer chosen, tick **Keep in step with** it (or, on Neighbourhood Watch's Transfer page, **Keep these two in step**). Every five minutes each computer sends the other only what changed, of what is ticked, by the same rules: what could add what Claude can do waits for you. Secrets never go this way, and neither does the list of open sessions, so a session runs on one computer at a time: resume it on the other from Earlier sessions. If both change the same thing within five minutes, the later change wins and the earlier is kept beside it, ending in .before-move. Untick it, or choose **Stop** on the Transfer page, to stop.

## Move to another computer

Settings, System, **Move to another computer** takes this Codehouse to a new computer so it carries on where it left off, without setting it up again. Both computers must be paired with the same Neighbourhood Watch.

1. On the old computer choose **Send**. Tick **Include secrets** only if Slack, ntfy, the update and command line tokens, your GitHub command line sign-in and the SSH keys your built MCP servers use should go too. A one-time code is shown, once.
2. On the new computer, in the same place, type the code and choose **Collect**. You see everything the move holds: settings and rules, MCP servers, each open session with a brief of where it stood, and each secret by name, none ticked. Tick the secrets to put there, then **Apply**, then **Restart Codehouse now**.
3. Sessions come back with their conversations. A session whose project folder is not on the new computer says so: clone the project to the same folder, then Resume it.

The move travels sealed end to end: Neighbourhood Watch keeps only what it cannot read, and deletes it once collected, or after a day. Your Claude sign-in never moves: sign in on the new computer yourself. A file already on the new computer is kept beside the moved one, ending in .before-move.

## Updates

You install Codehouse once, with Codehouse-Setup.exe. After that it keeps itself up to date.

**How it works**

1. Every 30 minutes (change it in Settings, Updates) Codehouse looks for a new version on GitHub.
2. When there is one, an **Update to** button appears at the foot of the sidebar. It lists what is new.
3. Choose **Update now**. Codehouse downloads only the parts that changed, checks them against its release signature, and builds the new version beside the one you are using. You can keep working while it does.
4. Codehouse then closes, switches to the new version and opens again by itself, usually within a minute. Open sessions come back by themselves, in the same panes, with what was said in them and the settings they had. A turn that was running stops: send a message to carry on.

**Settings, Changelog** shows what was new in every version: pick one from the list, which gives each version and the day it was released. It is read from GitHub when you open it (at most once an hour unless you choose Read it again), and the copy last read is shown when GitHub cannot be reached.

With **Download a new version as soon as it is found** on (it is, unless you turn it off), step 3 has already happened by the time you see the button, so Update is quick. Nothing changes until you choose Update.

**Skipping and going back**

- **Skip this version** stops Codehouse offering it. A newer one is still offered. You can offer a skipped version again in Settings.
- You can skip any number of versions and update straight to the newest: each version is complete, not a patch on the one before.
- The version before is kept beside the current one. **Go back** in Settings switches to it. If a new version does not start, Codehouse goes back by itself and tells you.
- If Codehouse will not open at all after an update, run **Codehouse-Update.exe --rollback** from its folder (%LOCALAPPDATA%\Programs\Codehouse, or %LOCALAPPDATA%\Programs\Codehouse if it was installed before the rename on 31 Oct 2026).

**What stays yours**

Your settings, audit log and phone pairing live in your data folder and are never touched. Your rules (rules.yaml, rules.user.yaml, remembered decisions, project overlays) are carried to the new version; only the shipped rule library is replaced.

**Safety**

Each release is signed. Codehouse refuses anything not signed with its release key, any download whose size or fingerprint does not match, and any address that is not GitHub's.

## Troubleshooting

- **A session will not start and mentions the organisation.** Open Settings and set the expected organisation to the one shown on the sign-in check, then Check again.
- **The folder does not exist.** Codehouse creates it for you. A relative path, a file or a missing drive is refused with a message saying which.
- **Nothing appears on the board.** Good: everything is being decided automatically. The audit log shows each decision.
- **Not connected to the Host.** Codehouse reconnects by itself. Requests keep waiting and nothing is decided while it is disconnected.
- **The kill switch is engaged.** Every request is denied until you choose Re-arm.
