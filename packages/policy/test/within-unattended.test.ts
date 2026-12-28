// Owner, 27 Dec (R-278): rules of yours limited to folders (within), and folders where a session no one is watching is
// refused what would ask (unattended.refuse). General: any folder, any user.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, describe, expect, it } from "vitest"
import { stringify as stringifyYaml } from "yaml"
import { PolicyEngine, refusesUnattended } from "../src/engine.js"
import { loadPolicy, PolicyLoadError } from "../src/loader.js"
import { fwd, makeFixture, SEED_RULES } from "./helpers.js"

const here = path.dirname(fileURLToPath(import.meta.url))
const LIBRARY = path.resolve(here, "../../../policy/library")
const fx = makeFixture()
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gh-within-"))
afterAll(() => {
  fx.dispose()
  fs.rmSync(tmp, { recursive: true, force: true })
})

let n = 0
function withUserRules(user: unknown) {
  const file = path.join(tmp, `rules.user.${n++}.yaml`)
  fs.writeFileSync(file, stringifyYaml(user))
  return loadPolicy({ rulesPath: SEED_RULES, workspaceRootsOverride: [fwd(fx.ws)], libraryDir: LIBRARY, userRulesPath: file })
}

const work = () => path.join(fx.ws, "src")
const elsewhere = () => path.join(fx.ws, "docs")

describe("rules of yours limited to folders (within)", () => {
  it("allow and deny only for sessions working in those folders, and leave every other folder as it was", async () => {
    const policy = withUserRules({
      version: 1,
      allow: [{ id: "my-frob", commands: ["frobnicate --headless*"], within: [fwd(work())] }],
      deny: [{ id: "my-no-frob-danger", commands: ["frobnicate --danger*"], within: [fwd(work())] }],
    })
    const engine = new PolicyEngine({ getPolicy: () => policy })
    const run = (command: string, cwd: string) => engine.evaluate({ toolName: "Bash", input: { command } }, { cwd })
    expect(await run("frobnicate --headless --version", work())).toMatchObject({ outcome: "allow", ruleId: "my-frob" })
    expect(await run("frobnicate --danger now", work())).toMatchObject({ outcome: "deny", ruleId: "my-no-frob-danger" })
    // A folder below counts as inside.
    fs.mkdirSync(path.join(work(), "deep"), { recursive: true })
    expect(await run("frobnicate --headless", path.join(work(), "deep"))).toMatchObject({ outcome: "allow", ruleId: "my-frob" })
    // Elsewhere neither rule applies: it asks, as before.
    expect((await run("frobnicate --headless", elsewhere())).outcome).toBe("escalate")
    expect((await run("frobnicate --danger now", elsewhere())).ruleId).not.toBe("my-no-frob-danger")
    // The floor still comes first, inside the folder too.
    expect((await run("cat .env", work())).outcome).toBe("deny")
  })

  it("a built-in ask switched off only in some folders still asks everywhere else, and a deny cannot be", async () => {
    const policy = withUserRules({
      version: 1,
      disabled: [{ id: "git-remote", within: [fwd(work())] }],
      allow: [{ id: "my-push-feature", commands: ["git push origin feature-*"], within: [fwd(work())] }],
    })
    const engine = new PolicyEngine({ getPolicy: () => policy })
    const run = (command: string, cwd: string) => engine.evaluate({ toolName: "Bash", input: { command } }, { cwd })
    expect(await run("git push origin feature-1", work())).toMatchObject({ outcome: "allow", ruleId: "my-push-feature" })
    expect(await run("git push origin feature-1", elsewhere())).toMatchObject({ outcome: "escalate", ruleId: "git-remote" })
    expect(() =>
      withUserRules({ version: 1, disabled: [{ id: "secrets-files", within: [fwd(work())] }] }),
    ).toThrow(/cannot be switched off/)
  })

  it("a full-path glob, negated too, is matched against full paths only, so cd can be kept inside a folder", async () => {
    // R-294: "!<folder>/**" was also matched against paths relative to the project, which it always matched.
    const inside = fwd(work())
    const policy = withUserRules({
      version: 1,
      allow: [{ id: "my-git-status", commands: ["cd *", "git status*"], within: [inside] }],
      deny: [{ id: "my-cd-stays", commands: ["cd *"], pathGlobs: [`!${inside}/**`], within: [inside] }],
    })
    const engine = new PolicyEngine({ getPolicy: () => policy })
    const run = (command: string) => engine.evaluate({ toolName: "Bash", input: { command } }, { cwd: work() })
    fs.mkdirSync(path.join(work(), "sub"), { recursive: true })
    expect(await run(`cd ${fwd(path.join(work(), "sub"))} && git status`)).toMatchObject({ outcome: "allow", ruleId: "my-git-status" })
    expect(await run("cd sub/deeper && git status")).toMatchObject({ outcome: "allow", ruleId: "my-git-status" })
    expect(await run(`cd ${fwd(elsewhere())} && git status`)).toMatchObject({ outcome: "deny", ruleId: "my-cd-stays" })
  })

  it("refuses a folder that is not a full path, rather than guessing", () => {
    expect(() => withUserRules({ version: 1, allow: [{ id: "my-x", commands: ["x*"], within: ["work"] }] })).toThrow(PolicyLoadError)
    expect(() => withUserRules({ version: 1, unattended: { refuse: ["work"] } })).toThrow(/not a full folder path/)
  })
})

describe("unattended sessions refused in folders you name", () => {
  it("says which folders refuse, inside and below them only, and nothing when none are named", () => {
    const policy = withUserRules({ version: 1, unattended: { refuse: [fwd(work())] } })
    expect(refusesUnattended(policy, work())).toBe(true)
    expect(refusesUnattended(policy, path.join(work(), "deep"))).toBe(true)
    expect(refusesUnattended(policy, elsewhere())).toBe(false)
    expect(refusesUnattended(withUserRules({ version: 1 }), work())).toBe(false)
    expect(refusesUnattended(undefined, work())).toBe(false)
  })
})
