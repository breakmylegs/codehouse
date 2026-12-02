/**
 * E-024 (enhancements rank 24, 2 Dec; ADR 0060): a worktree's branch kept up to date with the branch it came from.
 * Long-running parallel branches drift and then conflict, and small rebases are cheap. When a session's worktree is
 * clean and its base has moved on, Codehouse says so at the end of a turn; Bring it up to date (the session's menu,
 * Merge conflicts) rebases it, runs the project's tests, and puts it back where it was if they fail.
 *
 *  - Never with work that is not committed: a worktree with any change in it is left alone.
 *  - Each git command and the tests run as Codehouse actions (codehouse-action.ts): judged by your rules as the same
 *    command from the session would be, on the card when they ask, without credentials, recorded with their outcome.
 *  - Only when you ask: nothing is rebased by itself.
 */
import { runGit, type RunGit } from "./conflict-check.js"
import type { ActionRequest, ActionResult } from "./codehouse-action.js"

export interface BranchState {
  branch: string
  base: string
  /** Commits on the base the branch does not have, and the branch's own. */
  behind: number
  ahead: number
  clean: boolean
}

export type RefreshOutcome = "rebased" | "current" | "dirty" | "refused" | "rebase-failed" | "tests-failed"

/** A branch name safe to put in a command: no option, no space, no shell character. */
export const safeBranch = (b: string) => /^[A-Za-z0-9._/-]{1,200}$/.test(b) && !b.startsWith("-") && !b.includes("..")

/** How far a worktree's branch is from its base, and whether it has uncommitted work; undefined when git cannot say. */
export async function branchState(worktree: string, base: string, run: RunGit = runGit): Promise<BranchState | undefined> {
  if (!safeBranch(base)) return undefined
  const branch = (await run(worktree, ["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim()
  const counts = await run(worktree, ["rev-list", "--left-right", "--count", `refs/heads/${base}...HEAD`])
  const m = /^(\d+)\s+(\d+)/.exec(counts.stdout.trim())
  if (counts.code !== 0 || !m || !branch || branch === "HEAD") return undefined
  const status = await run(worktree, ["status", "--porcelain", "--untracked-files=normal"])
  return { branch, base, behind: Number(m[1]), ahead: Number(m[2]), clean: status.code === 0 && status.stdout.trim() === "" }
}

/** The line a session is told at the end of a turn, when its clean branch is behind. */
export function behindLine(s: BranchState): string {
  return `This worktree's branch ${s.branch} is ${s.behind} ${s.behind === 1 ? "commit" : "commits"} behind ${s.base}. Bring it up to date from Merge conflicts in the session's menu.`
}

/** Rebases the worktree onto its base, runs the tests, and puts it back if they fail. */
export async function refreshBranch(o: {
  worktree: string
  base: string
  sessionId: string
  project: string
  level: ActionRequest["level"]
  /** The project's test command, if it has one. */
  tests?: string
  act: (r: ActionRequest) => Promise<ActionResult>
  run?: RunGit
}): Promise<{ outcome: RefreshOutcome; detail: string }> {
  const run = o.run ?? runGit
  const s = await branchState(o.worktree, o.base, run)
  if (!s) return { outcome: "refused", detail: "Git could not say how this branch stands against its base." }
  if (!s.clean) return { outcome: "dirty", detail: "The worktree has work that is not committed, so it was left as it is." }
  if (!s.behind) return { outcome: "current", detail: `${s.branch} already has everything on ${s.base}.` }
  const before = (await run(o.worktree, ["rev-parse", "HEAD"])).stdout.trim()
  if (!/^[0-9a-f]{40,64}$/.test(before)) return { outcome: "refused", detail: "Git could not say where the branch is now." }
  const act = (command: string, why: string) =>
    o.act({ sessionId: o.sessionId, cwd: o.worktree, project: o.project, command, why, level: o.level, timeoutMs: 15 * 60_000 })
  const rebase = await act(`git rebase ${o.base}`, `bringing ${s.branch} up to date with ${s.base}`)
  if (!rebase.ran) return { outcome: "refused", detail: `The rebase was not run: ${rebase.refused ?? "refused"}.` }
  if (rebase.exitCode !== 0) {
    await act("git rebase --abort", `putting ${s.branch} back after a rebase that stopped`)
    return { outcome: "rebase-failed", detail: `The rebase onto ${s.base} stopped (most likely a conflict), so it was undone. Ask the session to resolve it from Merge conflicts.` }
  }
  if (o.tests) {
    const t = await act(o.tests, `checking ${s.branch} after bringing it up to date`)
    if (!t.ran || t.exitCode !== 0) {
      const back = await act(`git reset --hard ${before}`, `putting ${s.branch} back where it was, as its tests failed after the rebase`)
      const undone = back.ran && back.exitCode === 0
      return {
        outcome: "tests-failed",
        detail: `${t.ran ? `The tests (${o.tests}) failed after the rebase` : `The tests were not run (${t.refused ?? "refused"})`}, so ${undone ? `${s.branch} was put back where it was` : `putting it back did not work: it is at the rebased commits, and was at ${before.slice(0, 12)}`}.`,
      }
    }
  }
  return { outcome: "rebased", detail: `${s.branch} now has the ${s.behind} new ${s.behind === 1 ? "commit" : "commits"} from ${s.base}${o.tests ? `, and ${o.tests} passes` : " (the project has no test command)"}.` }
}
