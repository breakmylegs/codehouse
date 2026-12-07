import fs from "node:fs"

/**
 * Owner, 7 Dec: Codehouse ran out of memory a few minutes after it started. Readers of the audit log each read a whole
 * month (198 MB in November) into one string, split it into as much again in lines, and kept every parsed record.
 * These walk a file a piece at a time instead, so only one line is held at once, whatever the file's size.
 */
const CHUNK = 1 << 20
const NEWLINE = 0x0a

export interface LineWalk {
  /** Bytes per piece read. */
  chunk?: number
  /** Where to start, in bytes. */
  start?: number
  /** Whether a last line with no newline after it is given too (default yes); no for a log still being written. */
  partial?: boolean
  /** Whether empty lines are given too (default no). */
  blank?: boolean
}

/**
 * Calls `fn` with each line of the file, first to last, without its line ending; empty lines are skipped. `fn`
 * returning false stops the walk. Returns the byte offset just after the last newline read, to carry on from next
 * time. A file that cannot be read gives no lines.
 */
export function forEachLine(
  file: string,
  fn: (line: string) => boolean | void,
  o: LineWalk | number = {},
): number {
  const {
    chunk = CHUNK,
    start: from = 0,
    partial = true,
    blank = false,
  } = typeof o === "number" ? { chunk: o } : o
  let fd: number
  try {
    fd = fs.openSync(file, "r")
  } catch {
    return from
  }
  let done = from
  try {
    const buf = Buffer.alloc(chunk)
    let pos = from
    // Bytes of a line that runs past the end of the piece read; split on bytes, so a character is never cut in two.
    let rest: Buffer = Buffer.alloc(0)
    for (;;) {
      const n = fs.readSync(fd, buf, 0, chunk, pos)
      if (n <= 0) break
      pos += n
      const data = rest.length ? Buffer.concat([rest, buf.subarray(0, n)]) : buf.subarray(0, n)
      const base = pos - data.length
      let start = 0
      for (let i = data.indexOf(NEWLINE); i !== -1; i = data.indexOf(NEWLINE, start)) {
        done = base + i + 1
        if (emit(data.subarray(start, i), fn, blank) === false) return done
        start = i + 1
      }
      rest = Buffer.from(data.subarray(start))
    }
    if (rest.length && partial) emit(rest, fn, blank)
  } finally {
    fs.closeSync(fd)
  }
  return done
}

/** As forEachLine, last line first: for the newest records first, stopping once enough are found. */
export function forEachLineBackward(
  file: string,
  fn: (line: string) => boolean | void,
  chunk = CHUNK,
): void {
  let fd: number
  try {
    fd = fs.openSync(file, "r")
  } catch {
    return
  }
  try {
    let pos = fs.fstatSync(fd).size
    // The start of a line whose beginning is in the piece before (further towards the file's start).
    let rest: Buffer = Buffer.alloc(0)
    while (pos > 0) {
      const size = Math.min(chunk, pos)
      pos -= size
      const piece = Buffer.alloc(size)
      fs.readSync(fd, piece, 0, size, pos)
      const data = rest.length ? Buffer.concat([piece, rest]) : piece
      let end = data.length
      for (
        let i = data.lastIndexOf(NEWLINE, end - 1);
        i !== -1;
        i = end > 0 ? data.lastIndexOf(NEWLINE, end - 1) : -1
      ) {
        if (emit(data.subarray(i + 1, end), fn) === false) return
        end = i
      }
      rest = Buffer.from(data.subarray(0, end))
    }
    if (rest.length) emit(rest, fn)
  } finally {
    fs.closeSync(fd)
  }
}

function emit(bytes: Buffer, fn: (line: string) => boolean | void, blank = false): boolean | void {
  let line = bytes.toString("utf8")
  if (line.endsWith("\r")) line = line.slice(0, -1)
  if (!line && !blank) return undefined
  return fn(line)
}
