/**
 * O56: the pull requests a command opened, for Neighbourhood Watch's fleet view: a `gh pr create` that succeeded, and
 * the PR addresses in its output, as the page reads them for the PR button (apps/web/src/lib/prLinks.ts).
 */
const PR_URL = /https:\/\/[A-Za-z0-9.-]+\/[\w.-]+\/[\w.-]+\/pull\/\d+/g

export function pullRequestsOpened(command: unknown, output: unknown): string[] {
  if (typeof command !== "string" || !/\bgh\s+pr\s+create\b/.test(command)) return []
  const text = typeof output === "string" ? output : (() => {
    try {
      return JSON.stringify(output ?? "")
    } catch {
      return ""
    }
  })()
  return [...new Set(text.match(PR_URL) ?? [])].slice(0, 10)
}
