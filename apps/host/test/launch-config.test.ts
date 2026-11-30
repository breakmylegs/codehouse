// .claude/launch.json, read tolerantly: each dev server's name, command and port; nothing runs.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { parseLaunch, readLaunch } from "../src/launch-config.js"

describe("a project's launch.json", () => {
  it("gives each configuration's name, its command and its port, with comments and trailing commas allowed", () => {
    expect(
      parseLaunch(`{
        // the web app
        "version": "0.0.1",
        "configurations": [
          { "name": "web", "runtimeExecutable": "npm", "runtimeArgs": ["run", "dev", "--", "--host", "my box"], "port": 5173, },
          /* a second one */
          { "name": "api", "command": "node server.js http://a//b", "port": 99999 },
        ],
      }`),
    ).toEqual([
      { name: "web", command: 'npm run dev -- --host "my box"', port: 5173 },
      { name: "api", command: "node server.js http://a//b" },
    ])
  })

  it("leaves out what it cannot use: no command, a command over lines, or a file that is not JSON", () => {
    expect(parseLaunch('{ "configurations": [{ "name": "x" }, { "command": "a\\nb" }, 5] }')).toEqual([])
    expect(parseLaunch("not json")).toEqual([])
    expect(parseLaunch('{ "configurations": {} }')).toEqual([])
  })

  it("is read from the session's folder, and is nothing when there is none", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-launch-"))
    try {
      expect(readLaunch(dir)).toEqual([])
      fs.mkdirSync(path.join(dir, ".claude"))
      fs.writeFileSync(path.join(dir, ".claude", "launch.json"), '{ "configurations": [{ "name": "web", "runtimeExecutable": "npm", "runtimeArgs": ["start"] }] }')
      expect(readLaunch(dir)).toEqual([{ name: "web", command: "npm start" }])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
