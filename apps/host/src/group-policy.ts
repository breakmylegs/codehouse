/**
 * D-095: Group Policy, read once when Codehouse starts (a policy refresh applies at the next start). The reading is in
 * @gatehouse/policy (REV-035 L2), so the Approver reads the same. Shown in Doctor with what was applied and anything
 * ignored.
 */
import { overlayEmpty, type RegistryOverlay } from "@gatehouse/policy"
import type { DoctorCheck } from "./doctor.js"

export { readGroupPolicy } from "@gatehouse/policy"

export function groupPolicyCheck(o: RegistryOverlay | undefined): DoctorCheck {
  if (!o) return { id: "group-policy", label: "Group Policy", state: "ok", detail: "None set for Codehouse on this computer." }
  const applied = [
    o.deny.length ? `${o.deny.length} command(s) refused` : "",
    o.escalate.length ? `${o.escalate.length} command(s) asked about` : "",
    o.removeAllow.length ? `${o.removeAllow.length} allow rule(s) removed` : "",
    o.cap ? `sessions no higher than ${o.cap === "default" ? "Manual" : o.cap === "acceptEdits" ? "Accept edits" : o.cap === "auto" ? "Auto" : "Plan"}` : "",
  ].filter(Boolean)
  const detail = `${applied.length ? `Applied: ${applied.join(", ")}.` : overlayEmpty(o) ? "Nothing that changes a decision." : ""}${o.ignored.length ? ` Ignored: ${o.ignored.join("; ")}.` : ""}`.trim()
  return o.ignored.length
    ? { id: "group-policy", label: "Group Policy", state: "warn", detail, fix: "Group Policy can only make Codehouse stricter. Ask IT to remove the values Codehouse ignores." }
    : { id: "group-policy", label: "Group Policy", state: "ok", detail }
}
