# 0036: The deferred-execution guard (E-001, enhancements rank 1)

Status: accepted, 30 Nov 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the two choices
below taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

A session's change can make code run later, outside the Approver: on the next commit (git hooks, Husky), when a shell
enters the folder (direnv's .envrc), when the folder opens (a VS Code task), when a dev container starts, or on the
next npm install (a package's install scripts). The call that wrote it was decided; what it plants never is. The
research cites the Miasma worm (June 2026) and the Cuckoo Attack paper for exactly this. D-060 guarded AI tools'
settings only. `docs/plan/enhancements-50.md` ranks it first.

## Decision

- **The floor refuses, in every mode** (D-060's check, `config-tamper.ts`): any write in a `.git/hooks` folder, by a
  file tool or the shell; `git config` setting or unsetting `core.hooksPath`; and `git -c core.hooksPath=...` for one
  command. An agent almost never needs to, and each runs code on the next commit or push with no rule seeing it.
  Reading `core.hooksPath` is not refused.
- **A new built-in ask, `deferred-execution`, risk 60** (`deferred-exec.ts`): a write to a Husky hook, `.envrc`,
  `.vscode/tasks.json` or a `.devcontainer` file, by a file tool or the shell; a change to a package.json's install-time
  scripts (preinstall, install, postinstall, prepare, publish, pack, version and the like), judged for a Write by
  comparing those scripts before and after (a package.json that cannot be read is not shown to leave them alone); and
  `npm pkg set scripts.<one of them>`. Other scripts, and reading any of these files, are decided as before.
- **Choices taken, for the owner to confirm**: git's hooks are a floor deny rather than an ask (the research asked
  which); the rest ask, which Max approval answers like every rule escalation (owner, 14 Nov), audited.

## Consequences

- Threat model T181. Tests: `packages/policy/test/golden/32-deferred-exec.yaml` (17 cases), and one case in
  `06-windows-paths.yaml` now asks under deferred-execution instead of no-rule (a package.json Write with no readable
  scripts). Nine breaks, all caught.
