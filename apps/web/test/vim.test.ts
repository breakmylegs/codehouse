// /vim: vim keys in the prompt box, a subset like Claude Code's: modes, motions, operators, put and undo.
import { describe, expect, it } from "vitest"
import { vimKey, vimStart, type VimState } from "../src/lib/vim"

/** Types keys (in insert mode, characters are typed as the box would) and shows the cursor as |. */
function run(start: string, keys: string[], from: VimState = { ...vimStart(), mode: "normal" }) {
  let state = from
  let at = start.indexOf("|")
  let text = start.replace("|", "")
  let sent = false
  for (const k of keys) {
    const r = vimKey(state, k, text, at)
    state = r.state
    if (r.send) sent = true
    if (r.handled) {
      text = r.text
      at = r.caret
    } else if (k.length === 1) {
      text = text.slice(0, at) + k + text.slice(at)
      at++
    }
  }
  return { shown: text.slice(0, at) + "|" + text.slice(at), state, sent }
}
const keys = (s: string) => [...s]

describe("vim keys in the prompt box", () => {
  it("leave insert mode with Esc, stepping back onto the last character, and type only in insert mode", () => {
    const r = run("ab|", ["Escape", "x", "y", "z"], vimStart())
    expect(r.state.mode).toBe("normal")
    // Esc puts the cursor on b, and x on the last character leaves it on the one before, as vim does.
    expect(r.shown).toBe("|a")
  })

  it("move by characters, words, lines and their ends", () => {
    expect(run("|one two-three four", keys("w")).shown).toBe("one |two-three four")
    expect(run("|one two-three four", keys("ww")).shown).toBe("one two|-three four")
    expect(run("|one two-three four", keys("3w")).shown).toBe("one two-|three four")
    expect(run("one two|-three four", keys("b")).shown).toBe("one |two-three four")
    expect(run("|one two", keys("e")).shown).toBe("on|e two")
    expect(run("  ab|cd", keys("^")).shown).toBe("  |abcd")
    expect(run("ab|cd", keys("$")).shown).toBe("abc|d")
    expect(run("ab|cd", keys("0")).shown).toBe("|abcd")
    expect(run("abc|d\nxy\nlonger", keys("j")).shown).toBe("abcd\nx|y\nlonger")
    expect(run("abc|d\nxy\nlonger", keys("jjk")).shown).toBe("abcd\nx|y\nlonger")
    expect(run("a\nb\nc|", keys("gg")).shown).toBe("|a\nb\nc")
    expect(run("|a\nb\nc", keys("G")).shown).toBe("a\nb\n|c")
  })

  it("delete, change and copy over motions and whole lines", () => {
    expect(run("one |two three", keys("dw")).shown).toBe("one |three")
    expect(run("one |two three", keys("de")).shown).toBe("one | three")
    expect(run("one two |three", keys("db")).shown).toBe("one |three")
    expect(run("one |two three", keys("d$")).shown).toBe("one| ")
    expect(run("a\nb|b\nc", keys("dd")).shown).toBe("a\n|c")
    expect(run("a\nb\n|c", keys("dd")).shown).toBe("a\n|b")
    expect(run("|a\nb\nc", keys("2dd")).shown).toBe("|c")
    const cw = run("one |two three", [..."cw", ..."2", "Escape"])
    expect(cw.shown).toBe("one |2 three")
    expect(run("one |two", [..."cc", ..."new", "Escape"]).shown).toBe("ne|w")
    expect(run("ab|cd", ["C", "x", "Escape"]).shown).toBe("ab|x")
    expect(run("ab|cd", keys("D")).shown).toBe("a|b")
    expect(run("ab|cd", keys("xX")).shown).toBe("a|d")
  })

  it("put what was copied or deleted, a line on its own line", () => {
    expect(run("|one\ntwo", keys("yyjp")).shown).toBe("one\ntwo\n|one")
    expect(run("|one\ntwo", keys("ddp")).shown).toBe("two\n|one")
    expect(run("|ab", keys("xp")).shown).toBe("b|a")
    expect(run("one |two", keys("ywP")).shown).toBe("one tw|otwo")
  })

  it("undo a change, and a stretch of typing as one change", () => {
    expect(run("|abc", keys("xxu")).shown).toBe("|bc")
    expect(run("|abc", keys("xxuu")).shown).toBe("|abc")
    expect(run("ab|c", ["A", ..."def", "Escape", "u"]).shown).toBe("ab|c")
    expect(run("a|b", ["o", ..."new", "Escape", "u", "u"]).shown).toBe("a|b")
  })

  it("insert before, after, at either end, and on new lines", () => {
    expect(run("a|bc", ["i", "X", "Escape"]).shown).toBe("a|Xbc")
    expect(run("a|bc", ["a", "X", "Escape"]).shown).toBe("ab|Xc")
    expect(run("  a|bc", ["I", "X", "Escape"]).shown).toBe("  |Xabc")
    expect(run("a|bc", ["A", "X", "Escape"]).shown).toBe("abc|X")
    expect(run("a|b\nc", ["o", "X", "Escape"]).shown).toBe("ab\n|X\nc")
    expect(run("ab\nc|", ["O", "X", "Escape"]).shown).toBe("ab\n|X\nc")
  })

  it("send with Enter, and leave Ctrl and Command keys to the box", () => {
    expect(run("a|b", ["Enter"]).sent).toBe(true)
    expect(vimKey({ ...vimStart(), mode: "normal" }, "v", "ab", 0, { ctrl: true }).handled).toBe(false)
    expect(vimKey({ ...vimStart(), mode: "normal" }, "q", "ab", 0).handled).toBe(true)
    expect(vimKey(vimStart(), "q", "ab", 0).handled).toBe(false)
  })
})
