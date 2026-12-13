import type { PendingItem, Session } from "../core"

export const isStandalone = () => new URLSearchParams(location.search).get("browser") === null
export const isIos = () => true
export const unlock = async (): Promise<Session> => ({
  token: "t",
  expiresAt: Date.now() + 3_600_000,
})

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const verdict = (risk: number, text: string) => ({
  outcome: "escalate",
  ruleId: "destructive-shell-with-a-long-rule-identifier",
  reason:
    "This reason is deliberately long so it has to wrap over several lines on a narrow phone screen and still read clearly.",
  risk,
  segments: [{ text, ruleId: "x", outcome: "escalate" }],
})
const base = (
  i: number,
  kind: string,
  tool: string,
  input: unknown,
  risk: number,
  flag?: string,
) => ({
  relayId: `r${i}`,
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  opened: {
    payloadHash: "h",
    ...(flag === "oversize" ? { oversize: { characters: 48213 } } : {}),
    payload: {
      id: `r${i}`,
      nonce: "n",
      kind,
      toolName: tool,
      input,
      cwd: "C:/Users/alex.morgan/Documents/Very Long Folder Name Very Long Folder Name/proj",
      project: [
        "atlas-migration",
        "Überprüfung-日本語-проект",
        "x",
        "a-very-long-project-name-that-keeps-on-going-and-going-and-going",
      ][i % 4],
      verdict: verdict(risk, "git push --force origin main"),
      createdAt: "",
      expiresAt: "",
    },
  },
})
const items = [
  base(
    0,
    "permission",
    "Bash",
    { command: "git push --force origin main && npm publish --access public" },
    82,
  ),
  base(
    1,
    "permission",
    "Bash",
    {
      command: Array.from({ length: 60 }, (_, i) => `echo "line ${i} ${"x".repeat(40)}"`).join(
        " && ",
      ),
    },
    95,
  ),
  base(2, "permission", "Bash", { shown: "nothing" }, 70, "oversize"),
  base(
    3,
    "question",
    "AskUserQuestion",
    {
      questions: [
        {
          question: "Which environment should I deploy to, and should I tag the release first?",
          options: [
            { label: "Staging", description: "Safe to try" },
            { label: "Production", description: "Needs a tag first" },
          ],
        },
      ],
    },
    0,
  ),
  ...Array.from({ length: 12 }, (_, i) =>
    base(
      i + 4,
      "permission",
      "Bash",
      { command: `npm install package-${i}` },
      [10, 45, 70][i % 3]!,
    ),
  ),
  {
    ...base(99, "permission", "Bash", { command: "ls" }, 5),
    resolved: { at: "x", summary: "Approved on desktop at 14:02" },
  },
]
export const loadPending = async (): Promise<PendingItem[]> => items as unknown as PendingItem[]
export const answer = async (_s: Session, _d: unknown, item: PendingItem, what: unknown) => {
  await sleep(600)
  if (new URLSearchParams(location.search).get("fail"))
    throw new Error("Face ID was cancelled or did not match. Nothing was sent.")
  console.log("answer", item.relayId, JSON.stringify(what))
}
export const kill = async () => void (await sleep(600))
export const enableNotifications = async () => void (await sleep(300))
export const register = async () => ({
  pairingId: "p",
  fingerprint: "481516",
  code: "ABCD2345",
  keys: {} as never,
  info: {} as never,
})
export const awaitConfirmation = () => new Promise<never>(() => undefined)
// The sessions screen (G32), the dead-man timer (D-025) and the audit anchor (D-029b), with long names too.
// A working session gains a step at each fetch, as a busy real one does, so the demo shows scrolling back while it works.
let fetches = 0
const working = () => {
  fetches++
  return Array.from({ length: 11 + fetches }, (_, i) =>
    i % 3 === 2
      ? { who: "tool" as const, text: `Bash: npm test -- search --run ${i}` }
      : { who: "claude" as const, text: `Step ${i + 1}: checking how the catalogue is searched, and what the index covers at this point.` },
  )
}
export const loadSessions = async () => ({
  at: new Date().toISOString(),
  sessions: [
    {
      id: "s1",
      project: "atlas-migration",
      title: "Add the basket, with tests and a migration for the orders table",
      state: "waiting",
      waiting: 2,
      latest: "",
    },
    {
      id: "s2",
      project: "Überprüfung-日本語-проект",
      title: "Speed up search",
      state: "running",
      mode: "acceptEdits",
      waiting: 0,
      latest: "",
      activity: { phase: "running", since: new Date(Date.now() - 12_000).toISOString(), tool: "Bash", target: "npm test -- --runInBand" },
      recent: [
        { who: "you", text: "Speed up search, it takes four seconds on the big catalogue." },
        { who: "claude", text: "I will profile it first, then look at the query plan." },
        { who: "tool", text: "Bash: npm run profile -- search" },
        { who: "claude", text: "The index on products.name is not used because of the lower() call. I will add a functional index." },
        { who: "tool", text: "Edit: db/migrations/0042_search_index.sql" },
        ...working(),
      ],
    },
    { id: "s3", project: "x", state: "idle", waiting: 0, latest: "" },
    {
      id: "s4",
      project: "shop",
      title: "Release notes",
      state: "paused",
      mode: "plan",
      waiting: 0,
      latest: "",
      // A finished run, so the demo shows Claude's last message of a run highlighted.
      recent: [
        { who: "you", text: "Draft the release notes for 2.4 from the merged pull requests." },
        { who: "tool", text: "Bash: gh pr list --state merged --base main" },
        { who: "claude", text: "Twelve pull requests went in since 2.3. Grouping them by area." },
        { who: "tool", text: "Write: docs/release-notes/2.4.md" },
        {
          who: "claude",
          text: "## Release notes 2.4\n\nThe notes are in `docs/release-notes/2.4.md`:\n\n- **3** features\n- **7** fixes\n- **2** security updates\n\n```\nnpx changeset version --snapshot release-2-4 && git tag -a v2.4.0 -m \"Release 2.4: three features, seven fixes\"\n```\n\n| Area | Pull requests | Notes |\n|---|---|---|\n| Search | 4 | functional index on products.name, faster catalogue queries |\n| Basket | 3 | migrations for the orders table |\n\nNothing is published yet.",
        },
      ],
    },
  ],
  templates: [{ id: "t1", name: "Nightly triage" }, { id: "t2", name: "Dependency check" }],
  auditHead: { seq: 48213, hash: "h" },
})
export const sendToSession = async () => void (await sleep(600))
export const startTemplate = async () => void (await sleep(600))
export const signAnchor = async () => void (await sleep(600))
export const stillHere = async () => void (await sleep(600))
export const call = async () => undefined
export const checkHere = async () => void (await sleep(300))
export const deferToDesk = async () => void (await sleep(600))
export const pauseProject = async () => void (await sleep(600))
export const renewNotifications = async () => void (await sleep(300))
/** No earlier view kept: the demo always opens on its live data. */
export const readLastView = async () => undefined
export class RelayError extends Error {}
