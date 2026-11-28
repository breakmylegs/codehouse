// O56: the pull requests a session opened, for Neighbourhood Watch's fleet view: from a gh pr create that succeeded,
// read from its output; any other command, or no address, none.
import { describe, expect, it } from "vitest"
import { pullRequestsOpened } from "../src/pr-links.js"

describe("pull requests a command opened (O56)", () => {
  it("reads the address from gh pr create's output, once, and nothing from other commands", () => {
    const out = "Creating pull request for feat/csv into main in acme/billing\n\nhttps://github.com/acme/billing/pull/42\n"
    expect(pullRequestsOpened('gh pr create --title "CSV" --body x', out)).toEqual(["https://github.com/acme/billing/pull/42"])
    expect(pullRequestsOpened("gh pr create -f", { stdout: `${out}${out}` })).toEqual(["https://github.com/acme/billing/pull/42"])
    expect(pullRequestsOpened("gh pr view 42", out)).toEqual([])
    expect(pullRequestsOpened("echo gh pr", out)).toEqual([])
    expect(pullRequestsOpened(undefined, out)).toEqual([])
    expect(pullRequestsOpened("gh pr create", "pull request create failed: no commits")).toEqual([])
  })
})
