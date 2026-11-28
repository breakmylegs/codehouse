# 0027: Neighbourhood Watch's audit log filters and CSV (O56, sixth feature, first part)

Status: accepted, 28 Nov 2026 (delegated by the owner: "choose the recommended option").

## Context

The owner, 25 Nov, sixth in the CNW list (server admin): a warning before the certificate expires, disk space, a log
viewer with full output, a backup schedule with a copy kept off the server, audit log filters and CSV export, and a
read-only `/metrics` endpoint behind its own token. Disk space and memory are already on Server, Health, with each
computer's connections and drops; caddy renews the certificate itself (ADR 0020). This part takes what only reads:
the audit log's filters and its CSV.

## Decision

- **Filters** on Server, Audit log: words looked for in who, what and the detail (any case, every word), and From and
  Until days, both ends in. The API also takes an exact person (`user`). Anything not of the right form filters
  nothing.
- **Download CSV** with the same filters (`GET /api/audit.csv`), for an owner or admin only, as the log is. The file
  is named for the day, is not cached, and taking it is itself recorded (`audit-exported`, how many, and whether
  filtered).
- **No cell runs as a formula**: every cell is quoted with quotes doubled, and one starting with `=`, `+`, `-`, `@`, a
  tab or a return is made text with a leading apostrophe, so a detail a person typed cannot run in a spreadsheet.

## Not now

- **The `/metrics` endpoint behind its own token**, and **the off-server backup copy** (to WebDAV or an S3-compatible
  store, encrypted first): each holds a credential and sends data out, so each gets its own step once releases can be
  gated, with integrations (feature 7), whose tokens share the design.
- **A log viewer**: CNW's log is Docker's; showing it needs the Docker socket proxy's log route, a change to the stack.
- **A certificate warning**: with caddy renewing, the warning that matters is a computer refusing the certificate,
  which the board already shows (ADR 0020).

## Consequences

- Tests: `apps/cnw/test/audit-view.test.ts` (the filters, the CSV and its formula guard, the endpoints, the export
  recorded, refused when signed out); `audit-page.test.ts` (search as you type, the CSV link carrying the filter).
  Six breaks, all caught.
