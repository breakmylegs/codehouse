# 0023: Releasing Codehouse from a session with no terminal step (O60)

Status: accepted, 27 Nov 2026 (owner).

## Context

The owner, 27 Nov: "fix everything that stops you pushing and releasing Codehouse on your own, so a release never
needs me in a terminal again". What stopped releases in the week before, with the evidence:

1. **The release crashed in its invariant tests.** Four `npm run release` runs in a row stopped in
   `invariants.test.ts` with "Fatal process out of memory: Zone" (exit 2147483651). The same file passed five times run
   any other way: alone, through `test-shards.mjs`, under `tsx`, and under `npm run`.
2. **The update routes file** (`release-channels.local.json`) lives only in `C:\dev\gatehouse`, so every release from a
   worktree needed it copied in and deleted by hand.
3. **The full gate ran past the two hours a background run is given** and was stopped while still in the host tests,
   with nothing recorded and nothing to carry on from. Its output was held back until it ended, so where it had got to
   could not be seen.
4. **Sessions fought over memory.** Another session ran the whole suite (`vitest run --sequence.shuffle`) during a
   release; its bundler (Rolldown) and test workers ran out of memory, and seven files passed only on a retry.
5. **Leftover processes.** A break run that hung left a vitest worker and its headless Edge running. Each crashed
   browser test left a `codeh-phone-*` profile in the temp folder.
6. **Pushes refused** by `secret-in-commit` (O59) and held by a prompt-injection flag (O58).
7. **Also hit**: the browser test's dev server reloading the page partway through, which O55 fixed by finding
   dependencies first; the prohibited-patterns check refusing the browser check, which O55 named as a build check;
   test timeouts too short for git on a busy laptop, given explicit timeouts in O59's tests; and a test run's results
   arriving only when it ends (point 3).

**The job object.** The owner asked to read the session's job cap and live use and confirm it was the cause.

- This session's job is **Low** (`--memory-mb 2048`, flags 0x2220). `claude.exe` is in it.
- **Corrected 28 Nov: the owner's hypothesis was right.** A first check, made from the PowerShell tool, found the
  tool's process outside the job and this ADR first said tools run outside it. That holds for the PowerShell tool
  only, whose processes break away. **Everything the Bash tool starts is inside the session's job**, with its 2 GB
  cap, and the release ran from the Bash tool. Evidence: the job's query from a Bash-started Windows PowerShell shows
  `job memory limit MB: 2048` and a peak of 2228 MB; the release's web build (Rolldown) ran out of memory from the Bash
  tool (exit 3221226505) and built in 2.9 s from the PowerShell tool, on the same tree a minute apart.
- The first headroom check missed the cap for a second reason: Node puts each child it starts in a job of its own
  (libuv's, flags 0x3C00) inside the session's job, and asking "my job" with the null handle answers for that inner
  job, which has no cap. PowerShell 7 goes further and starts outside both. The check now opens the session's job by
  its name (`Local\Codehouse-<id>`, from `GATEHOUSE_JOB`, which the limiter now passes on, or by listing the Codehouse
  jobs in this logon session), keeps every one the process is in, and reports the one with least room, through Windows
  PowerShell. Tested for real in `limits-exe.test.ts` (a run inside a 1 GB job, through Node's own job, reads 1024).
- **A second, separate cause** was V8's optimising WebAssembly compiler (TurboFan) compiling the tree-sitter grammars
  the policy and outline load: a test process's native memory jumped by hundreds of MB and V8 died ("Fatal process out
  of memory: Zone") on a background compile thread. Three crashes in three runs of the invariant tests, three passes
  in three with `--liftoff-only`, which every test process now starts with (`vitest.config.ts`). It also came and went
  with the computer's free memory, so the release waits, saying so, until 2.5 GB is free (up to 20 minutes, then it
  stops with a clear message), and a test process that ran out of memory gets one more try once there is room.

## Decision

- **The release, before anything long:**
  - it takes the heavy-run lock;
  - it reads the job it runs in (`scripts/job-headroom.mjs`, read only, opened for query by name), and with less than
    3 GB free there it stops, naming the level it needs and how to get it;
  - it says how much memory the computer has free.
- **Its tests** run one file at a time with `--max-old-space-size=3072 --max-semi-space-size=4`, as every other run
  here does, each process stopped with everything it started if it hangs.
- **A full gate recorded as complete for exactly the commit** is accepted in place of those tests.
- **A release needs Medium (4 GB) or more** when it runs inside a session's job. Low (2 GB) is not enough.
- **Raising the level through an approval card** (built 28 Nov). The Companion's `raise_resources` tool (level
  medium, higher or high, and why) asks you on an approval card: rule `resource-raise`, risk 30. Allowed, the Host
  raises the session's job at once (only upwards) and records `resources_raised`. It goes back to where it was when
  the session calls `restore_resources` (rule `resource-restore`, allowed, since it only lowers) or as the turn ends,
  whichever is first, recorded as `resources_restored`. A level you choose on the session's Details meanwhile is kept
  and nothing is put back over it. The job is never left or got round: the release runs inside it, at the level you
  allowed.
  - Extreme approval answers the card, as it answers every rule escalation (owner, 14 Nov), audited. Not added to
    `EXTREME_ASKS`: the card gives a session more of the computer, not more permission, and it lasts one turn. Listed
    for the owner to confirm.
- **The routes file** is found in this checkout, then in the main worktree (`git rev-parse --git-common-dir`), then
  beside the release key (`scripts/release-routes.ts`, used by the release and `update-route-e2e.ts`). It stays
  git-ignored and is never committed.
- **The gate is resumable.** On a clean tree, everything that passes (each type-check, the lint, each test file) is
  recorded for that exact commit (`scripts/gate-record.mjs`, in Gatehouse's data folder). A rerun carries on from
  there. `--budget-minutes <n>` stops the tests cleanly after n minutes (exit 3: run again). The tests' progress is
  shown as it goes.
- **One heavy run at a time** (`scripts/heavy-lock.mjs`): the full gate, a release, and any vitest run of the whole
  suite or with the browser checks (`scripts/vitest-heavy-lock.mjs`, vitest's global setup) take a lock across the
  computer.
  - Another waits its turn, saying who has the lock and since when.
  - What a holder starts inherits it.
  - A lock whose process is gone, or that is over six hours old, is taken over.
- **Leftovers** (`scripts/leftovers.mjs`): a test process that runs past its time (30 minutes, or 20 in a release) is
  stopped with everything it started. When a test run ends, our headless browsers whose run is gone are stopped, and
  profiles nothing uses are removed. Another run's browser is left alone.

## Consequences

- A release from a session needs no copying, waits rather than collides, and can rest on a gate that finished over
  several runs.
- Nothing about what a release checks was weakened: the same invariant tests run, or the full gate that includes
  them, for the same commit.
- Tests: `apps/host/test/release-self.test.ts`:
  - the lock: held, waited for with a message, inherited, and taken over when stale;
  - the gate record;
  - the time budget, and retries recorded;
  - the sweep, ours and orphaned only;
  - the headroom message naming the level;
  - the routes file found from a worktree.
- `apps/host/test/limits-exe.test.ts`: the job's cap read from inside it, through Node's own job.
- `apps/host/test/resources.test.ts`: raise only upwards, recorded, put back when asked and as the turn ends, and a
  level you chose kept. `packages/policy/test/golden/07-mcp-unknown.yaml`: the two rules.
