# 0034: A Neighbourhood Watch backup kept off the server (O56, feature 6, second part)

Status: accepted, 29 Nov 2026 (delegated by the owner: "keep going and build out all the backlog").

## Context

The owner, 25 Nov, server admin: "a backup schedule with a copy kept off the server (to a WebDAV or S3-compatible store
the owner names, encrypted first)". The backup on Server, Backup was a file to download, made with a passphrase each time.

## Decision

- **Daily, after an hour the owner chooses (UTC)**, CNW makes the same backup (encrypted as a whole with the owner's
  passphrase: scrypt, then AES-256-GCM) and puts it in a WebDAV folder the owner names, as
  `neighbourhood-watch-<day>.cnwbackup` (`apps/cnw/src/backup-offsite.ts`). The store only ever sees ciphertext. Back
  up now does the same at once.
- **Kept sealed**: the passphrase and the store's password, sealed with CNW's key and never sent back. The passphrase is
  needed to set it up (12 characters or more) and is the owner's to keep elsewhere: without it nobody can open the
  backups.
- **Where**: a plain https address, never inside CNW's own network, by address or by what its name resolves to (as a
  channel). Basic authentication when a user is given.
- **Who**: an owner who signed in within the last five minutes sets, switches off or runs it, as for a backup; recorded,
  and each copy put there is recorded. A failure is kept, shown on the page, logged, and tried again the next day.
- **The backup holds the newer stores too**: channels, devices, budgets, activity, tokens, MQTT and this setting. A
  backup made before them restores as before.
- **S3 is not built**: its request signing is a larger piece; a WebDAV store (Nextcloud, a NAS, rclone serve webdav)
  covers the need. Old copies are not pruned (no PROPFIND); the store's own retention, or the owner, keeps them in hand.

## Consequences

- Threat model T179. Tests: `apps/cnw/test/backup-offsite.test.ts`. Seven breaks, all caught (one only after the test
  tried setting it up with no passphrase).
