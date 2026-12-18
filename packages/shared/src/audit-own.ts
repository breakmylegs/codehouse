/**
 * UX audit, 18 Dec: Codehouse's own record-keeping, kept in the audit log like everything else but not a decision anyone
 * made: its safety self-tests, power changes, audit anchors, notes it writes (lineage, evidence, recaps, titles,
 * handovers), Neighbourhood Watch's own requests and update rehearsals. The audit page leaves them out unless asked.
 * Your own actions (the kill switch, bypasses, settings) and automatic answers are not in it. Read by the Host and the
 * window alike, so it has no Node imports.
 */
export const OWN_RECORDS: ReadonlySet<string> = new Set([
  "canary_run",
  "power_state_changed",
  "anchor_signed",
  "commit_lineage_noted",
  "evidence_pack_built",
  "recap_written",
  "title_written",
  "handover_written",
  "cnw_http",
  "update_rehearsed",
])
