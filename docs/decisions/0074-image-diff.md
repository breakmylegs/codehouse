# 0074: A changed image shown as images (E-038, enhancements rank 38)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Agents change icons and screenshots; the Changes pane showed a changed image as a line saying it is binary.

## Decision

- A changed PNG, JPEG, GIF, WebP or SVG in the Changes pane opens as the two images: side by side, as a swipe (drag the
  edge between before and after) and as an overlay (after over before, as see-through as you choose), each with its
  pixel size and file size, on a checked background so see-through parts show.
- **Read by the Host** (`change_images`): only a file the Changes pane lists (changed since the session's checkpoint,
  the secret files left out as they are there), by its name an image, at most 5 MB a version, before from the
  checkpoint's commit and after from the folder.
- **SVG sandboxed** (ADR 0003): drawn in `<img>`, where a browser never runs an SVG's scripts or lets it load anything.
- **Choices taken, for the owner to confirm**: no pixel-difference highlight; other image types (BMP, TIFF, ICO) stay
  as "binary".

## Consequences

- No invariant is touched. Tests: `apps/host/test/image-diff.test.ts`, `apps/web/test/image-diff.test.tsx`,
  `apps/web/test/changes-image.test.tsx`.
