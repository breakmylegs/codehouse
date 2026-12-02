# 0055: How much the prompt cache served, and what broke it (E-019, enhancements rank 19)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

A prompt cache that stops holding is the largest hidden cost of a long session, and some causes are under your control:
a model switch, an instruction file edited part way, a pause longer than the cache keeps a prompt. Codehouse read the
cache tokens for the Usage page but said nothing about them per session.

## Decision

- **Kept per session**, in memory, for its last 500 turns: each turn's input, cache read and cache write tokens (from the
  turn's own `usage` in its result, not the session's running totals), its model, when it was sent and when it ended,
  and whether the project's instructions changed since the turn before (D-059's event).
- **The report** (the session's menu, Prompt cache; `GET /api/session/cache`): the share of input read from the cache,
  and each turn after the first that wrote at least 2,000 tokens to the cache and more than it read, with the likely
  cause, in this order: the model changed; the instructions changed; more than five minutes since the turn before
  (Claude Code's default cache lifetime); otherwise "other" (a compaction, or a change in what Claude Code sends first).
- **Cost**: a break's extra cost is its tokens times the cache write rate less the read rate, only where your price
  sheet (Settings, Usage) has the model's cache write rate; the tokens are always shown.
- **Choices taken, for the owner to confirm**: not kept over a restart; the one-hour cache is not told apart (a pause
  past five minutes is named as the cause only when the cache did break).

## Consequences

- Nothing leaves the computer; no invariant is touched. Tests: `apps/host/test/cache-insight.test.ts`,
  `apps/web/test/cache-panel.test.tsx`.
