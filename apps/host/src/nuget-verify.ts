/**
 * D-063, package provenance verification, the safe variant (Frontier build, Wave 5). Where dotnet is on this computer,
 * a commit that adds or changes a NuGet package (in packages.lock.json, a project file's PackageReference or a
 * Directory.Packages.props PackageVersion) has each such package's signature checked offline with
 * `dotnet nuget verify --all`, against the copy NuGet restored in its global packages folder. A package that is not
 * signed, whose signature does not verify, or that is not restored here (so cannot be checked) sends the commit to a
 * person. Nothing is downloaded and no credential is in the command's environment.
 *
 * npm provenance attestations need the registry, so they are on the list for IT rather than built (BUILD_REPORT).
 */
import { execFile } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { withoutCredentials } from "./codehouse-action.js"
import { commitAdditions, git, makesCommit, type Git } from "./commit-scan.js"
import { addedLines } from "./sast.js"
import { lockfileChanges } from "./sbom.js"

export const NUGET_RULE = "nuget-unsigned"

export type Verify = (nupkg: string) => Promise<{ ok: boolean; output: string }>

/** dotnet on this computer: on the PATH, or where the installer puts it. */
export function findDotnet(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const exe = process.platform === "win32" ? "dotnet.exe" : "dotnet"
  const dirs = [...(env.PATH ?? env.Path ?? "").split(path.delimiter), ...(env.ProgramFiles ? [path.join(env.ProgramFiles, "dotnet")] : [])]
  for (const d of dirs) {
    if (!d) continue
    const p = path.join(d, exe)
    try {
      if (fs.statSync(p).isFile()) return p
    } catch {
      // not here
    }
  }
  return undefined
}

/** `dotnet nuget verify --all` on one package, offline, with no credential in its environment. */
export function dotnetVerify(dotnet: string): Verify {
  return (nupkg) =>
    new Promise((resolve) =>
      execFile(
        dotnet,
        ["nuget", "verify", "--all", nupkg],
        { windowsHide: true, timeout: 60_000, maxBuffer: 1024 * 1024, env: { ...withoutCredentials(process.env), DOTNET_CLI_TELEMETRY_OPTOUT: "1", DOTNET_NOLOGO: "1" } },
        (e, out, err) => resolve({ ok: !e, output: `${String(out)}${String(err)}`.trim().slice(-600) }),
      ),
    )
}

/** NuGet's global packages folder. */
export function nugetPackagesDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.NUGET_PACKAGES || path.join(env.USERPROFILE || os.homedir(), ".nuget", "packages")
}

const PROJECT_FILE = /\.(cs|fs|vb)proj$|(^|[\\/])Directory\.Packages\.props$/i

/** The packages a project file names with a version: PackageReference and PackageVersion, either form. */
export function projectPackages(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of text.matchAll(/<Package(?:Reference|Version)\b([^>]*?)(\/>|>([\s\S]*?)<\/Package(?:Reference|Version)>)/g)) {
    const attrs = m[1] ?? ""
    const name = /\b(?:Include|Update)\s*=\s*"([^"]+)"/.exec(attrs)?.[1]
    const version = /\bVersion\s*=\s*"([^"]+)"/.exec(attrs)?.[1] ?? /<Version>\s*([^<\s]+)\s*<\/Version>/.exec(m[3] ?? "")?.[1]
    if (name && version) out.set(name, version)
  }
  return out
}

export interface UnsignedPackage {
  name: string
  version: string
  why: string
}

/** The NuGet packages a commit adds or changes. */
export async function nugetAdditions(cwd: string, command: string, run: Git = git): Promise<Array<{ name: string; version: string }>> {
  const { diff, untracked } = await commitAdditions(cwd, command, run)
  const top = (await run(cwd, ["rev-parse", "--show-toplevel"]).catch(() => "")).trim() || cwd
  const files = [
    ...[...addedLines(diff).keys()].map((rel) => ({ rel, abs: path.join(top, rel), fromTop: true })),
    ...untracked.map((rel) => ({ rel, abs: path.join(cwd, rel), fromTop: false })),
  ]
  const out = new Map<string, { name: string; version: string }>()
  for (const f of files) {
    const base = path.basename(f.rel).toLowerCase()
    if (base !== "packages.lock.json" && !PROJECT_FILE.test(f.rel)) continue
    const after = fs.readFileSync(f.abs, "utf8")
    const before = f.fromTop ? await run(top, ["show", `HEAD:${f.rel.replace(/\\/g, "/")}`]).catch(() => "") : ""
    if (base === "packages.lock.json") {
      for (const c of lockfileChanges(f.rel, before, after))
        if (c.kind !== "removed" && c.package.ecosystem === "nuget") out.set(`${c.package.name}@${c.package.version}`, { name: c.package.name, version: c.package.version })
    } else {
      const was = projectPackages(before)
      for (const [name, version] of projectPackages(after)) if (was.get(name) !== version) out.set(`${name}@${version}`, { name, version })
    }
  }
  return [...out.values()]
}

const SKIP_DIRS = new Set(["node_modules", ".git", "bin", "obj", "dist", "coverage", ".venv"])

/** Whether the folder has a .NET project file or a NuGet lockfile within four levels, so a commit is worth reading. */
export function hasNuGetFiles(cwd: string): boolean {
  let seen = 0
  const look = (dir: string, depth: number): boolean => {
    let names: fs.Dirent[]
    try {
      names = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return false
    }
    for (const n of names) {
      if (++seen > 5000) return true // too large to look through: read the commit
      if (n.isFile() && (PROJECT_FILE.test(n.name) || n.name.toLowerCase() === "packages.lock.json")) return true
    }
    if (depth >= 4) return false
    return names.some((n) => n.isDirectory() && !SKIP_DIRS.has(n.name.toLowerCase()) && look(path.join(dir, n.name), depth + 1))
  }
  return look(cwd, 1)
}

/** Checks the signatures of the NuGet packages a commit adds or changes. */
export class NuGetCommitGuard {
  readonly #verify: Verify
  readonly #dir: string
  readonly #run: Git

  constructor(o: { verify: Verify; packagesDir: string; run?: Git }) {
    this.#verify = o.verify
    this.#dir = o.packagesDir
    this.#run = o.run ?? git
  }

  async unsigned(cwd: string, command: string): Promise<UnsignedPackage[]> {
    if (!makesCommit("Bash", { command }) || !hasNuGetFiles(cwd)) return []
    const out: UnsignedPackage[] = []
    for (const p of (await nugetAdditions(cwd, command, this.#run)).slice(0, 30)) {
      // A floating or ranged version cannot be found in the folder by name.
      if (!/^[\w.+-]+$/.test(p.version)) {
        out.push({ ...p, why: "its version is a range, so the package cannot be found to check" })
        continue
      }
      const id = p.name.toLowerCase()
      const version = p.version.toLowerCase()
      const nupkg = path.join(this.#dir, id, version, `${id}.${version}.nupkg`)
      if (!fs.existsSync(nupkg)) {
        out.push({ ...p, why: "it is not restored on this computer, so its signature could not be checked" })
        continue
      }
      const r = await this.#verify(nupkg).catch((e: Error) => ({ ok: false, output: e.message }))
      if (!r.ok) out.push({ ...p, why: /not signed|unsigned|NU3004/i.test(r.output) ? "it is not signed" : "its signature did not verify" })
    }
    return out
  }
}

export const nugetReason = (found: UnsignedPackage[]) =>
  `This commit adds NuGet packages whose signature Codehouse could not confirm: ${found
    .slice(0, 5)
    .map((p) => `${p.name} ${p.version} (${p.why})`)
    .join("; ")}${found.length > 5 ? `, and ${found.length - 5} more` : ""}.`
