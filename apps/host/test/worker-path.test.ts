// The Host's workers are found from source and from the built Host in the package, whose sources sit in ../src.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { describe, expect, it } from "vitest"
import { workerScript } from "../src/worker-path.js"

describe("a worker's script", () => {
  it("is beside the code run from source, and in ../src from the built Host", () => {
    const app = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-pkg-"))
    try {
      for (const d of ["src", "dist"]) fs.mkdirSync(path.join(app, d))
      fs.writeFileSync(path.join(app, "src", "history-worker.mjs"), "")
      const fromSrc = pathToFileURL(path.join(app, "src", "account-history.ts")).href
      const fromDist = pathToFileURL(path.join(app, "dist", "main.mjs")).href
      expect(fileURLToPath(workerScript("history-worker.mjs", fromSrc))).toBe(path.join(app, "src", "history-worker.mjs"))
      expect(fileURLToPath(workerScript("history-worker.mjs", fromDist))).toBe(path.join(app, "src", "history-worker.mjs"))
    } finally {
      fs.rmSync(app, { recursive: true, force: true })
    }
  })
})
