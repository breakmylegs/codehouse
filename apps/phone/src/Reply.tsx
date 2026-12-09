import type { ComponentProps } from "react"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"

/**
 * Owner, 9 Dec: Claude writes Markdown, and the phone showed its marks (a title as **Title**). Its words are drawn as
 * the desktop draws them: headings, bold, lists, code, tables. Raw HTML in them stays text (react-markdown's default),
 * links open outside the app, and a picture is never fetched: only its description is shown, so a reply cannot make
 * the phone call another server.
 */
const PARTS: ComponentProps<typeof Markdown>["components"] = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  img: ({ alt }) => <span className="text-mut">{alt ? `[Picture: ${alt}]` : "[Picture]"}</span>,
}
const PLUGINS = [remarkGfm]

export function Reply({ text }: { text: string }) {
  return (
    <div className="phone-reply">
      <Markdown remarkPlugins={PLUGINS} components={PARTS}>
        {text}
      </Markdown>
    </div>
  )
}
