/**
 * The documentation for each Settings section, shown in the pane its (?) button opens. Keyed by the section's id and
 * its title, as the Group in Settings.tsx names them. apps/web/test/settings-help.test.tsx checks every section has one.
 */
export interface SectionHelp {
  /** One or two sentences: what this section is for. */
  summary: string
  /** The detail: what each setting does, its default, what changes when you change it, and when it takes effect. */
  body: string[]
  /** Optional: what Codehouse never does here, or what to watch for (safety, cost, privacy). */
  notes?: string[]
}

export const SECTION_HELP: Record<string, SectionHelp> = {
  "account|Organisation and workspaces": {
    summary:
      "Which organisation your Claude account must belong to, and which folders sessions work in. These keep sessions on the right account and inside the folders you mean.",
    body: [
      "Expected organisation: sessions refuse to start unless the account you are signed in with belongs to this organisation, for example ACN - Premium. It stops a personal account being used by mistake. A change applies to sessions started from now on. An account you add later has its own expected organisation, set when you add it.",
      "Where new projects go: when you start a session without choosing a folder, Codehouse makes a new folder in here, named from your first prompt. This folder counts as one of your workspace folders, so sessions can work in it. It must be a full folder path, such as C:\\dev, not a drive on its own, a network path or a Windows folder. Choose a folder opens the Windows folder picker.",
      "Workspace roots: the folders sessions work in, one to a line. Your rules only let a session change files inside these folders. Leave the box empty to use the folders your rules file names; the line under the box says which those are now. The box saves when you leave it.",
      "Where new projects go and Workspace roots take effect when Codehouse restarts. Settings offers Restart now; sessions that are open come back by themselves after it, but a turn that is running stops.",
    ],
    notes: [
      "Codehouse never reads or keeps your sign-in. It only checks which organisation the signed-in account belongs to.",
    ],
  },
  "phone|Quiet hours and timeouts": {
    summary:
      "When your phone should stay quiet, and how long a request waits for an answer before it is given up.",
    body: [
      "Hold phone notifications during quiet hours: off by default, which means the quiet hours in your rules file are used, if it has any. On, you choose From and Until (22:00 to 07:00 to begin with; the window may run past midnight) and the Time zone, such as Europe/London. During those hours a request is not sent to the phone. It still waits on the desktop, and if it is still waiting when quiet hours end, the phone is told then.",
      "Still tell the phone during quiet hours: keeps your quiet hours on record but sends requests to the phone anyway.",
      "Phone request expires after (minutes): how long a request can be answered from the phone, 10 minutes by default and at least 1. After that the phone shows it as expired, and it is still waiting on the desktop. Single-use allow and deny codes sent to push channels are valid for the same time.",
      "Desktop request times out after (minutes): 30 minutes by default and at least 1. A request nobody answers in that time is denied, and the session is told it timed out.",
      "These settings take effect when Codehouse restarts. Settings offers Restart now.",
    ],
    notes: [
      "A request that times out is always denied, never allowed.",
    ],
  },
  "sessions|Instructions for every session": {
    summary:
      "Instructions in your own words that every session is given when it starts, such as how you like answers written.",
    body: [
      "What every session is told when it starts: up to 8000 characters. Empty by default. A session also gets its project's instructions and its own after these, so a project can say more for its own work.",
      "The box saves when you leave it. A change takes effect for sessions started from now on; sessions already open keep what they were told.",
    ],
    notes: [
      "These are instructions to Claude, not rules. They cannot let a session do anything your rules do not allow.",
    ],
  },
  "sessions|Extreme approval": {
    summary:
      "Limits for sessions in Extreme approval, which carry on by themselves without waiting for you after each turn.",
    body: [
      "In Extreme approval a session does not wait on you for routine work. A question gets its recommended answer and a plan is approved. After each turn Codehouse tells Claude to carry on with the next item in its build queue, until Claude says the queue is empty.",
      "A run also stops when two turns in a row do no work, when a turn fails, when you press Stop, or at one of the limits here. The limits count from each message of yours, so your next message starts a fresh count.",
      "Most automatic turns: 200 by default. You can choose 25, 50, 100, 200 or 500 turns, or No limit.",
      "Most spending: $500 by default. You can choose $25, $50, $100, $250, $500 or $1,000, or No limit. It counts the cost each turn reports for the session since your message.",
      "A change applies straight away, including to runs already going. When a run stops at a limit your phone is told, and a message from you carries it on.",
    ],
    notes: [
      "Extreme approval still stops and waits for you on anything your rules deny, anything Codehouse could not check (an error, a timeout, a malformed request), and anything that cannot be undone.",
      "It also never approves by itself: a command copied from a web page, a change to a locked test or to a project's instructions, installing software or running install scripts, a licence not on your list, and a weakened test in a strict project.",
      "No limit on both can spend a lot with several sessions running. The daily spending limit under How many at once and the plan limit pause still apply.",
    ],
  },
  "sessions|Routines": {
    summary:
      "Routines start a session by themselves, on a schedule or when a folder changes, and send it a prompt you wrote.",
    body: [
      "A routine has a Name (up to 60 characters), a Folder to work in and a Prompt (up to 8000 characters). Starts chooses when: On a schedule, at a Time on the Days you tick (weekdays at 08:00 to begin with); On a new commit in its folder; or When files change in it.",
      "A routine runs only while Codehouse is open. If the computer was asleep at the time, it still runs if it wakes within an hour. A routine that starts on a commit or a file change never starts because of its own session's work, and at most once in 15 minutes and 12 times a day.",
      "Extreme approval: the session carries on by itself within your Extreme approval limits. Off, it asks you as usual. In a new worktree each time: each run works on a separate copy of the project on a branch of its own. Can be started from the phone: the phone app can start this routine, and only this routine, by its name.",
      "Each routine in the list can be switched On or off, or removed. Recent runs shows the latest runs: how each session stands, what waits for you in it, what it changed and what it cost, with Open to go to it.",
    ],
    notes: [
      "A routine goes through every check a session you start does: the kill switch, your sign-in and organisation, the limit on sessions, and every rule. A blocked action waits for you; it does not fail.",
      "Starting a routine from the phone sends nothing but which routine. The phone cannot choose the folder or change the prompt.",
    ],
  },
  "sessions|How many at once": {
    summary:
      "Caps on how many sessions and chats run together, and on how much real money they may spend in a day.",
    body: [
      "Most sessions and chats open at once: No limit by default, or 2, 4, 6, 8, 12 or 16. Each one runs its own Claude process, which uses processor and memory according to its own resource level. At the limit a new one is refused until you close one. Those already open are not touched, and sessions coming back after a restart still come back.",
      "Most spending a day, over every session: No limit by default, or $10, $25, $50, $100, $250 or $500. Only money really spent counts: extra usage beyond your plan, and models through a gateway that charge. Work inside your plan costs nothing more, so it never counts.",
      "At the spending limit every session pauses until midnight, or until you raise the limit. Start now on a paused session starts it sooner.",
      "Both apply straight away.",
    ],
    notes: [
      "The plan's own 5-hour limit has its own pause, under Plan limit.",
    ],
  },
  "sessions|Output style": {
    summary: "How Claude writes its answers in new coding sessions.",
    body: [
      "Default is the usual way. Explanatory adds notes on why Claude did things. Learning leaves small parts for you to write yourself.",
      "Your own lets you use a style you saved in Claude Code's output styles folder. Type its name as its file names it, without .md: letters, numbers, spaces, dots, dashes and underscores, up to 60 characters. A name that does not fit is not saved.",
      "A change applies to coding sessions started from now on. Sessions already open keep their style, and chats are not changed.",
    ],
  },
  "sessions|Worktree location": {
    summary:
      "Where Codehouse puts the separate copy of a project that a session started in a worktree works in.",
    body: [
      "A session started in a worktree works in its own copy of the project, on a branch of its own, so its changes stay apart from yours until you merge them.",
      "Where new worktrees go: Beside the project (the default) puts each in a folder next to the project's own. Inside the project puts it in the project's .codehouse folder, which is kept out of git on this computer; tools that search the whole project may see it there. A folder you choose puts each project's worktrees in a folder named after the project inside the Worktree folder you give, for example C:\\dev\\worktrees.",
      "A folder you choose must be inside your workspace folders. Otherwise your rules would let a session there change nothing.",
      "A change applies to worktrees made from now on. Worktrees that already exist stay where they are.",
    ],
  },
  "sessions|Viewer": {
    summary:
      "Whether pages and pictures open in the viewer beside a session, or in your browser.",
    body: [
      "Open a web page or picture Claude writes in the viewer beside the session: on by default. When Claude writes an HTML page or a picture file, it opens beside the conversation by itself.",
      "Open links to pages on this computer (localhost) in the viewer, not your browser: on by default. A link to localhost or 127.0.0.1 in Claude's words opens beside the session.",
      "Both choices are kept in this window only and apply straight away.",
    ],
    notes: [
      "Pages from the internet never open inside Codehouse. Their links always go to your browser.",
    ],
  },
  "sessions|Browser tools": {
    summary:
      "Lets a coding session look at a page a server on this computer shows, so it can check its own work.",
    body: [
      "Let coding sessions look at pages on this computer to check their work: off by default. On, Claude can ask for a picture of a page on localhost or 127.0.0.1, and its text.",
      "Edge takes each picture out of sight, in a profile made for that one look and removed straight after. A look takes about 20 seconds. Claude cannot click or type into the page.",
      "A change applies to sessions started from now on. Chats never have it.",
    ],
    notes: [
      "The page's text has your private words taken out before Claude sees it, but a picture cannot be redacted. Leave this off if a page could show something Claude should not see.",
      "Only pages on this computer can be looked at, never a page on the internet. Your own Edge profile is never used.",
      "While memory is short (see Memory), Codehouse starts no new look.",
    ],
  },
  "sessions|Pull requests": {
    summary:
      "How the branches of new worktrees are named, and whether a session in a worktree opens a pull request when it finishes.",
    body: [
      "Branch prefix: what each new worktree's branch name starts with, codehouse/ by default. Your initials and a slash work well. Letters, numbers, dots, dashes, underscores and slashes, up to 40 characters.",
      "Open a pull request when a session in a worktree finishes its work: off by default. On, Claude pushes the session's own branch and opens the pull request with gh.",
      "As a draft: on by default, so the pull request opens as a draft. Fix checks that fail on it: off by default. On, Claude tries to fix failing checks up to three times, then tells you. Both need the first switch on.",
    ],
    notes: [
      "Each push and each gh command asks you first, as always, unless Extreme approval is on for that session.",
      "Sessions not in a worktree are never asked to push.",
    ],
  },
  "sessions|Effort": {
    summary: "The most thinking effort a session may use.",
    body: [
      "Most effort a session may use: No limit by default, or Low, Medium (recommended), High, Extra or Max. Higher effort thinks longer and uses more of your plan.",
      "A session started above this runs at it, and the effort picker under each prompt box offers nothing higher. A change applies straight away to what the picker offers.",
      "Models on this computer have no effort setting, so this does not apply to them.",
    ],
  },
  "sessions|Risk budget": {
    summary:
      "An optional limit on how much risky work a session may have approved without you.",
    body: [
      "Points each session may spend on what is approved without you: No budget (off) by default, or 3, 5, 10, 20 or 50 points.",
      "Each session starts with the points. An approval given without you spends them: Extreme approval approving a request, or Claude approving a call by itself in Auto or Accept edits. A Moderate risk call spends 1 point and a High risk call spends 3. Your own approvals spend nothing.",
      "When a session has none left, an Extreme approval session pauses until you start it again, and any other session goes back to Manual, so its next risky call asks you. Your own message fills the budget again. The session's Details shows what is left.",
      "A change applies straight away.",
    ],
  },
  "sessions|Test integrity": {
    summary:
      "What happens when a change weakens a project's tests, and which projects are strict about it.",
    body: [
      "Codehouse watches for changes that weaken tests: an assertion taken out, a skip added, an expected value changed, a test file deleted, a coverage threshold lowered, or a flag that hides a failure. Such a change always comes to you, even in Auto and Accept edits.",
      "In Extreme approval, by default, the change is approved and the session says the tests were weakened, so claims that the work is done are not taken as checked. A strict project waits for you instead, even in Extreme approval.",
      "Every project is strict: off by default. On, every project waits for you.",
      "Strict projects, one folder name to a line: the project's folder name, as in its policy overlay. Not case sensitive. Empty by default. The list is not used while Every project is strict is on.",
      "Changes apply straight away.",
    ],
  },
  "sessions|Data classification": {
    summary:
      "How sensitive each project's content is, which decides which other models a chat from it may be carried on with.",
    body: [
      "There are four levels, from least to most sensitive: Public, Internal, Confidential and Restricted.",
      "Every other project is: the level for any project not in the list below. Internal by default.",
      "Projects, one to a line: the folder name, a colon, and the level. For example: payroll: confidential.",
      "Carrying a chat on with another model is refused when that model's card does not allow the project's level. The cards are under Other AI providers, in Where your words go. A model with no card, or one whose card was not checked recently, may be handed internal content at most.",
      "Changes apply straight away.",
    ],
  },
  "sessions|Licences": {
    summary:
      "Which software licences a new dependency may have without asking you.",
    body: [
      "When a session adds a dependency the project does not use yet, Codehouse reads its licence from this computer: the project's packages, and the NuGet, Cargo and Python folders. Nothing is looked up online.",
      "Licences allowed without asking, one to a line: SPDX names, such as MIT or Apache-2.0. A line such as npm:left-pad accepts that one package whatever its licence. Empty means the usual permissive list: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD and Unlicense.",
      "A licence that is not on the list comes to you, even in Extreme approval, and so does one Codehouse cannot read.",
      "If your organisation's managed policy sets a list, that list is used instead of this one.",
      "Changes apply straight away.",
    ],
  },
  "sessions|Review capacity": {
    summary:
      "A warning when a session produces more change than you have time to review.",
    body: [
      "Changes shows about how long each change takes to review, from how many files and lines it touches and how risky it is.",
      "Minutes of reviewing you have an hour: empty by default, which means no warning. With a number here, Codehouse warns you when a session makes more than that much reviewing an hour, so you can slow it down or review in parts.",
      "A change applies straight away.",
    ],
  },
  "sessions|Checking claims": {
    summary:
      "An optional second opinion from a model on this computer when Codehouse checks that passing tests were not weakened.",
    body: [
      "When Claude says the work is done, for example that the tests pass, Codehouse runs the check again itself and marks the claim Verified, Contradicted or Unverified.",
      "When the tests passed, Codehouse's rules look for signs the change made them pass by weakening them.",
      "Local model for a second opinion: empty by default, which means the rules only. Name one of the models set up under Other AI providers to have it give a second opinion on what the rules found.",
      "A change applies straight away.",
    ],
    notes: [
      "The model never sees your files, only what the rules found. It can only take Verified away or ask you to look, never mark a claim Verified on its own.",
    ],
  },
  "sessions|Evidence": {
    summary:
      "How long Codehouse keeps the evidence pack it makes for each change.",
    body: [
      "An evidence pack gathers what shows a change was done properly: the decisions and approvals, the commands run and how they ended, the checked claims, the dependency changes and what the local analysis found. Each item is tied to the audit log.",
      "Keep each change's evidence pack for this many days: 90 by default, from 1 to 3650.",
      "Packs older than this are removed when Codehouse starts.",
    ],
    notes: [
      "Packs stay on this computer and are redacted before they are written.",
    ],
  },
  "sessions|Memory": {
    summary:
      "Stops Codehouse starting new work when this computer is close to running out of memory.",
    body: [
      "Windows promises memory to programs, and the total it has promised is called the commit charge. When it passes what memory and the page file can hold, programs fail.",
      "Start nothing new when this computer's memory is committed past: 85% by default and recommended, or 75%, 80%, 90% or 95%, or Never: start whatever is asked.",
      "Above this point Codehouse starts no new session, chat or page look, and says why. It offers to suspend sessions you are not using: a suspended session stays in the list and Start again brings it back on the same conversation when memory allows.",
      "Sessions already open carry on, and sessions coming back after a restart are not refused. A change applies straight away.",
    ],
    notes: [
      "Never can let new sessions start when Windows is already short of memory, and then any program may fail.",
    ],
  },
  "sessions|Plan limit": {
    summary:
      "Pauses sessions a little before your plan's 5-hour usage limit, so work is not cut off part way through a turn.",
    body: [
      "Pause every session when the 5-hour limit reaches: 95% by default and recommended, or 80%, 85%, 90% or 99%, or Never: run to the limit. Codehouse looks at the limit about once a minute while a session is open.",
      "Start paused sessions again by themselves when the limit resets: on by default. A session that was working carries on where it stopped. In Extreme approval its turn and spending limits still apply. Off, each paused session waits for you to press Start now.",
      "Plan usage, the ring under each prompt box, shows where you are. Changes apply straight away.",
    ],
    notes: [
      "At Never or 99%, Claude stops the work itself at the limit, part way through a turn. If your plan has extra usage switched on, work past the limit is charged as extra usage instead, which can cost a lot with several sessions running.",
    ],
  },
  "phone|Fewer interruptions": {
    summary:
      "Gathers the notices that can wait into one summary, so your phone is not interrupted for each one.",
    body: [
      "Send the notices that can wait: Each at once by default, or together every 15 minutes, every 30 minutes or every hour.",
      "The notices that can wait are a session that finished, the daily digest and notes from Claude. With one of the Together choices, they come as one summary at that interval.",
      "A change applies straight away.",
    ],
    notes: [
      "Requests that need your decision, and errors, always come at once.",
    ],
  },
  "phone|Daily digest": {
    summary: "A short summary of the last 24 hours, sent to your phone once a day.",
    body: [
      "Send a short summary of the last 24 hours to the phone each day: on by default. The summary says how many calls went through by themselves and how many were blocked, how many asked you and how you answered, which rules asked most, and what was spent.",
      "Send it after: 08:00 by default, in local time. If the computer is asleep then, it is sent at the next check, and never twice in a day.",
      "It only goes if a phone is paired. A change applies straight away.",
    ],
  },
  "privacy|Redaction list": {
    summary:
      "Words Codehouse hides before anything is saved or sent, such as client names and internal host names.",
    body: [
      "Words to hide: one to a line. Empty by default. Each is replaced before anything is saved or sent: in the audit log, in what goes to the phone and push channels, and in what Codehouse passes on for you, such as the text of a page a session looks at, the While you were away summary, chats imported from claude.ai and words sent through your organisation's gateway.",
      "The box saves when you leave it, and the list applies straight away to what is saved or sent from then on. What was saved before is not changed.",
    ],
    notes: [
      "Pictures cannot be redacted. Browser tools says so too.",
      "Codehouse also takes out secrets by itself wherever this list applies, such as tokens, keys and passwords it recognises. This list is for your own words, such as names it cannot know are private: a word that is not on the list and is not a recognised secret is not hidden.",
    ],
  },
  "sessions|Other AI providers": {
    summary:
      "Lets you chat with models other than Claude, either on this computer or through your organisation's gateway, and records where each provider sends your words.",
    body: [
      "Offer these models in Start a chat (preview): off by default. On, the models you allow are offered when you start a chat.",
      "Runtime: Ollama, an OpenAI-compatible server (such as llama.cpp or LM Studio), or your organisation's gateway for hosted models (such as LiteLLM or an Azure API Management gateway). IT installs the runtime; Codehouse never downloads one. Address on this computer: where it listens, http://127.0.0.1:11434 for Ollama. It must listen on this computer only, and Ollama must be 0.17.1 or newer.",
      "For a gateway, It forwards to names the provider behind it, such as Azure OpenAI, and What that provider keeps says Nothing (zero data retention), Up to 30 days or Not known. The chat then says where your words go.",
      "Models you allow, one a line: only these are offered, up to 20. For Ollama you may add a model's sha256 digest after its name, so a changed model is left out. Save and check saves and checks the runtime, then says Ready with the models it found, or Not ready and why.",
      "Where your words go: a card for Claude, one for models on this computer or your gateway, and any for one model by its id. Each records what the provider keeps and for how long, whether it trains on your words, where it processes them, whether there is a zero data retention agreement, when and where you checked, and the most sensitive content it may be handed (see Data classification). Codehouse cannot find these out itself. Once a card is recorded, nothing is sent to its model when the card was checked longer ago than you allow (180 days by default) or has no date. Each save is recorded in the audit log.",
    ],
    notes: [
      "Chats on these models are in Plan mode with read-only tools, and every tool call goes to your rules, as Claude's do.",
      "Codehouse sends no key, token or password to a runtime or a gateway, ever. A gateway holds the provider's credentials itself.",
      "With a model on this computer nothing goes to another company. Through a gateway your words leave this computer, with your redaction list applied first.",
    ],
  },
  "sessions|Checkpoints": {
    summary:
      "When Codehouse saves an undo point of a project's files, so you can go back from Changes.",
    body: [
      "Take a checkpoint before anything that waits for your decision: on by default. Codehouse saves the project's files before a request comes to you, and also before any shell command that would delete files or throw work away, however it is allowed.",
      "Take a checkpoint before the first edit after a quiet spell: on by default. When a session starts editing again after a minute or more without an edit, Codehouse saves the files first.",
      "Checkpoints appear in Changes, where you can see what changed since one and undo it. A folder that is not in git gets a store of Codehouse's own, so nothing is written into the folder.",
      "These settings take effect when Codehouse restarts. Settings offers Restart now.",
    ],
    notes: [
      "Files your rules treat as secrets are never copied into a checkpoint.",
      "Turning these off means fewer points to go back to if a session changes something you did not want.",
    ],
  },
  "updates|Updates": {
    summary:
      "The version of Codehouse you have, how it looks for new versions, and going back to the version before.",
    body: [
      "The top of the section says which version this is and whether a newer one is available, with its notes. Check now looks straight away. Update installs the newer version; Codehouse closes and opens again by itself.",
      "Look for a new version: every 30 minutes by default, or every 15 minutes, every hour, every 4 hours, once a day, or Never (check by hand).",
      "Download a new version as soon as it is found: on by default, so Update is quick. Nothing changes until you choose Update.",
      "Skipped versions lists any version you chose to skip, with Offer it again. When the version before this one is kept beside it, Go back switches to it after you confirm, and the current version is then skipped.",
      "GitHub token: only needed while the Codehouse repository is private. Use a fine-grained token with read access to the repository's contents. Save token keeps it, and Remove token deletes it.",
    ],
    notes: [
      "Every update is checked against Codehouse's release signature before anything is used.",
      "The token is kept encrypted for your Windows account and is only ever sent to GitHub's API.",
    ],
  },
  "changelog|Changelog": {
    summary: "What was new in each release of Codehouse.",
    body: [
      "Version: choose a release by its number and release date to read its notes. The version you have is marked (this one) and shows first.",
      "The changelog is read from GitHub, like an update. When GitHub cannot be reached, the copy last read is shown, with the date it was read. Read it again fetches it fresh.",
    ],
  },
  "account|Profile": {
    summary: "Who you are to Claude: what it should call you and what your work is.",
    body: [
      "What should Claude call you?: up to 60 characters. What best describes your work?: up to 120 characters, for example chief architect, consultant or data engineer. Both are empty by default.",
      "Both are told to every session at its start, so Claude can address you and pitch its answers to your work. Each box saves when you leave it, and applies to sessions started from now on.",
    ],
  },
  "general|Appearance": {
    summary: "How Codehouse looks: the theme, how conversations show, code text and movement.",
    body: [
      "Theme: Follow Windows, Codehouse light or Codehouse dark. Following Windows changes with it while Codehouse runs.",
      "Transcript text size: Small, Medium (the default), Large or Larger. Transcript width: Narrow (the default) or Wide. Default transcript view: Summary keeps what you and Claude say, Normal (the default) is in between, and Verbose opens every tool call and Claude's thinking. These set how a conversation opens; each pane's own menu still changes it.",
      "Fewer things at once: As usual by default. Chunked plans shows three steps at a time. Calm turns movement off. Fewer panels hides the side panels. Single-task focus keeps to one session, with no session list or side panels, plans in chunks and no movement.",
      "Motion: Follow Windows by default, or Reduce, which turns off movement and animation whatever Windows says.",
      "Code font: a monospace font installed on this computer, for code, files, diffs and the terminal. Empty uses Cascadia Mono. Code font size: Default, or 11 to 16 pixels, for code blocks, open files, diffs and command output.",
    ],
    notes: [
      "These choices are kept in this window and apply straight away. They are never sent anywhere.",
    ],
  },
  "usage|Your usage limits": {
    summary: "Your Claude plan's usage limits, as the ring beside the prompt box shows them.",
    body: [
      "Each limit shows how much of it is used and when it resets. If your plan has extra usage, it shows how much of it is spent against its limit.",
      "The limits appear once a session is open on this account. Refresh reads them again, and Open the Usage page shows more about your usage.",
      "To pause sessions before the 5-hour limit, see Plan limit under Sessions.",
    ],
  },
  "capabilities|Memory": {
    summary: "Facts and preferences your chats remember, for every chat or for one project.",
    body: [
      "A chat remembers what you ask it to keep, either for every chat or for one project only.",
      "View and manage memory opens the Memory page, where you can see, change and forget each one.",
    ],
    notes: [
      "Memory that came with chats imported from claude.ai is not used until you accept it, under Chats from claude.ai.",
    ],
  },
  "capabilities|Artifacts": {
    summary: "What a chat can show beside the conversation.",
    body: [
      "A chat can show a page, a picture or a small tool beside the conversation. Nothing here needs setting.",
    ],
    notes: [
      "An artifact runs in a sandbox with no network and no access to this computer, and is labelled AI-generated.",
    ],
  },
  "system|Keep the computer awake": {
    summary: "Stops Windows going to sleep while a session is working.",
    body: [
      "Keep the computer awake while a session works: on by default. While any session is working or waiting for you, Codehouse asks Windows not to sleep, so a long build is not cut off.",
      "The display can still turn off, and closing the lid still puts the computer to sleep. It works in the Codehouse window only, not in a browser. A change applies straight away.",
    ],
    notes: [
      "On battery, keeping the computer awake uses more power.",
    ],
  },
  "system|Start and run": {
    summary: "How Codehouse keeps running when its window is closed.",
    body: [
      "Codehouse keeps running in the system tray when you close its window, so decisions can still reach you on the desktop and your phone. Quit Codehouse is in the tray menu.",
      "Whether Codehouse starts when you sign in to Windows is chosen in the installer.",
    ],
    notes: [
      "After you quit, no session runs and no request can reach you until you open Codehouse again.",
    ],
  },
  "developer|Local MCP servers": {
    summary: "Why sessions use only Codehouse's own MCP server.",
    body: [
      "This computer's IT policy stops MCP servers that run as programs of their own from loading into a session. So Codehouse uses only servers that run inside the session, which means its own Companion.",
      "A session that finds another MCP server stops before it runs anything. There is nothing to set here.",
    ],
  },
  "skills|Skills": {
    summary: "Skills are instructions Claude can use by name.",
    body: [
      "You can make a skill from a saved prompt in a session's project, or use the skills your projects and plugins bring.",
      "Open Prompts goes to the Prompts page, where you manage them.",
    ],
    notes: [
      "A session that tries to change a project's skills asks you first, even in Extreme approval.",
    ],
  },
  "connectors|Connectors": {
    summary: "Connectors your organisation set up in Claude, and how sessions use them.",
    body: [
      "Connectors your organisation set up in Claude show in a session under +, in Connectors. There is nothing to set here.",
    ],
    notes: [
      "Each call to a connector goes to your rules like any other tool call.",
    ],
  },
  "plugins|Plugins": {
    summary: "Plugins add to what your sessions can do. You find and add them in the Marketplace.",
    body: [
      "Open the Marketplace to add plugins from the marketplaces known on this computer, see what each one holds, and check whether one helps before you rely on it.",
    ],
    notes: [
      "The Marketplace refuses plugins that bring their own permission hooks or MCP servers that run as separate programs, so a plugin cannot get around your rules.",
    ],
  },
  "general|Setup": {
    summary: "Runs the first-launch setup wizard again.",
    body: [
      "Run the setup wizard again takes you through the steps you saw when Codehouse was new: sign in to Claude, check your organisation, pair a phone if you want to, and choose a theme.",
      "Where a step is already done, the wizard says so, for example that your organisation matches. Pairing a phone is optional and can also be done later from Devices.",
    ],
  },
  "system|Quick prompt": {
    summary: "A keyboard shortcut that opens a small prompt window from any program.",
    body: [
      "The quick prompt is a small window over whatever you are doing. From it you can start a chat, or message the coding session you started last. Esc puts it away and gives the focus back. It is in the tray menu too.",
      "Shortcut: Ctrl+Alt+Space by default. Type another and choose Use this shortcut. If another program already uses it, the shortcut does not change and three free ones are offered. No shortcut turns it off; the quick prompt stays in the tray menu.",
      "It works in the Codehouse window only, not in a browser.",
    ],
  },
  "developer|Telemetry": {
    summary:
      "Sends a record of each decision to your own tools, in OpenTelemetry format, for dashboards of your own.",
    body: [
      "Write each decision to a trace file in the data folder (OpenTelemetry): off by default.",
      "Or send them to a collector on this computer: empty by default. An address on this computer only, such as http://127.0.0.1:4318/v1/traces. You can use the file, the collector or both. The box saves when you leave it.",
      "Each decision says the tool, what was decided, the rule, the risk, who decided and how long it took. Changes apply straight away.",
    ],
    notes: [
      "A record never holds a prompt, a command, a path, a file name or a project name.",
      "An address that is not on this computer is refused, so nothing goes off the computer from here.",
    ],
  },
  "general|Screen reader": {
    summary: "Shows each conversation in a way a screen reader can read in full.",
    body: [
      "Show each conversation as one plain list, for a screen reader: off by default. Normally only the messages on screen are drawn, which keeps long conversations quick but hides the rest from a screen reader.",
      "On, every message is there, in order, so you can move through all of it and find text. Very long conversations may scroll more slowly. A change applies straight away, in this window.",
    ],
  },
  "general|Voice typing": {
    summary: "A microphone button beside the prompt box that starts Windows voice typing.",
    body: [
      "Show a microphone beside the prompt box: off by default. The button starts Windows voice typing in the prompt box, the same as Win+H, and Windows types what you say for you to read before you send it.",
      "It is part of the Codehouse window, so there is no button in a browser. Win+H still works in any text box.",
    ],
    notes: [
      "Windows may send your voice to Microsoft to be recognised. Check that your organisation allows it before you switch this on.",
      "Codehouse itself never hears or keeps any audio.",
    ],
  },
  "system|Temporary files": {
    summary: "Temporary files Codehouse and its checks leave behind, and a way to clear them now.",
    body: [
      "When a run is cut off, Codehouse and its checks can leave temporary files in the Windows temp folder. This section shows how many there are and how much space they use.",
      "Codehouse clears those an hour old or more when it starts and once a day, and asks every coding session to delete the temporary files it makes. Clear temporary files clears them now; any still in use stay.",
    ],
    notes: [
      "Nothing else in the temp folder is touched.",
    ],
  },
  "privacy|Chats from claude.ai": {
    summary: "Imports your chats, projects and memory from a claude.ai data export, as read-only copies.",
    body: [
      "In claude.ai, open Settings, then Privacy, and choose Export data. claude.ai emails you a link to a zip, which works for 24 hours. Import an export reads that zip and makes read-only copies of your chats, projects and memory on this computer.",
      "After an import it says how many were imported, updated and left as they were, and how many private words were taken out, and anything it could not read.",
      "A project's instructions and memory from the export wait under Waiting for you until you Accept each one, or Turn down a memory, because they would guide later chats.",
      "No Export data in claude.ai? On a Team or Enterprise plan, an owner of the workspace has to turn on Allow members to export their own data, under Organization settings, Data and privacy.",
    ],
    notes: [
      "Your redaction list is applied before anything is kept. Nothing is sent anywhere.",
    ],
  },
  "privacy|Open in Claude": {
    summary: "Where an imported chat opens when you choose to carry it on in claude.ai.",
    body: [
      "Open in: An Edge app window (the default), Your default browser, or The Claude app.",
      "Edge profile: which Edge profile to open it in, Default unless you choose Profile 1 to 5 or Guest Profile.",
      "Let the Claude app open them: off by default. The Claude app's link is not documented by Anthropic, so it stays off unless you turn it on. When the app is not installed, Edge is used instead.",
      "Changes apply straight away.",
    ],
    notes: [
      "You sign in to claude.ai there, in Edge or the Claude app. Codehouse never sees that sign-in and reads nothing back.",
    ],
  },
  "phone|Notifications": {
    summary: "Windows notifications from this browser window when something needs you.",
    body: [
      "Show a browser notification when a decision is waiting: switching it on asks the browser for permission first. This choice applies to this browser only.",
      "Under it you choose which kinds you get, all on by default. Requests that need you: an action, a question or a plan waiting on your decision. Response completions: when a reply that took a while (20 seconds or more) finishes and Codehouse is not in front. Build queue empty: when a session says its build queue is empty.",
      "These are separate from phone notifications, which are set up in Devices.",
    ],
    notes: [
      "A notification never shows the command or file names.",
    ],
  },
  "phone|While you were away": {
    summary: "A short note in plain English of what happened while you were away.",
    body: [
      "Have Claude write what happened in plain English: on by default. When you come back after ten minutes or more, a small Claude model reads what you and Claude said while you were away and writes a few sentences: what was done, what is left and what waits on you.",
      "Off, the card lists what happened instead.",
      "A change applies straight away.",
    ],
    notes: [
      "Your private words are taken out before the model reads anything. It has no tools, and each note is recorded in the audit log.",
      "A chat on a model on this computer is never sent for a note.",
    ],
  },
}
