/**
 * What the Approver loads its rules from. The Host builds the same list for its own engine (bootstrap.ts), which also
 * decides when the Approver cannot (N36's fallback), so the two must decide alike.
 *
 * REV-035 L2 (QA-006, 31 Dec): the Approver left out Group Policy (D-095) and signed shared rule packs with the keys you
 * trust (C-055), so on its normal path a deny from either was missing while the Host's fallback applied it. Both are
 * tightening only, so loading them here can only make the Approver stricter.
 */
import fs from "node:fs"
import path from "node:path"
import type { RegistryOverlay } from "@gatehouse/policy"
import { gatehouseDataDir, loadConfig, managedPolicyDir } from "@gatehouse/shared/node"
import type { ApproverServerOptions } from "./server.js"

export function approverRuleOptions(
  env: NodeJS.ProcessEnv,
  config: ReturnType<typeof loadConfig>,
  defaultRulesPath: string,
  /** Group Policy as read at start (readGroupPolicy), passed in so a test never reads this computer's registry. */
  gpo: RegistryOverlay | undefined,
): ApproverServerOptions["rules"] {
  const rulesPath = env.GATEHOUSE_RULES_PATH ?? config.rulesPath ?? defaultRulesPath
  const rulesDir = path.dirname(rulesPath)
  // The Host makes this folder at its start; made here too, so the policy watches it from the start either way.
  const sharedPacksDir = path.join(gatehouseDataDir(env), "rule-packs")
  fs.mkdirSync(sharedPacksDir, { recursive: true })
  return {
    ...(gpo ? { registryOverlay: gpo } : {}),
    rulesPath,
    overlayDir: env.GATEHOUSE_OVERLAY_DIR ?? path.join(rulesDir, "projects"),
    localPath: env.GATEHOUSE_LOCAL_RULES ?? path.join(rulesDir, "rules.local.yaml"),
    // ADR 0086: the same secret exceptions as the Host, so the two always decide alike.
    secretExceptionsPath: path.join(gatehouseDataDir(env), "secret-exceptions.json"),
    // The same library and rules of yours as the Host, so the two always decide alike.
    libraryDir: env.GATEHOUSE_LIBRARY_DIR ?? path.join(rulesDir, "library"),
    userRulesPath: env.GATEHOUSE_USER_RULES ?? path.join(rulesDir, "rules.user.yaml"),
    // B37: IT's signed policy, the same one the Host checks.
    managedDir: managedPolicyDir(env),
    // C-055: signed shared rule packs, and the keys you trust to sign them (Settings), as the Host loads them.
    sharedPacksDir,
    trustedPackKeys: config.rulePackKeys ?? [],
    ...(config.workspaceRoots ? { workspaceRootsOverride: config.workspaceRoots } : {}),
    ...(config.projectsFolder ? { extraWorkspaceRoots: [config.projectsFolder] } : {}),
  }
}
