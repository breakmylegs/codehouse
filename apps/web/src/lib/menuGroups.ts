import type { MenuItem } from "../components/Menu"

/**
 * Persona round, 20 Dec: a session's menu had about 90 actions in one list, so finding one meant reading them all.
 * The tools part of it is put under headings by what each is for. An action not named here goes under More, so a new
 * one is never lost; each keeps its own words and what it does.
 */
export const SESSION_MENU_GROUPS: Array<{ heading: string; starts: string[] }> = [
  {
    heading: "This session",
    starts: ["Tell me when", "Follow the agent", "Hide this session while sharing", "Show this session while sharing"],
  },
  {
    heading: "Share and export",
    starts: ["Copy conversation", "Export", "Share and publish", "Handover pack", "Ask for a handover note"],
  },
  {
    heading: "Understand the code",
    starts: [
      "Walkthrough", "Codebase tours", "Sequence diagram", "How this repository", "Architecture", "Decisions",
      "Requirements", "Explain the change", "Onboarding path", "Topics to learn", "Start a tutor", "Knowledge pack",
      "Project notes", "Memory and CLAUDE.md",
    ],
  },
  {
    heading: "Tests and debugging",
    starts: [
      "Tests", "Debug", "Reproduce a bug", "Find the bad commit", "Logs", "Traces", "Profile", "Query plans",
      "Test data", "API contract", "Schema changes", "Rehearse migrations", "Plan a migration", "Merge conflicts",
      "Duplicate work", "Check PowerShell", "Environment", "Ports and processes", "Infrastructure checks",
    ],
  },
  {
    heading: "Plan and review",
    starts: [
      "Today's plan", "Work items", "Break down an epic", "Meeting notes", "Definition of done", "Release readiness",
      "Suggest reviewers", "Playbooks", "Workflows", "Team", "Night shift", "Agents", "Background tasks",
    ],
  },
  {
    heading: "Records and costs",
    starts: [
      "Audit trail", "Evidence", "Where it connected", "Effort and billing", "Prompt cache", "Turn timings",
      "Status line", "AI system register", "Third-party notices", "Retention and legal hold", "Policy exceptions",
      "Industry packs",
    ],
  },
]

const groupOf = (label: string): number => {
  // The longest matching start wins, so "Tests first" and "Test data" are not taken by a shorter one by mistake.
  let best = -1
  let len = 0
  SESSION_MENU_GROUPS.forEach((g, i) =>
    g.starts.forEach((s) => {
      if (label.startsWith(s) && s.length > len) {
        best = i
        len = s.length
      }
    }),
  )
  return best
}

/** The given actions under their headings, in the order of the groups and, within one, the order given. */
export function groupMenu(items: MenuItem[]): MenuItem[] {
  const buckets: MenuItem[][] = SESSION_MENU_GROUPS.map(() => [])
  const more: MenuItem[] = []
  for (const it of items) {
    if (it.kind === "separator" || it.kind === "heading") continue
    const g = groupOf(it.label)
    if (g < 0) more.push(it)
    else buckets[g]!.push(it)
  }
  const out: MenuItem[] = []
  buckets.forEach((b, i) => {
    if (!b.length) return
    out.push({ kind: "heading", label: SESSION_MENU_GROUPS[i]!.heading }, ...b)
  })
  if (more.length) out.push({ kind: "heading", label: "More" }, ...more)
  return out
}
