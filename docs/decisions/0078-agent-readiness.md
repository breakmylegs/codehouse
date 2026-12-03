# 0078: An agent-readiness score per project (E-042, enhancements rank 42)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Projects set up well need far fewer approvals and get better work, but what "set up well" means was spread across
D-082 (stale instructions), D-007 (locked tests), D-045 (fitness), D-019 (autonomy caps) and the project's own files.

## Decision

- **Ready for agents** on Insights: for a session's project, one score out of 100 with each check, the gaps first,
  biggest first, each with what to do. Instructions for agents, a CLAUDE.md or AGENTS.md (20); those instructions up
  to date, naming nothing the project no longer has (D-082, 10); a test command (20); a linter (10); a type check
  (10); locked tests (D-007, 10); architecture written down, as fitness checks, ADRs or an architecture file (10); an
  autonomy cap (D-019, 10; a cap at Max approval is no cap).
- Found from the project's files: npm scripts (the npm default "no test specified" is not a test command), pytest,
  Go, Cargo, .NET test projects, a Makefile's test target; ESLint, Biome, Ruff, golangci; TypeScript, mypy, Pyright,
  compiled languages.
- **Read only**: it changes nothing and runs nothing. Desktop only (`GET /api/insights/readiness`).
- **Choices taken, for the owner to confirm**: the weights above; "fast tests" (in the enhancement's description) is
  left out, because judging speed would mean running the tests, and the score runs nothing.

## Consequences

- No invariant is touched. Tests: `apps/host/test/agent-readiness.test.ts`, `apps/web/test/agent-readiness.test.tsx`.
