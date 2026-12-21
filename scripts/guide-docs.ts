// Writes docs/user-guide.md from the in-app User guide (apps/web/src/help/content.ts), with a picture for each page
// that has one in docs/images, so the guide on GitHub and the guide in Codehouse say the same thing.
// Usage: node node_modules/tsx/dist/cli.mjs scripts/guide-docs.ts   (scripts/screenshots.ts makes the pictures)
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
// Loaded by path: the web app resolves its imports as a bundler does, which the scripts' typecheck does not follow.
const { GUIDE } = (await import(pathToFileURL(path.join(root, "apps/web/src/help/content.ts")).href)) as {
  GUIDE: { id: string; title: string; body: string }[]
}
const images = path.join(root, "docs", "images")

/** The picture for an article, by its id, with the words that say what it shows. */
const PICTURES: Record<string, [file: string, alt: string]> = {
  home: ["home.png", "Home: Chat, Code and Projects"],
  approvals: ["approvals.png", "Needs you: the queue of waiting requests and the one in front in full"],
  sessions: ["sessions.png", "Sessions: start a session or a new project, and every open session"],
  chat: ["chat.png", "Ask about a code session"],
  workspace: ["workspace-one.png", "A session: what Claude did, the request it waits on, its progress and the prompt box"],
  dashboard: ["dashboard.png", "The dashboard: what needs you now"],
  board: ["board.png", "The Board: cards in To do, Running, Review and Done"],
  policy: ["policy.png", "What Claude may do: Careful, Balanced or Hands-off"],
  approver: ["approver.png", "The Approver page"],
  audit: ["audit.png", "The audit log, its chain shown intact"],
  usage: ["usage.png", "Usage: cost, tokens and turns by day, project and model"],
  devices: ["devices.png", "Phone and notifications: ntfy, Slack and the phone app"],
  phone: ["devices.png", "Phone and notifications"],
  doctor: ["doctor.png", "Doctor: each check, and what to do"],
  marketplace: ["marketplace.png", "The Marketplace"],
  mcp: ["mcp.png", "MCP servers you build"],
  prompts: ["prompts.png", "Prompts you use again"],
  memory: ["memory.png", "Memory: what chats remember about you"],
  projects: ["projects.png", "Projects: what a set of chats should know"],
  settings: ["settings.png", "Settings"],
  guide: ["guide.png", "The User guide, with its search"],
}

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9 -]/g, "").trim().replace(/\s+/g, "-")
const parts: string[] = [
  "# Codehouse user guide",
  "",
  "This is the guide that is in Codehouse itself, under **User guide** (press **F1** on any page for its own part). It is made from the same words by `scripts/guide-docs.ts`, so the two always agree. The pictures use sample data.",
  "",
  "## Contents",
  "",
  ...GUIDE.map((a) => `- [${a.title}](#${slug(a.title)})`),
  "",
]
for (const a of GUIDE) {
  parts.push(`## ${a.title}`, "")
  const pic = PICTURES[a.id]
  if (pic && fs.existsSync(path.join(images, pic[0]))) parts.push(`![${pic[1]}](images/${pic[0]})`, "")
  parts.push(a.body.trim(), "")
}
fs.writeFileSync(path.join(root, "docs", "user-guide.md"), parts.join("\n"))
console.log(`[guide-docs] docs/user-guide.md: ${GUIDE.length} articles`)
