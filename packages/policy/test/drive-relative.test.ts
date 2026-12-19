// Review, 19 Dec: a drive-relative path (C:..\..\Windows\x) is relative to that drive's current folder. It read as a
// path inside the project ("C:.." cleaned to "C"), so a write to C:..\..\Windows\x was judged inside the workspace.
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { PolicyEngine } from "../src/engine.js"
import { loadPolicy } from "../src/loader.js"
import { fromDriveRelative, lexicalResolve, resolvePath } from "../src/paths.js"
import { fwd, makeFixture, SEED_RULES, type Fixture } from "./helpers.js"

let fx: Fixture
beforeAll(() => {
  fx = makeFixture()
})
afterAll(() => fx.dispose())

describe("drive-relative paths", () => {
  it("are read from the session's folder on its own drive, and from the root on another", () => {
    expect(fromDriveRelative("C:../x", "C:\\dev\\proj")).toBe("C:/dev/proj/../x")
    expect(fromDriveRelative("c:x", "C:\\dev\\proj")).toBe("C:/dev/proj/x")
    expect(fromDriveRelative("D:x/y", "C:\\dev\\proj")).toBe("D:/x/y")
    expect(fromDriveRelative("C:/already/absolute", "C:\\dev")).toBe("C:/already/absolute")
    expect(fromDriveRelative("plain/relative", "C:\\dev")).toBe("plain/relative")
  })

  it("resolve to where Windows would put them", () => {
    const cwd = "C:\\dev\\proj"
    expect(lexicalResolve("C:..\\..\\Windows\\x.dll", cwd).key).toBe("c:/windows/x.dll")
    expect(resolvePath("C:..\\..\\Windows\\x.dll", cwd).key).toBe("c:/windows/x.dll")
  })

  it("are judged outside the workspace when they leave it", async () => {
    const policy = loadPolicy({ rulesPath: SEED_RULES, workspaceRootsOverride: [fwd(fx.ws)] })
    const engine = new PolicyEngine({ getPolicy: () => policy })
    const drive = fx.ws.slice(0, 2)
    // One step up from the workspace. Misread, "C:.." cleaned to "C" and the ".." undid it: back inside the workspace.
    const v = await engine.evaluate({ toolName: "Write", input: { file_path: `${drive}..\\escaped.txt`, content: "x" } }, { cwd: fx.ws })
    // Refused as a write outside the workspace, not merely asked about as any write is.
    expect(v).toMatchObject({ outcome: "deny", ruleId: "outside-workspace-write" })
  })
})
