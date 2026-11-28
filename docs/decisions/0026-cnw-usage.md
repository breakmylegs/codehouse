# 0026: Neighbourhood Watch's usage page (O56, fourth feature, first part)

Status: accepted, 28 Nov 2026 (delegated by the owner: "choose the recommended option").

## Context

The owner, 25 Nov: tokens and the API-equivalent cost by computer, project and model over 24 hours, 7 days and 30 days,
from each computer's own usage report; how close each account is to its plan limits; optional budgets that alert, with
stopping work at a budget a separate switch, off by default. `docs/design/cnw-features.md` ranks it fourth, low risk.
It is built before the third (computer care) because what is left of that one makes a computer act (update, safe
mode, the kill switch) and is better built once releases can be gated again, while this one only reads.

## Decision

- **A Usage tab** on CNW: the total for Today, 7 days or 30 days (kept for the tab), then lists by computer, project
  and model, the most first. Each row is a name and its figures, wrapping on a phone, 44 px high.
- **From each computer's own report**: CNW asks each computer the person sees for its `GET /api/usage/report` over
  the range, the report its own Usage page reads, with its own prices applied there (T-128). Nothing is kept on CNW.
- **Totals only**: project and model names and figures, never a session title, a prompt or a command.
- **Every figure is checked as it is read**: a negative, non-numeric or absurd figure adds nothing, and an odd
  project or model name becomes "No project" or "Unknown model".
- **A computer that cannot be asked** (offline, or no answer) is named under the total, not counted as nothing.
- **Days kept before usage was split** by project and model count in the computer's and the grand total, and the page
  says how much is in no project or model.
- **Today** is the day in UTC on CNW; 7 and 30 days end today. A computer files usage by its own local day, so a few
  hours either side of midnight can fall in the next or last day.

- **Plan limits** (added the same day): each computer's `/api/plan-usage`, how close its signed-in account is to
  each limit (the 5-hour window, the weekly ones, extra usage), as its own meter shows. Percentages clamped to 0 to
  100; a computer with none to show is left out; 80% and over stands out.

## Not now

- **Budgets** per computer or project that alert, through the alert kinds of ADR 0025; stopping work at a budget is a
  separate switch, off by default, since it makes a computer act.

## Consequences

- Tests: `apps/cnw/test/usage.test.ts` (the sum by computer, project and model; the range; days before the split; a
  computer not asked; odd figures; the endpoint asking each computer seen for the range); `usage-page.test.ts` (the
  total and each list, a computer not asked named, the range kept for the tab, plan limits). Ten breaks, all caught.
