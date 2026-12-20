import { useState } from "react"
import Markdown from "react-markdown"
import { LINK_PARTS } from "../lib/links"
import { GUIDE } from "../help/content"

/** The words of a search, lower case. */
const wordsOf = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean)

/**
 * Persona round, 20 Dec (a new starter): the articles with every word searched for, in the title or the text, titles
 * first. Empty words give every article.
 */
export function searchGuide<T extends { title: string; body: string }>(all: readonly T[], q: string): T[] {
  const words = wordsOf(q)
  if (!words.length) return [...all]
  const has = (a: T) => {
    const text = `${a.title}\n${a.body}`.toLowerCase()
    return words.every((w) => text.includes(w))
  }
  const inTitle = (a: T) => words.every((w) => a.title.toLowerCase().includes(w))
  return all.filter(has).sort((a, b) => Number(inTitle(b)) - Number(inTitle(a)))
}

/** The user guide: every help article in one place, with its own contents list and a search. */
export function Guide() {
  const [current, setCurrent] = useState(GUIDE[0]?.id ?? "")
  const [q, setQ] = useState("")
  const shown = searchGuide(GUIDE, q)
  // The article chosen, or while searching the best match when the chosen one does not match.
  const article = shown.find((a) => a.id === current) ?? (q ? shown[0] : GUIDE.find((a) => a.id === current)) ?? GUIDE[0]
  return (
    <div className="mx-auto grid max-w-[1040px] grid-cols-[230px_minmax(0,1fr)] gap-8 p-6 max-[900px]:grid-cols-1">
      <nav aria-label="Guide contents" className="self-start">
        <h1 className="m-0 mb-3">User guide</h1>
        <input
          type="search"
          className="field mb-2 w-full"
          aria-label="Search the guide"
          placeholder="Search the guide"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <p role="status" className="m-0 mb-2 text-[13px] text-mut">
          {q ? (shown.length ? `${shown.length} ${shown.length === 1 ? "article" : "articles"} found` : "Nothing found. Try fewer words.") : ""}
        </p>
        <ul className="m-0 grid list-none gap-0.5 p-0">
          {shown.map((a) => (
            <li key={a.id}>
              <button
                className="sign w-full rounded border-0 bg-transparent px-2.5 py-1.5 text-left text-[15px] font-medium hover:bg-s2 aria-[current=true]:bg-s2 aria-[current=true]:font-semibold"
                aria-current={a.id === article?.id ? "true" : undefined}
                onClick={() => setCurrent(a.id)}
              >
                {a.title}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {article && (!q || shown.length) ? (
        <article className="panel help-body px-7 py-6">
          <h2 className="m-0 mb-3 text-[24px]">{article.title}</h2>
          <Markdown components={LINK_PARTS}>{article.body}</Markdown>
        </article>
      ) : null}
    </div>
  )
}
