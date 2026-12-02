# 0049: The words that changed inside a line, and lines that moved (E-013, enhancements rank 13)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Codehouse's own diffs (a session's edit, the Changes pane's patches) were lines only: a one-word change showed as a
whole line out and a whole line in, and a block Claude moved showed as a delete and an add, hiding the one real change.
The approval card showed an edit's input as text, not as the change it makes. The side-by-side file view, on
CodeMirror's merge view, already marked the characters that changed.

## Decision

- **Words**: in each stretch of changes, a removed line is paired with the next added line that shares at least half its
  words (or differs only in spacing), and the words that differ are marked in both. Lines less alike stay whole.
- **Moves**: a removed line left unpaired that arrives elsewhere in the change, the same but for its indent, is marked
  moved where it left and where it arrived. A line under 8 characters once trimmed (`}`, `return`) never counts, so
  common lines are not called moves.
- **Where**: the session's edit diff, the Changes pane's patch text, and a "The change" block on the approval card for
  Edit and MultiEdit (open by default, the input as before above it). Over 4,000 lines, or a line over 2,000
  characters, is drawn as lines only, so a large change never slows the window.
- **Read without colour**: a marked word has a border under it as well as a colour; a moved line carries a "moved"
  label, and a screen reader hears "Moved here" or "Moved from here".
- **Choices taken, for the owner to confirm**: moves are not shown in the side-by-side file view yet (CodeMirror's
  merge view has no place for them); a move is found within one file's change, not across files.

## Consequences

- No dependency added: the `diff` package already there gives word diffs. No invariant is touched: the card shows only
  the input it already showed.
- Tests: `apps/web/test/word-diff.test.tsx`, a case in `apps/web/test/approval-card.test.tsx`.
