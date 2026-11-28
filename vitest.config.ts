import { defineConfig } from "vitest/config"
import { workspaceAliases } from "./scripts/workspace-aliases.mjs"

export default defineConfig({
  // The workspace packages from their folders, not through the node_modules links (scripts/workspace-aliases.mjs).
  resolve: { alias: workspaceAliases() },
  test: {
    include: ["apps/*/test/**/*.test.{ts,tsx}", "packages/*/test/**/*.test.ts"],
    // Many tests spawn git, pwsh or node. On a machine with real-time scanning they are slow, and
    // running every file at once makes them slower still, so cap the workers and allow generous time.
    setupFiles: ["apps/web/test/setup.ts"],
    // O60: the whole suite, or a run with the browser checks, waits its turn behind another heavy run on this computer.
    globalSetup: ["scripts/vitest-heavy-lock.mjs"],
    // 28 Nov: V8's optimising WebAssembly compiler, compiling the tree-sitter grammars a session's policy and outline
    // load, made a test process's native memory jump by hundreds of megabytes and V8 then died ("Fatal process out of
    // memory: Zone"): three crashes in three runs of the invariant tests, three passes in three with --liftoff-only.
    // V8 reads it only at start, so each test process is started with it.
    execArgv: ["--liftoff-only"],
    testTimeout: 60000,
    hookTimeout: 120000,
    maxWorkers: 4,
    coverage: {
      provider: "v8",
      include: ["packages/policy/src/**/*.ts"],
      // The barrel file has no logic. The replay CLI is a thin wrapper, exercised by a test that runs it.
      exclude: ["packages/policy/src/index.ts", "packages/policy/src/replay-cli.ts"],
      reporter: ["text-summary", "text"],
      thresholds: { lines: 95 },
    },
  },
})
