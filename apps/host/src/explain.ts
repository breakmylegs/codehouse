/**
 * D-020, explain why and what would change (Frontier build, Wave 4). Every decision on a request comes with a
 * deterministic trace of the stages it went through (the floor, the deny rules, the allow and ask rules, Codehouse's own
 * checks, your remembered rules) and what each found, and with the smallest change that would alter the outcome. A floor
 * decision says it cannot be changed: nothing you set reaches the floor.
 */
import type { Verdict } from "@gatehouse/shared"
import { INSTALL_SCRIPTS_RULE, INSTALLER_RULE, LICENCE_NOT_ALLOWED, LICENCE_UNKNOWN, type Policy } from "@gatehouse/policy"
import { INSTRUCTIONS_RULE } from "./instruction-pins.js"
import { EGRESS_RULE, TAINT_RULE } from "./provenance.js"
import { LOCKED_TEST_RULE } from "./test-locks.js"

export interface Explanation {
  trace: Array<{ stage: string; found: string }>
  /** The smallest change that would alter the outcome, or that it cannot be changed. */
  change: string
  changeable: boolean
}

/** Codehouse's own checks, which add to what the rules decided and change only when what they found changes. */
const CHECKS: Record<string, string> = {
  [EGRESS_RULE]: "It would not ask if the call did not carry a value that came from an untrusted page or file.",
  [TAINT_RULE]: "It would not ask if the command had not been copied from something the session read outside the project.",
  [LOCKED_TEST_RULE]: "Unlocking the test (Details, Locked tests) would let the rules decide it.",
  [INSTRUCTIONS_RULE]: "Approving the changed instructions on the desktop would let the rules decide it.",
  [INSTALLER_RULE]: "It asks for every install of software on Windows; installing it yourself is the other way.",
  [INSTALL_SCRIPTS_RULE]: "Running it without scripts (--ignore-scripts) would let the rules decide it.",
  [LICENCE_NOT_ALLOWED]: "Adding the licence, or the package, to Settings, Sessions, Licences would let it through.",
  [LICENCE_UNKNOWN]: "A licence Codehouse can read, on the allowed list, would let it through.",
  "dependency-hallucinated": "A package that exists in the registry the project uses would let it through.",
  "sast-severe": "Removing the Severe finding from the change would let the commit through.",
  "vulnerable-dependency": "Moving off the listed version (or one your snapshot no longer lists) would let the commit through.",
  "test-scope": "It asks only while a task writes a test for a surviving mutant; editing a test file instead would not ask.",
  "tests-first": "Approving the tests (Approve the tests) ends tests-first mode, and then the rules decide it.",
  architecture: "Changing .codehouse/architecture.yml to allow the import, or not adding it, would let it through.",
  "adr-contradiction": "Changing the ADR first, or not adding what it rules out, would let it through.",
  "api-break": "Keeping the export (or not publishing the package) would let it through.",
  "lockfile-edited": "Changing the manifest and letting the package manager write the lockfile would let it through.",
  "dependency-new": "A dependency the project already uses would not ask; adding it yourself is the other way.",
}

const STAGES = ["The floor", "Deny rules", "Allow and ask rules"] as const

export function explain(v: Verdict, policy: Policy | undefined): Explanation {
  const id = v.ruleId
  const has = (list: Array<{ id: string }> | undefined) => (list ?? []).some((r) => r.id === id)
  const rules = policy?.rules
  const section: "floor" | "deny" | "escalate" | "allow" | "remember" | "check" | "none" =
    v.decidedBy === "floor" || has(rules?.floor)
      ? "floor"
      : has(rules?.deny)
        ? "deny"
        : id.startsWith("remember-")
          ? "remember"
          : has(rules?.escalate)
            ? "escalate"
            : has(rules?.allow)
              ? "allow"
              : CHECKS[id] !== undefined
                ? "check"
                : "none"
  const trace: Explanation["trace"] = []
  const segs = v.segments?.length ? v.segments.map((s) => `"${s.text}": ${s.outcome} by ${s.ruleId}`).join("; ") : undefined
  if (section === "floor") {
    trace.push({ stage: STAGES[0], found: `matched ${id}` })
    return { trace, change: "This cannot be changed: the floor blocks it whatever any rule, setting or answer says.", changeable: false }
  }
  trace.push({ stage: STAGES[0], found: "nothing matched" })
  if (section === "deny") {
    trace.push({ stage: STAGES[1], found: `matched ${id}` })
    return { trace, change: `Removing the deny rule ${id} (Approver, Advanced) is the only change that would let it reach the allow rules; it would then be decided there.`, changeable: true }
  }
  trace.push({ stage: STAGES[1], found: "nothing matched" })
  if (section === "remember") {
    trace.push({ stage: "Your remembered rules", found: `matched ${id}` })
    return { trace, change: `Removing the remembered rule ${id} (Approver, Your choices, Learned from you) would make it ask again.`, changeable: true }
  }
  if (section === "allow") {
    trace.push({ stage: STAGES[2], found: segs ?? `allowed by ${id}` })
    return { trace, change: `Switching ${id} off in the Library, or a deny rule for this, would make it ask.`, changeable: true }
  }
  if (section === "escalate") {
    trace.push({ stage: STAGES[2], found: segs ?? `asked by ${id}` })
    return { trace, change: `Switching the ask rule ${id} off in the Library would let the allow rules decide it; or remember your answer for exactly this.`, changeable: true }
  }
  if (section === "check") {
    trace.push({ stage: STAGES[2], found: segs ?? "decided before Codehouse's own checks" })
    trace.push({ stage: "Codehouse's own checks", found: `${id} asked` })
    return { trace, change: CHECKS[id]!, changeable: true }
  }
  trace.push({ stage: STAGES[2], found: segs ?? (v.outcome === "escalate" ? "no rule matched, so it asks" : `decided by ${id}`) })
  if (v.decidedBy === "judge") trace.push({ stage: "The judge", found: `${v.outcome}, for a whitelisted category` })
  return {
    trace,
    change:
      v.outcome === "escalate"
        ? "An allow rule for exactly this command (Remember on the card adds one) would let it through without asking."
        : v.outcome === "allow"
          ? "A deny or ask rule for this would stop it being allowed by itself."
          : "Changing the rule that decided it would change the outcome.",
    changeable: true,
  }
}
