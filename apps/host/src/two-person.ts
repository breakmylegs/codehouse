/**
 * E-032 (enhancements rank 32, 3 Dec; ADR 0068): the two-person rule, opt-in per project. For a project you name in
 * Settings (Safety, Two-person rule), a Severe permission request is allowed only when both the desktop and your paired
 * phone's passkey allow it, one after the other, within the request's own time. Either alone is not enough, a
 * notification's code never counts, a deny from either is a deny, and waiting out the time is a deny. It only
 * tightens: it never allows anything that would not have been allowed.
 *
 * Max approval answers every request a rule makes by itself (owner, 14 Nov); a project you put under this rule is your
 * choice to have a second confirmation, so here, as with tests you locked (D-007), Max approval leaves it to the two.
 */
export const TWO_PERSON_RISK = 85
export const TWO_PERSON_RULE = "two-person"

export interface TwoPersonSetting {
  projects?: string[]
}

/** The projects under the rule, by name, without case. */
export function twoPersonProjects(s: TwoPersonSetting | undefined): Set<string> {
  return new Set((Array.isArray(s?.projects) ? s.projects : []).filter((p): p is string => typeof p === "string" && p.trim() !== "").map((p) => p.trim().toLowerCase()))
}

/** Whether a request at this risk in this project needs both allows. */
export function needsTwo(project: string, risk: number, s: TwoPersonSetting | undefined): boolean {
  return risk >= TWO_PERSON_RISK && twoPersonProjects(s).has(project.trim().toLowerCase())
}
