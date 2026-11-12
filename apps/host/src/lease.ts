/**
 * D-023, a scope lease (Frontier build, Wave 4). In Auto and Accept edits, Claude Code approves calls by itself, so an
 * approved plan becomes a lease: the files it names and the folders they are in, and the command families it names
 * (npm, git, dotnet...). A write outside those paths, or a command whose family the plan never named, goes to a person
 * as scope-lease. Without an approved plan there is no lease, and nothing changes. Manual and Plan modes ask anyway.
 */
import path from "node:path"
import { filesIn } from "./requirements.js"

export const LEASE_RULE = "scope-lease"

/** The modes where Claude Code approves calls by itself, and so where the lease holds. */
export const LEASE_MODES: ReadonlySet<string> = new Set(["acceptEdits", "auto"])

export interface Lease {
  /** Project-relative folders (and files) the plan covers, forward slashes, lower case. */
  paths: string[]
  /** Command families the plan names, such as npm or git; empty: commands are not part of the lease. */
  families: string[]
}

const FAMILIES = ["npm", "npx", "pnpm", "yarn", "node", "git", "dotnet", "python", "pip", "pytest", "cargo", "go", "make", "docker", "tsc", "vitest", "jest", "eslint", "prettier", "powershell", "pwsh"]

/** The lease an approved plan gives. */
export function leaseFrom(plan: string): Lease {
  const files = filesIn(plan).map((p) => p.replace(/\\/g, "/").toLowerCase())
  const paths = [...new Set(files.flatMap((f) => [f, path.posix.dirname(f) === "." ? f : path.posix.dirname(f)]))]
  const words = new Set(plan.toLowerCase().match(/[a-z][a-z0-9-]*/g) ?? [])
  return { paths, families: FAMILIES.filter((w) => words.has(w)) }
}

/** Why a call falls outside the lease, or undefined when it is inside it (or the lease does not cover its kind). */
export function outsideLease(lease: Lease, root: string, tool: string, input: Record<string, unknown>): string | undefined {
  if (["Write", "Edit", "MultiEdit", "NotebookEdit"].includes(tool)) {
    if (!lease.paths.length) return undefined
    const abs = String(input.file_path ?? input.notebook_path ?? "")
    const rel = path.relative(root, abs).replace(/\\/g, "/").toLowerCase()
    if (rel.startsWith("..") || path.isAbsolute(rel)) return `${abs} is outside the project, and the plan's lease covers ${lease.paths.slice(0, 5).join(", ")}`
    const inside = lease.paths.some((p) => rel === p || rel.startsWith(`${p}/`))
    return inside ? undefined : `${rel} is not among the files and folders the approved plan names (${lease.paths.slice(0, 5).join(", ")})`
  }
  if ((tool === "Bash" || tool === "PowerShell") && lease.families.length) {
    const cmd = String(input.command ?? "").trim()
    const first = (cmd.split(/[\s;&|]+/)[0] ?? "").toLowerCase().replace(/\.(exe|cmd|ps1)$/, "")
    if (!first || lease.families.includes(first)) return undefined
    return `${first} is not one of the command families the approved plan names (${lease.families.join(", ")})`
  }
  return undefined
}

export const leaseReason = (why: string) =>
  `This is outside the lease the approved plan gives in this mode: ${why}. Approve it, or approve a plan that includes it.`
