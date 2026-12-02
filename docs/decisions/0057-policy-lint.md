# 0057: Rules that silently do nothing (E-021, enhancements rank 21)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Base rules, packs, signed shared packs, IT's managed rules and Group Policy all add to the same lists, so it is easy to
write a rule that never decides anything. Nothing said so.

## Decision

- **The check** (`packages/policy/src/lint.ts`, `GET /api/policy/lint`), shown at the top of the Policy page's Rules
  tab and run again whenever the live rules change, so after every save. Read only: a fix is made in Edit rules,
  through the normal save and its checks (D-024, D-026).
- **What it reports**, following the engine's order (floor and deny first, then any ask rule, then allow):
  a rule that a stronger list covers never decides anything; one your organisation's or a shared pack's rule covers is
  overridden, and that rule can be changed only where it comes from; one an earlier rule of its own list covers is
  never the one named (an ask rule with a higher risk still is, so it is left alone); an allow rule you wrote that
  matched nothing in the last 90 days of the audit log.
- **Only what is certain**: one rule covers another when every condition it sets the other sets as narrowly or more,
  by equal values. Commands and globs are compared as text, never by meaning, so two rules that overlap only partly are
  not reported. Codehouse's own rules pass the check (tested).
- **Choices taken, for the owner to confirm**: unused deny and ask rules are never listed (one that never fired may be
  guarding against something rare); per-project overlays and remembered choices are not checked yet.

## Consequences

- No invariant is touched. Tests: `packages/policy/test/lint.test.ts`, `apps/web/test/policy-lint.test.tsx`.
