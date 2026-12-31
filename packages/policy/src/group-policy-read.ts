/**
 * D-095: Group Policy, read once when Codehouse starts (a policy refresh applies at the next start), from
 * HKLM\Software\Policies\Codehouse with reg.exe (no native code). Tightening only; see registry-policy.ts.
 * REV-035 L2 (QA-006, 31 Dec): here rather than in the Host, so the Approver reads the same policy and its rules match the
 * Host's own engine and its fallback.
 */
import { execFileSync } from "node:child_process"
import { GPO_KEY, parseRegQuery, registryOverlay, type RegistryOverlay } from "./registry-policy.js"

/** The overlay, or undefined when there is no policy key (or this is not Windows). */
export function readGroupPolicy(
  platform: NodeJS.Platform = process.platform,
  run: (key: string) => string = (key) => execFileSync("reg", ["query", key], { encoding: "utf8", windowsHide: true, timeout: 10_000, stdio: ["ignore", "pipe", "ignore"] }),
): RegistryOverlay | undefined {
  if (platform !== "win32") return undefined
  let out: string
  try {
    out = run(GPO_KEY)
  } catch {
    return undefined
  }
  const values = parseRegQuery(out)
  return values.size ? registryOverlay(values) : undefined
}
