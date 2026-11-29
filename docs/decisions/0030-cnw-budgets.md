# 0030: Neighbourhood Watch's budgets (O56, feature 4, second part)

Status: accepted, 29 Nov 2026 (delegated by the owner: "keep going and build out all the backlog").

## Context

The owner, 25 Nov: "Optional budgets per computer or project that alert; stopping work at a budget is a separate switch,
off by default." ADR 0026 built the Usage page and plan limits and left budgets.

## Decision

- **A budget** is an amount at API prices, in US dollars (over $0, up to $1,000,000), over today, 7 days or 30 days, for
  every computer, one paired computer, or one project (`apps/cnw/src/budgets.ts`). Fifty at most.
- **It alerts and never stops anything.** Every 15 minutes CNW adds up each computer's usage report for the periods the
  budgets use (as the Usage page does) and, when a budget's spend reaches it, tells the channels and devices that chose
  the new alert kind **Budget reached**, once for that period (kept in budgets.json, so a restart does not tell again).
  A budget for every computer or a project is not held back by a channel's computers; one for a computer is.
- **Who**: anyone who looks sees the budgets on the Usage page; an owner or admin adds and removes them, recorded.
- **Stopping work at a budget is not built.** It would make a computer act, and the design keeps it a separate switch,
  off by default; it waits for the remote-action work (feature 8) and its threat-model entry.

## Consequences

- Tests: `apps/cnw/test/budgets.test.ts` (the budget checked, reached by its own scope and period, told once a period,
  the routes for an owner and not a viewer, a channel told); `usage-page.test.ts` (the list and adding one). Six breaks,
  all caught.
