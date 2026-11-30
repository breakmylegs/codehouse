/**
 * Vim keys in the prompt box (/vim), as Claude Code has: a subset, on the box's own text, with no new dependency.
 * Insert mode types as usual; Esc goes to normal mode, where:
 *   h l j k        left, right, down, up a line (keeping the column)
 *   w b e          next word, back a word, end of word
 *   0 ^ $          start of line, first character, end of line
 *   gg G           first line, last line
 *   x X            delete the character under or before the cursor
 *   dd D dw de db d$ d0   delete a line, to the end, or over a motion; c does the same and goes to insert mode
 *   cc C           change the line, or to its end
 *   yy yw y$       copy (yank) a line or over a motion; p P put it after or before
 *   u              undo the last change made in normal mode or the last stretch of typing
 *   i a I A o O    insert before, after, at the line's start or end, on a new line below or above
 *   Enter          sends, as in insert mode
 * A number before a command repeats it (3w, 2dd). Anything else in normal mode does nothing.
 */
export type VimMode = "insert" | "normal"

export interface VimState {
  mode: VimMode
  /** An operator or g waiting for the rest of the command, with its count. */
  pending: string
  count: string
  /** What y or d took; a whole line ends with a newline. */
  register: string
  undo: Array<{ text: string; caret: number }>
  /** The text as insert mode began, so the typing done in it is one change to undo. */
  undoFrom?: string
}

export const vimStart = (): VimState => ({ mode: "insert", pending: "", count: "", register: "", undo: [] })

export interface VimResult {
  state: VimState
  text: string
  caret: number
  /** The key was the vim layer's: the box must not act on it. */
  handled: boolean
  /** Enter in normal mode: send, as in insert mode. */
  send?: boolean
}

const lineStart = (t: string, i: number) => t.lastIndexOf("\n", i - 1) + 1
const lineEnd = (t: string, i: number) => {
  const n = t.indexOf("\n", i)
  return n < 0 ? t.length : n
}
const isWord = (c: string | undefined) => c !== undefined && /\w/.test(c)
const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c)
/** The class of a character for w, b and e: space, word or punctuation. */
const kind = (c: string | undefined) => (c === undefined ? -1 : isSpace(c) ? 0 : isWord(c) ? 1 : 2)

function nextWord(t: string, i: number): number {
  const k = kind(t[i])
  let j = i
  if (k > 0) while (j < t.length && kind(t[j]) === k) j++
  while (j < t.length && isSpace(t[j])) j++
  return j
}
function prevWord(t: string, i: number): number {
  let j = i - 1
  while (j > 0 && isSpace(t[j])) j--
  const k = kind(t[j])
  while (j > 0 && kind(t[j - 1]) === k) j--
  return Math.max(0, j)
}
function wordEnd(t: string, i: number): number {
  let j = i + 1
  while (j < t.length && isSpace(t[j])) j++
  const k = kind(t[j])
  while (j + 1 < t.length && kind(t[j + 1]) === k) j++
  return Math.min(j, Math.max(0, t.length - 1))
}
function vertical(t: string, i: number, by: number): number {
  const col = i - lineStart(t, i)
  let at = lineStart(t, i)
  for (let n = 0; n < Math.abs(by); n++) {
    if (by > 0) {
      const e = lineEnd(t, at)
      if (e >= t.length) break
      at = e + 1
    } else {
      if (at === 0) break
      at = lineStart(t, at - 1)
    }
  }
  return Math.min(at + col, lineEnd(t, at))
}
/** In normal mode the cursor sits on a character, never past the end of a line that has one. */
function onChar(t: string, i: number): number {
  const s = lineStart(t, i)
  const e = lineEnd(t, i)
  return e > s ? Math.min(i, e - 1) : s
}

/** Where a motion takes the cursor from i, or undefined for a key that is not one. */
function motion(t: string, i: number, key: string): number | undefined {
  switch (key) {
    case "h":
    case "ArrowLeft":
      return Math.max(lineStart(t, i), i - 1)
    case "l":
    case "ArrowRight":
      return Math.min(lineEnd(t, i), i + 1)
    case "j":
    case "ArrowDown":
      return vertical(t, i, 1)
    case "k":
    case "ArrowUp":
      return vertical(t, i, -1)
    case "w":
      return nextWord(t, i)
    case "b":
      return prevWord(t, i)
    case "e":
      return wordEnd(t, i)
    case "0":
      return lineStart(t, i)
    case "^": {
      let j = lineStart(t, i)
      while (j < lineEnd(t, i) && (t[j] === " " || t[j] === "\t")) j++
      return j
    }
    case "$":
      return lineEnd(t, i)
    case "G":
      return lineStart(t, t.length)
    default:
      return undefined
  }
}

/** The range a line command covers: count lines from the cursor's, with the newline after (or before, at the end). */
function lineRange(t: string, i: number, count: number): [number, number] {
  const from = lineStart(t, i)
  let to = from
  for (let n = 0; n < count; n++) to = Math.min(t.length, lineEnd(t, to) + 1)
  if (to === t.length && !t.endsWith("\n") && from > 0) return [from - 1, to]
  return [from, to]
}

/** One key in vim mode: what the text, the cursor and the state become. */
export function vimKey(state: VimState, key: string, text: string, caret: number, mods: { ctrl?: boolean; meta?: boolean; alt?: boolean } = {}): VimResult {
  const done = (s: Partial<VimState>, t = text, c = caret, extra: Partial<VimResult> = {}): VimResult => ({
    state: { ...state, pending: "", count: "", ...s },
    text: t,
    caret: c,
    handled: true,
    ...extra,
  })
  const pass = (): VimResult => ({ state, text, caret, handled: false })
  // Shortcuts with Ctrl, Command or Option are the box's own in either mode.
  if (mods.ctrl || mods.meta || mods.alt) return pass()
  if (state.mode === "insert") {
    if (key !== "Escape") return pass()
    // The typing just done is one change to undo; the cursor steps back onto the last character typed.
    const from = state.undoFrom
    const undo = from !== undefined && from !== text ? [...state.undo, { text: from, caret }].slice(-50) : state.undo
    return done({ mode: "normal", undo, undoFrom: undefined }, text, onChar(text, Math.max(lineStart(text, caret), caret - 1)))
  }
  // Normal mode.
  if (key === "Enter") return done({}, text, caret, { send: true })
  if (key === "Escape") return done({})
  if (key.length > 1 && !key.startsWith("Arrow")) return pass()
  if (/^[1-9]$/.test(key) || (key === "0" && state.count)) return { ...done({}), state: { ...state, count: state.count + key } }
  const count = Math.max(1, Number(state.count || "1"))
  const save = (): VimState["undo"] => [...state.undo, { text, caret }].slice(-50)
  /** Into insert mode on t; a change made by the command itself (o, c) is saved first with `changed`. */
  const insert = (t: string, c: number, s: Partial<VimState> = {}): VimResult => done({ mode: "insert", undoFrom: t, ...s }, t, c)
  const op = state.pending
  if (op === "g") return key === "g" ? done({}, text, 0) : done({})
  if (op === "d" || op === "c" || op === "y") {
    let from: number
    let to: number
    let whole = false
    if (key === op) {
      ;[from, to] = lineRange(text, caret, count)
      whole = true
    } else {
      let at: number | undefined = caret
      for (let n = 0; n < count && at !== undefined; n++) at = motion(text, at, key)
      if (at === undefined) return done({})
      // e and $ take the character they land on; a change over a word keeps the space after it, as in vim.
      const end = key === "e" ? at + 1 : key === "w" && op === "c" ? wordEnd(text, caret) + 1 : at
      ;[from, to] = end >= caret ? [caret, end] : [end, caret]
    }
    const taken = text.slice(from, to)
    const register = whole && !taken.endsWith("\n") ? `${taken.replace(/^\n/, "")}\n` : taken
    if (op === "y") return done({ register }, text, from)
    const rest = text.slice(0, from) + text.slice(to)
    if (op === "c") {
      if (whole) {
        // cc keeps the line, empty, and types on it.
        const s = lineStart(text, caret)
        return insert(text.slice(0, s) + text.slice(lineEnd(text, caret)), s, { register, undo: save() })
      }
      return insert(rest, from, { register, undo: save() })
    }
    // After dd the cursor is on the line that took the deleted ones' place, or the last line.
    const c = whole ? (from >= rest.length ? lineStart(rest, Math.max(0, rest.length - 1)) : lineStart(rest, from)) : from
    return done({ register, undo: save() }, rest, onChar(rest, c))
  }
  const moved = motion(text, caret, key)
  if (moved !== undefined) {
    let at = caret
    for (let n = 0; n < count; n++) at = motion(text, at, key) ?? at
    return done({}, text, onChar(text, at))
  }
  switch (key) {
    case "g":
    case "d":
    case "c":
    case "y":
      return { ...done({}), state: { ...state, pending: key } }
    case "i":
      return insert(text, caret)
    case "a":
      return insert(text, Math.min(lineEnd(text, caret), caret + 1))
    case "I":
      return insert(text, motion(text, caret, "^")!)
    case "A":
      return insert(text, lineEnd(text, caret))
    case "o": {
      const e = lineEnd(text, caret)
      return insert(`${text.slice(0, e)}\n${text.slice(e)}`, e + 1, { undo: save() })
    }
    case "O": {
      const s = lineStart(text, caret)
      return insert(`${text.slice(0, s)}\n${text.slice(s)}`, s, { undo: save() })
    }
    case "x":
    case "X": {
      const s = lineStart(text, caret)
      const e = lineEnd(text, caret)
      const [from, to] = key === "x" ? [caret, Math.min(e, caret + count)] : [Math.max(s, caret - count), caret]
      if (from === to) return done({})
      const t = text.slice(0, from) + text.slice(to)
      return done({ register: text.slice(from, to), undo: save() }, t, onChar(t, from))
    }
    case "D":
    case "C": {
      const e = lineEnd(text, caret)
      const t = text.slice(0, caret) + text.slice(e)
      if (key === "C") return insert(t, caret, { register: text.slice(caret, e), undo: save() })
      return done({ register: text.slice(caret, e), undo: save() }, t, onChar(t, Math.max(lineStart(t, caret), caret - 1)))
    }
    case "p":
    case "P": {
      const r = state.register
      if (!r) return done({})
      if (r.endsWith("\n")) {
        const at = key === "p" ? Math.min(text.length, lineEnd(text, caret) + 1) : lineStart(text, caret)
        const needs = key === "p" && at === text.length && !text.endsWith("\n") && text.length > 0
        const put = needs ? `\n${r.slice(0, -1)}` : r
        const t = text.slice(0, at) + put + text.slice(at)
        return done({ undo: save() }, t, needs ? at + 1 : at)
      }
      const at = key === "p" ? Math.min(lineEnd(text, caret), caret + 1) : caret
      const t = text.slice(0, at) + r + text.slice(at)
      return done({ undo: save() }, t, at + r.length - 1)
    }
    case "u": {
      const last = state.undo.at(-1)
      if (!last) return done({})
      return done({ undo: state.undo.slice(0, -1) }, last.text, onChar(last.text, Math.min(last.caret, last.text.length)))
    }
    default:
      return done({})
  }
}
