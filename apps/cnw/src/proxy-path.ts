/**
 * Review, 19 Dec (CNW 7): the path a page asks of its computer's API, checked before it is passed on. Only a plain
 * /api/ path goes: one that could leave /api once decoded or cleaned (.., %2e%2e, //, a backslash, an encoded slash)
 * is refused, so what the computer is asked is exactly what was checked here.
 */
export function plainApiPath(rest: string): string | undefined {
  const q = rest.indexOf("?")
  const path = q < 0 ? rest : rest.slice(0, q)
  let decoded: string
  try {
    decoded = decodeURIComponent(path)
  } catch {
    return undefined
  }
  if (!decoded.startsWith("/api/") || !path.startsWith("/api/")) return undefined
  if (/%2f|%5c/i.test(path)) return undefined
  if (decoded.includes("\\") || decoded.includes("//") || decoded.includes("\0")) return undefined
  if (decoded.split("/").some((part) => part === "." || part === "..")) return undefined
  return rest
}
