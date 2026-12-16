// Types for scripts/test-shards.mjs (C-001, O60), for the tests that import it.
export declare const PER_FILE_BYTES: number
export declare const RESERVE_BYTES: number
export declare const BATCH: number
/** At most this many test files at once, however many cores there are. */
export declare const MAX_WORKERS: number
export declare function workersFor(freeBytes: number, cpus?: number): number
/** O60: the least room in a session's job for one test file at a time. */
export declare const JOB_MIN_MB: number
/** O60: how to run inside a session's job: files to a process, processes at once, or stop with the level needed. */
export declare function jobPlan(h: { limitMb: number; usedMb: number } | undefined): { batch: number; maxWorkers?: number; stop?: string; note?: string }
export declare function listTestFiles(base?: string): string[]
/** O60: how long one process may run before it and all it started are stopped. */
export declare function timeoutMs(env?: NodeJS.ProcessEnv): number
/** A run V8 stopped for want of memory, not a test failure. */
export declare function crashedForMemory(out: string): boolean
export interface ShardResult {
  failed: string[]
  retried: string[]
  passedOnRetry: string[]
  /** O60: files not started because the time budget ran out. */
  notStarted: number
}
export declare function runShards(
  files: string[],
  o?: {
    freemem?: () => number
    log?: (line: string) => void
    /** One file, or a batch of them when `batch` is over one. */
    run?: ((file: string) => Promise<{ ok: boolean; out: string }>) | ((file: string | string[]) => Promise<{ ok: boolean; out: string }>)
    batch?: number
    /** O60: at most this many processes at once (a session's job). */
    maxWorkers?: number
    /** O60: no file starts after this long. */
    budgetMs?: number
    now?: () => number
    /** O60: told of each file that passed, on its first run or its retry. */
    onPassed?: (file: string) => void
    /** How many more tries a run that crashed for want of memory gets (2), and how to wait for memory first. */
    crashTries?: number
    waitForMemory?: () => Promise<void>
  },
): Promise<ShardResult>
