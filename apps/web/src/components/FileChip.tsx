import { extensionOf } from "../lib/attachments"
import { Icon } from "./Icon"

/**
 * One attached file as an icon with its kind in the corner; its name is the tooltip and what a screen reader says. With
 * onOpen it is a button that shows the file (owner, 11 Dec: a paste you sent can be read again).
 */
export function FileChip({ name, onRemove, onOpen }: { name: string; onRemove?: () => void; onOpen?: () => void }) {
  const ext = extensionOf(name)
  const face = (
    <>
      <Icon name="files" size={18} />
      {ext ? (
        <span className="file-chip-ext" aria-hidden="true">
          {ext}
        </span>
      ) : null}
    </>
  )
  return (
    <span className="file-chip" title={name}>
      {onOpen ? (
        <button type="button" aria-label={`Show ${name}`} className="file-chip-icon file-chip-open" onClick={onOpen}>
          {face}
        </button>
      ) : (
        <span role="img" aria-label={`File ${name}`} className="file-chip-icon">
          {face}
        </span>
      )}
      {onRemove ? (
        <button
          type="button"
          className="pic-remove"
          aria-label={`Remove ${name}`}
          onClick={onRemove}
        >
          <Icon name="close" size={12} />
        </button>
      ) : null}
    </span>
  )
}
