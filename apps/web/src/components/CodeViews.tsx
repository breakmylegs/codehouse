import { MergeView, unifiedMergeView } from "@codemirror/merge"
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands"
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search"
import { EditorState, type Extension } from "@codemirror/state"
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from "@codemirror/view"
import { useEffect, useRef, useState } from "react"

/**
 * Codehouse's views of code (B11), on CodeMirror 6: a file, and a changed file before and after. Both are read only:
 * the keyboard moves through them, Ctrl+F searches, and nothing typed changes a file. The editor (G33) is the one place
 * typing changes text, and only once you save it. CodeMirror draws only the lines
 * in view, so a file of several megabytes opens at once. (Chosen over Monaco: a fraction of the size, no web workers,
 * and strong screen reader support; see BUILD_REPORT, Phase 101.)
 */
const base = (label: string, editable = false): Extension[] => [
  EditorState.readOnly.of(!editable),
  lineNumbers(),
  highlightSpecialChars(),
  drawSelection(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  search({ top: true }),
  keymap.of([...searchKeymap, ...defaultKeymap]),
  EditorView.lineWrapping,
  EditorView.contentAttributes.of({
    "aria-label": label,
    "aria-readonly": editable ? "false" : "true",
  }),
  EditorView.theme({
    "&": { fontSize: "13px", backgroundColor: "var(--c-s1)", color: "var(--c-tx)" },
    ".cm-content": { fontFamily: "var(--font-code)" },
    ".cm-gutters": {
      backgroundColor: "var(--c-s2)",
      color: "var(--c-mut)",
      borderRight: "1px solid var(--c-line)",
    },
    ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--c-acc) 8%, transparent)" },
    "&.cm-focused": { outline: "2px solid var(--c-acc)", outlineOffset: "-2px" },
  }),
]

/**
 * G33: a file's text you can change, with line numbers, search, undo (Ctrl+Z) and Ctrl+S to save. What you type stays
 * here until you save; the Host saves it only over the version you opened.
 */
export function CodeEditor({
  text,
  label,
  onChange,
  onSave,
}: {
  text: string
  label: string
  onChange: (text: string) => void
  onSave: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  // The latest handlers, so the editor is made once per file and never loses what you typed.
  const handlers = useRef({ onChange, onSave })
  handlers.current = { onChange, onSave }
  useEffect(() => {
    if (!host.current) return
    const view = new EditorView({
      doc: text,
      extensions: [
        ...base(label, true),
        history(),
        keymap.of([
          {
            key: "Mod-s",
            preventDefault: true,
            run: () => {
              handlers.current.onSave()
              return true
            },
          },
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) handlers.current.onChange(u.state.doc.toString())
        }),
      ],
      parent: host.current,
    })
    return () => view.destroy()
  }, [text, label])
  return <div ref={host} className="code-view" data-testid="code-editor" />
}

/** A file's text, read only, with line numbers and search. */
export function CodeView({
  text,
  label,
  goTo,
  onCursor,
  onDefinition,
  onSelect,
}: {
  text: string
  label: string
  /** The lines selected, first and last, or nothing when the selection is empty: for Ask about these lines. */
  onSelect?: (lines: { from: number; to: number } | undefined) => void
  /** C-031: a line to show and put the cursor on; `n` changes each time, so the same line can be gone to again. */
  goTo?: { line: number; n: number }
  /** C-032: where the cursor is, as an offset in the text, each time it moves. */
  onCursor?: (pos: number) => void
  /** C-032: F12, go to the definition of the name at the cursor. */
  onDefinition?: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | undefined>(undefined)
  // Read at each event, so a new callback needs no new editor.
  const cursor = useRef(onCursor)
  const definition = useRef(onDefinition)
  const select = useRef(onSelect)
  cursor.current = onCursor
  definition.current = onDefinition
  select.current = onSelect
  useEffect(() => {
    if (!host.current) return
    const view = new EditorView({
      doc: text,
      extensions: [
        base(label),
        EditorView.updateListener.of((u) => {
          if (!u.selectionSet) return
          const m = u.state.selection.main
          cursor.current?.(m.head)
          // A selection that ends at the start of a line does not take that line.
          const last = m.to > m.from && u.state.doc.lineAt(m.to).from === m.to ? m.to - 1 : m.to
          select.current?.(m.empty ? undefined : { from: u.state.doc.lineAt(m.from).number, to: u.state.doc.lineAt(last).number })
        }),
        EditorView.domEventHandlers({
          keydown: (e) => {
            if (e.key !== "F12" || !definition.current) return false
            e.preventDefault()
            definition.current()
            return true
          },
        }),
      ],
      parent: host.current,
    })
    viewRef.current = view
    return () => {
      viewRef.current = undefined
      view.destroy()
    }
  }, [text, label])
  useEffect(() => {
    const view = viewRef.current
    if (!view || !goTo) return
    const line = view.state.doc.line(Math.min(Math.max(1, goTo.line), view.state.doc.lines))
    view.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: "start" }) })
    view.focus()
  }, [goTo])
  return <div ref={host} className="code-view" data-testid="code-view" />
}

export type DiffLayout = "side" | "inline"
const LAYOUT_KEY = "gatehouse.diff.layout"

/** The layout you chose last, side by side unless you chose inline. */
export function readLayout(): DiffLayout {
  try {
    return localStorage.getItem(LAYOUT_KEY) === "inline" ? "inline" : "side"
  } catch {
    return "side"
  }
}

/**
 * A changed file before and after, side by side or inline, read only. Unchanged stretches fold away, with a few
 * lines kept around each change. A file made since has no before; a file removed has no after.
 */
export function DiffView({ path, before, after }: { path: string; before: string; after: string }) {
  const [layout, setLayout] = useState<DiffLayout>(readLayout)
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const parent = host.current
    if (!parent) return
    const collapse = { margin: 3, minSize: 6 }
    if (layout === "side") {
      const mv = new MergeView({
        a: { doc: before, extensions: base(`${path}, as it was`) },
        b: { doc: after, extensions: base(`${path}, as it is now`) },
        parent,
        collapseUnchanged: collapse,
      })
      return () => mv.destroy()
    }
    const view = new EditorView({
      doc: after,
      extensions: [
        ...base(`${path}, as it is now, with what changed shown in place`),
        unifiedMergeView({ original: before, mergeControls: false, collapseUnchanged: collapse }),
      ],
      parent,
    })
    return () => view.destroy()
  }, [layout, before, after, path])
  const choose = (l: DiffLayout) => {
    setLayout(l)
    try {
      localStorage.setItem(LAYOUT_KEY, l)
    } catch {
      // storage blocked: the choice lasts until the window closes
    }
  }
  return (
    <div className="grid gap-2">
      <div role="radiogroup" aria-label="How to show the changes" className="flex gap-1">
        {(
          [
            ["side", "Side by side"],
            ["inline", "Inline"],
          ] as const
        ).map(([l, label]) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={layout === l}
            className="pane-tool"
            onClick={() => choose(l)}
          >
            {label}
          </button>
        ))}
      </div>
      <div ref={host} className="diff-view" data-layout={layout} data-testid="diff-view" />
    </div>
  )
}
