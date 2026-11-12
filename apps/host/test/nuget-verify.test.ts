// D-063: an unsigned NuGet package a commit adds escalates (and one not restored, so not checked); a signed one does
// not; the package is found in the project file or the lockfile, and checked offline in NuGet's own folder.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it, vi } from "vitest"
import { createCanUseTool, type CanUseDeps } from "../src/canuse.js"
import { hasNuGetFiles, NUGET_RULE, NuGetCommitGuard, projectPackages, type Verify } from "../src/nuget-verify.js"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-nuget-"))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const top = path.join(root, "app")
const packages = path.join(root, "packages")
fs.mkdirSync(path.join(top, "src", "Shop"), { recursive: true })
const csproj = (refs: string) => `<Project Sdk="Microsoft.NET.Sdk">\n  <ItemGroup>\n${refs}  </ItemGroup>\n</Project>\n`
const BEFORE = csproj(`    <PackageReference Include="Serilog" Version="3.1.1" />\n`)
const AFTER = csproj(
  `    <PackageReference Include="Serilog" Version="3.1.1" />\n    <PackageReference Include="Left.Pad" Version="1.0.0" />\n    <PackageReference Include="Newtonsoft.Json">\n      <Version>13.0.3</Version>\n    </PackageReference>\n    <PackageReference Include="Ghost" Version="2.0.0" />\n`,
)
fs.writeFileSync(path.join(top, "src", "Shop", "Shop.csproj"), AFTER)
for (const [id, v] of [["left.pad", "1.0.0"], ["newtonsoft.json", "13.0.3"]]) {
  fs.mkdirSync(path.join(packages, id!, v!), { recursive: true })
  fs.writeFileSync(path.join(packages, id!, v!, `${id}.${v}.nupkg`), "PK")
}
const run = vi.fn(async (_cwd: string, args: string[]) => {
  if (args.includes("--show-toplevel")) return top
  if (args.includes("diff")) return "--- a/src/Shop/Shop.csproj\n+++ b/src/Shop/Shop.csproj\n@@ -3 +3,5 @@\n+x\n"
  if (args[0] === "show") return BEFORE
  return ""
})
// Newtonsoft.Json is signed; Left.Pad is not.
const verify: Verify = vi.fn(async (nupkg: string) =>
  nupkg.includes("left.pad") ? { ok: false, output: "error: NU3004: The package is not signed." } : { ok: true, output: "Successfully verified package" },
)

describe("NuGet signature checks (D-063)", () => {
  it("reads the packages of a project file, in either form", () => {
    expect([...projectPackages(AFTER)]).toEqual([
      ["Serilog", "3.1.1"],
      ["Left.Pad", "1.0.0"],
      ["Newtonsoft.Json", "13.0.3"],
      ["Ghost", "2.0.0"],
    ])
    expect(hasNuGetFiles(top)).toBe(true)
    expect(hasNuGetFiles(packages)).toBe(false)
  })

  it("lists the unsigned package and the one it could not check, and not the signed one", async () => {
    const guard = new NuGetCommitGuard({ verify, packagesDir: packages, run })
    expect(await guard.unsigned(top, 'git commit -am "add packages"')).toEqual([
      { name: "Left.Pad", version: "1.0.0", why: "it is not signed" },
      { name: "Ghost", version: "2.0.0", why: "it is not restored on this computer, so its signature could not be checked" },
    ])
    expect(await guard.unsigned(top, "git status")).toEqual([])
  })

  it("sends a commit adding an unsigned package to a person", async () => {
    const request = vi.fn(async () => ({ outcome: "deny", channel: "desktop", waitedMs: 1 }))
    const deps = {
      sessionId: "s1",
      cwd: top,
      project: "shop",
      approver: { evaluate: async () => ({ outcome: "allow", ruleId: "git-local", reason: "ok", risk: 10, decidedBy: "rules", policyHash: "h" }) },
      broker: { request },
      audit: { record: async () => true },
      kill: () => false,
      policy: () => undefined,
      engine: {},
      pwsh: undefined,
      decided: new Set<string>(),
      extreme: () => true,
      notifyAutoApproved: () => undefined,
      log: () => undefined,
      nuget: new NuGetCommitGuard({ verify, packagesDir: packages, run }),
    } as unknown as CanUseDeps
    await createCanUseTool(deps)("Bash", { command: 'git commit -am "add packages"' }, { toolUseID: "t1", signal: new AbortController().signal } as never)
    expect(request).toHaveBeenCalledTimes(1)
    const v = (request.mock.calls[0] as unknown as [{ verdict: { ruleId: string; reason: string } }])[0].verdict
    expect(v.ruleId).toBe(NUGET_RULE)
    expect(v.reason).toContain("Left.Pad 1.0.0 (it is not signed)")
  })
})
