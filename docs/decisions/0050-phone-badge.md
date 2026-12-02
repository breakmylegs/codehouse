# 0050: The number of decisions waiting on the phone app's icon (E-014, enhancements rank 14)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

Whether anything waits for you could be seen only by opening the phone app or reading a notification. Home Screen web
apps can show a number on their icon since iOS 16.4 (the Badging API). `docs/plan/enhancements-50.md` ranks this
fourteenth.

## Decision

- **A number only**, set on the phone itself: nothing new crosses the Relay, and the push stays as it was (invariant 9).
- **The app sets the exact number** from the list it has just read (each unlock, every 5 seconds while open, and on each
  push), and clears the icon when nothing waits. Requests and questions both count. At most 99 is shown.
- **The worker counts when the app is closed**: on a request's push it sets the number of request notifications still
  showing, and again when one is tapped. So a decision answered at the computer while the phone is locked leaves the
  number as it was until the app next opens, or the notification is cleared.
- **Where a badge cannot be shown** (before iOS 16.4, a browser tab), nothing happens and nothing fails.
- **Choices taken, for the owner to confirm**: no push is sent only to lower the number when a request is answered
  elsewhere (iOS requires every push to show a notification, so it would add noise); the badge has no setting of its
  own (iOS's Notifications settings for the app switch badges off).

## Consequences

- Tests: `apps/phone/test/badge.test.ts`, a case in `apps/phone/test/app.test.tsx`.
