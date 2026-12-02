/**
 * E-020 (enhancements rank 20, 2 Dec; ADR 0056): a predicted merge conflict (E-051) shown file by file, as three
 * versions: where the two branches last agreed (their merge base), this branch, and the other. Read from git's objects
 * only (`git merge-base`, `git cat-file`): no working tree, index or branch is touched, and nothing is merged.
 * Resolving it is the session's work, asked for by you, so its edits go through the floor and the Approver as usual
 * and nothing is committed by itself.
 */
import { runGit, type Conflict, type RunGit } from "./conflict-check.js"

export interface ThreeWay {
  file: string
  base: string
  ours: string
  theirs: string
  /** Which side lacks the file: it was added on one side, or removed. */
  missing?: Array<"base" | "ours" | "theirs">
}

const MAX_BYTES = 1024 * 1024

/** A file path as merge-tree gives it: relative, inside the repository. */
export function safeFile(f: string): boolean {
  return !!f && f.length <= 400 && !/^[\\/]|^[a-z]:/i.test(f) && !f.split(/[\\/]/).some((s) => s === ".." || s === "") && !/[\0\r\n]/.test(f)
}

async function blob(repo: string, rev: string, file: string, run: RunGit): Promise<string | undefined> {
  const r = await run(repo, ["cat-file", "blob", `${rev}:${file.replace(/\\/g, "/")}`])
  return r.code === 0 ? r.stdout : undefined
}

/** The three versions of one of a conflict's files, or why they cannot be shown. */
export async function threeWay(c: Conflict, file: string, run: RunGit = runGit): Promise<ThreeWay | { error: string }> {
  if (!safeFile(file) || !c.files.includes(file)) return { error: "That file is not one this conflict is in." }
  const ours = `refs/heads/${c.branch}`
  const theirs = `refs/heads/${c.with}`
  const mb = await run(c.repo, ["merge-base", ours, theirs])
  const base = mb.code === 0 ? mb.stdout.trim() : ""
  if (!/^[0-9a-f]{40,64}$/.test(base)) return { error: "Git could not find where the two branches last agreed." }
  const texts = await Promise.all([blob(c.repo, base, file, run), blob(c.repo, ours, file, run), blob(c.repo, theirs, file, run)])
  if (texts.some((t) => (t?.length ?? 0) > MAX_BYTES)) return { error: "That file is larger than 1 MB: look at it in your own merge tool." }
  const names = ["base", "ours", "theirs"] as const
  const missing = names.filter((_, i) => texts[i] === undefined)
  return { file, base: texts[0] ?? "", ours: texts[1] ?? "", theirs: texts[2] ?? "", ...(missing.length ? { missing: [...missing] } : {}) }
}

/** What the session is asked, word for word, when you ask it to resolve the conflict. It goes in the box, not sent. */
export function resolvePrompt(c: Pick<Conflict, "branch" | "with" | "files">): string {
  const files = c.files.slice(0, 20).join(", ")
  return [
    `Your branch ${c.branch} would conflict with ${c.with} in: ${files}${c.files.length > 20 ? ` and ${c.files.length - 20} more` : ""}.`,
    `Merge ${c.with} into ${c.branch} and resolve each conflict, keeping what both sides meant to do; say where you had to choose.`,
    "Then run the project's tests and tell me the result. Do not commit until I say so.",
  ].join(" ")
}
