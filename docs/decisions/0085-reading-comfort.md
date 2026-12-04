# 0085: Reading comfort settings (E-050, enhancements rank 50)

Status: accepted, 4 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Long reviews are reading work. Settings had a text size and a code font, but no spacing and no reading font.

## Decision

- Settings, General, Appearance, beside the transcript text size: **Reading spacing**: Usual, Relaxed (line height 1.6,
  a little letter and word spacing) or Widest, the text spacing WCAG 2.2 asks pages to allow (1.4.12: line height 1.5,
  letters 0.12 em, words 0.16 em, paragraphs 2 em). It applies to what you and Claude write, diffs and the command
  blocks on cards.
- **Reading font**, for what you and Claude write: Usual, Verdana (wide letters), Georgia (a serif) or Comic Sans
  (rounded, often easier with dyslexia), with fallbacks both Windows and the Mac have. Code keeps its own font.
  Nothing is downloaded.
- Kept in the window's storage with the rest of Appearance, read tolerantly (an unknown value is the usual one), on
  both machines the same.
- **Choices taken, for the owner to confirm**: these three fonts (no font of your own, which would need a name typed
  and checked); spacing also on card commands.

## Consequences

- No invariant is touched. Test: `apps/web/test/reading-comfort.test.tsx`.
