// E-061: how a promotion is judged against its environment's gates: to production with a failing gate it is Severe,
// and to production at all it is marked. R-506 (1 Jan 2027) removed the canUseTool and floor-hook holds on it.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import type { GateSources } from "../src/gates.js"
import { judgePromotion, promotionFor, readEnvironments, PROMOTION_GATE_RULE, PRODUCTION_PROMOTION_RULE } from "../src/promotion.js"

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
function project(yaml: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "codeh-promote-"))
  dirs.push(root)
  fs.mkdirSync(path.join(root, ".codehouse"))
  fs.writeFileSync(path.join(root, ".codehouse", "environments.yaml"), yaml)
  return root
}
const YAML = `environments:
  - name: staging
    promote: npm run deploy:staging
    gates: [{ tests: verified }]
  - name: production
    production: true
    promote: npm   run deploy:prod
    gates:
      - tests: verified
      - mutation: 70
  - name: preview
    promote: ./preview.sh
`
const sources = (testsVerified: boolean | undefined, score?: number): GateSources => ({
  testsVerified: async () => testsVerified,
  sealedPass: async () => undefined,
  mutationScore: async () => score,
  readFile: () => undefined,
  dodItems: async () => undefined,
})

describe("environment promotion gate", () => {
  it("escalates a promotion to production with a failing gate as Severe", async () => {
    const envs = readEnvironments(project(YAML)).environments
    const env = promotionFor(envs, "git pull && npm run deploy:prod --force")
    expect(env?.name).toBe("production")
    const v = await judgePromotion(env!, sources(true, 40))
    expect(v).toMatchObject({ ruleId: PROMOTION_GATE_RULE, risk: 90 })
    expect(v!.reason).toMatch(/production/)
    expect(v!.reason).toMatch(/40/)
  })

  it("lets a promotion whose gates pass go to the rules, but still asks for production", async () => {
    const envs = readEnvironments(project(YAML)).environments
    expect(await judgePromotion(promotionFor(envs, "npm run deploy:staging")!, sources(true))).toBeUndefined()
    const prod = await judgePromotion(promotionFor(envs, "npm run deploy:prod")!, sources(true, 80))
    expect(prod).toMatchObject({ ruleId: PRODUCTION_PROMOTION_RULE })
  })

  it("escalates a failing gate below production, and an environment with no gate", async () => {
    const envs = readEnvironments(project(YAML)).environments
    expect(await judgePromotion(promotionFor(envs, "npm run deploy:staging")!, sources(false))).toMatchObject({ ruleId: PROMOTION_GATE_RULE, risk: 70 })
    // No evidence yet fails closed.
    expect(await judgePromotion(promotionFor(envs, "npm run deploy:staging")!, sources(undefined))).toMatchObject({ ruleId: PROMOTION_GATE_RULE })
    expect(await judgePromotion(promotionFor(envs, "./preview.sh")!, sources(true))).toMatchObject({ ruleId: PROMOTION_GATE_RULE, reason: expect.stringMatching(/no gate is set/) })
  })

  it("matches only a part of the command that runs the promote command", () => {
    const envs = readEnvironments(project(YAML)).environments
    expect(promotionFor(envs, "npm run deploy:production")).toBeUndefined()
    expect(promotionFor(envs, "echo done; npm run deploy:staging")?.name).toBe("staging")
    expect(promotionFor(envs, "npm test")).toBeUndefined()
  })

  it("fails closed on a file it cannot read: a promote line in it is a production promotion that cannot pass", async () => {
    const r = readEnvironments(project("environments:\n  - name: production\n    promote: make ship\n    gates: [{ tests: verified\n"))
    expect(r.error).toBeDefined()
    const env = promotionFor(r.environments, "make ship")
    expect(await judgePromotion(env!, sources(true))).toMatchObject({ ruleId: PROMOTION_GATE_RULE, risk: 90 })
  })
})
