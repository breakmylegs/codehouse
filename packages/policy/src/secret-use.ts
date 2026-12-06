/**
 * Owner, 6 Dec 2026 (ADR 0086): how a call uses the secrets files it names, for secret exceptions. Mentioning a path
 * is not reading it, so each use is judged on the real command, inside `ssh host "..."` and `bash -c "..."` strings:
 *   - reference: the path is named and its contents are not read out (ls, stat, hashes, test, grep for the name);
 *   - pipe: the contents go into another program (a pipe, `< file`, or a secret store's own file argument);
 *   - read-out: the contents are printed, copied or sent somewhere readable.
 * Anything this cannot judge for certain (an expansion, a here-document, a command it does not know, a path in a place
 * it does not expect) is "unclassifiable", and the floor's deny stands.
 */
import { analyseBash } from "./bash.js"
import { compileGlobs } from "./match.js"
import { lexicalResolve } from "./paths.js"
import { baseCommandName, type Segment, type ShellAnalysis } from "./segments.js"
import { pathMatches, type SecretUse } from "./secret-exceptions.js"
import type { ToolCall } from "./types.js"

export interface UseFound {
  /** The path as the command names it. */
  path: string
  use: SecretUse
  /** "local", or the host of the ssh command it runs in, lower case. */
  where: string
}

export type Classified = { ok: true; uses: UseFound[] } | { ok: false; why: string }

/** Commands whose output says something about a file without reading it out. */
const REFERENCE = new Set([
  "ls", "stat", "test", "[", "[[", "sha1sum", "sha224sum", "sha256sum", "sha384sum", "sha512sum", "md5sum", "b2sum",
  "cksum", "sum", "wc", "file", "du", "realpath", "readlink", "dirname", "basename", "chmod", "chown", "chgrp", "rm",
  "shred", "echo", "printf", "lsattr", "getfacl",
])
const GREP = new Set(["grep", "egrep", "fgrep", "rg", "ag", "ack"])
/** Commands that put a file's contents on their output. */
const READERS = new Set(["cat", "tac", "head", "tail", "nl", "zcat", "bzcat", "xzcat"])
/** Commands that show, change, copy or send what they are given: their output is the contents, or they copy them. */
const READ_OUT = new Set([
  "less", "more", "base64", "base32", "xxd", "od", "hexdump", "strings", "sed", "awk", "gawk", "cut", "tr", "sort",
  "uniq", "rev", "fold", "jq", "yq", "python", "python3", "perl", "ruby", "node", "cp", "mv", "scp", "rsync", "install",
  "tee", "dd", "openssl", "ln", "tar", "zip", "gzip", "curl", "wget", "nc", "ncat", "netcat", "socat", "ftp", "tftp",
  "telnet", "cat", "tac", "head", "tail", "nl", "echo", "printf", "xargs",
])
/** Secret stores, which read a file named in their arguments into the store. */
const STORES = new Set(["bao", "vault", "op", "gopass", "pass", "sops", "age", "secret-tool", "systemd-creds", "kubectl", "docker", "podman", "gpg"])
/** Commands that run another command; it is judged instead. */
const WRAPPERS = new Set(["sudo", "doas", "env", "nice", "nohup", "timeout", "ionice", "stdbuf", "command", "exec", "time"])
const WRAPPER_VALUES: Record<string, string[]> = {
  sudo: ["-u", "-g", "-C", "-h", "-p", "-r", "-t", "-U", "-D"],
  env: ["-u", "-C", "-S"],
  timeout: ["-s", "-k"],
  nice: ["-n"],
  ionice: ["-c", "-n", "-p"],
  stdbuf: ["-i", "-o", "-e"],
}
const SSH_VALUES = new Set(["-b", "-c", "-D", "-E", "-e", "-F", "-I", "-i", "-J", "-L", "-l", "-m", "-O", "-o", "-p", "-Q", "-R", "-S", "-W", "-w", "-B"])

/** The command a wrapper runs: its name and arguments with the wrapper's own taken off. */
function unwrap(name: string, args: string[]): { base: string; args: string[] } {
  let base = baseCommandName(name)
  let rest = args
  for (let hop = 0; hop < 4 && WRAPPERS.has(base); hop++) {
    const values = WRAPPER_VALUES[base] ?? []
    let i = 0
    let positional = base === "timeout" ? 1 : 0
    while (i < rest.length) {
      const a = rest[i] ?? ""
      if (values.includes(a)) i += 2
      else if (a.startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(a)) i++
      else if (positional > 0) {
        positional--
        i++
      }
      else break
    }
    if (i >= rest.length) return { base: "", args: [] }
    base = baseCommandName(rest[i] ?? "")
    rest = rest.slice(i + 1)
  }
  return { base, args: rest }
}

/** The forms a word may name a path in: itself, after = or @ (a store's file argument), after : (scp's host:path). */
function variants(word: string): string[] {
  const out = [word]
  const eq = word.indexOf("=")
  if (eq >= 0) out.push(word.slice(eq + 1))
  for (const v of [...out]) {
    if (v.startsWith("@")) out.push(v.slice(1))
    const colon = /^[A-Za-z0-9._-]+(@[A-Za-z0-9._-]+)?:(\/.*)$/.exec(v)
    if (colon?.[2]) out.push(colon[2])
  }
  return out
}

/** One ssh segment's host and remote command, or undefined when it has none. */
function sshTarget(seg: Segment): { host: string; remote: string; remoteArgs: string[] } | undefined {
  if (baseCommandName(seg.name) !== "ssh") return undefined
  let i = 0
  while (i < seg.args.length) {
    const a = seg.args[i] ?? ""
    if (SSH_VALUES.has(a)) i += 2
    else if (a.startsWith("-")) i++
    else break
  }
  const dest = seg.args[i]
  if (!dest) return undefined
  const remoteArgs = seg.args.slice(i + 1)
  const remote = remoteArgs.join(" ")
  if (!remote) return undefined
  const host = dest.replace(/^ssh:\/\//, "").replace(/^[^@]*@/, "").replace(/:\d+$/, "").toLowerCase()
  return { host, remote, remoteArgs }
}

interface Context {
  where: string
  a: ShellAnalysis
  /** For an ssh context: where the ssh command's own output goes, judged in the context it runs in. */
  outer?: { seg: Segment; index: number; ctx: Context }
}

/** Whether a stream of the contents, from segment `from` on, stays inside programs and never reaches a readable place. */
function staysInPrograms(ctx: Context, from: number): boolean {
  const segs = ctx.a.segments
  let i = from
  for (;;) {
    const seg = segs[i]
    if (!seg) return false
    if (seg.outputs?.length) return false
    if (!seg.pipesOut) {
      // The end of the pipeline: its output is shown, unless it is a program that consumes what it is given.
      if (i === from) {
        // Inside an ssh command, the contents leave with ssh's own output: judged from the ssh command on.
        if (ctx.outer) return staysInPrograms(ctx.outer.ctx, ctx.outer.index)
        return false
      }
      const { base } = unwrap(seg.name, seg.args)
      if (!base || seg.dynamic || READ_OUT.has(base) || READERS.has(base) || GREP.has(base)) return false
      return true
    }
    const next = segs[i + 1]
    if (!next) return false
    const { base } = unwrap(next.name, next.args)
    if (!base || next.dynamic || READ_OUT.has(base) || READERS.has(base) || GREP.has(base)) return false
    i++
  }
}

/** grep's and rg's options that take a value, so the value is not mistaken for the pattern. */
const GREP_VALUES = new Set(["-A", "-B", "-C", "-m", "-d", "-D", "-g", "-t", "-T", "-j", "-M", "--max-count", "--context", "--glob", "--type"])

/** A grep's patterns, the files it reads patterns from, and the files it searches. */
export function grepParts(args: string[]): { patterns: string[]; patternFiles: string[]; files: string[] } {
  const patterns: string[] = []
  const patternFiles: string[] = []
  const positionals: string[] = []
  let explicit = false
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? ""
    if (a === "--") {
      positionals.push(...args.slice(i + 1))
      break
    }
    if (a === "-e" || a === "--regexp") {
      patterns.push(args[i + 1] ?? "")
      explicit = true
      i++
    } else if (a.startsWith("--regexp=")) {
      patterns.push(a.slice(9))
      explicit = true
    } else if (a === "-f" || a === "--file") {
      patternFiles.push(args[i + 1] ?? "")
      explicit = true
      i++
    } else if (a.startsWith("--file=")) {
      patternFiles.push(a.slice(7))
      explicit = true
    } else if (GREP_VALUES.has(a)) i++
    else if (a.startsWith("-") && a !== "-") continue
    else positionals.push(a)
  }
  if (!explicit && positionals.length) patterns.push(positionals.shift()!)
  return { patterns, patternFiles, files: positionals }
}

/** How one segment uses one path it names, or why it cannot be judged. */
function useIn(ctx: Context, index: number, path: string, asInput: boolean, asOutput: boolean): SecretUse | string {
  const seg = ctx.a.segments[index]!
  if (asOutput) return "it writes to the file"
  if (seg.dynamic) return "the command has a variable or substitution in it"
  const { base, args } = unwrap(seg.name, seg.args)
  if (!base) return "the command could not be read"
  if (asInput) {
    // `program < file`: the contents go into the program.
    if (READERS.has(base)) return staysInPrograms(ctx, index) ? "pipe" : "read-out"
    if (READ_OUT.has(base) || GREP.has(base)) return "read-out"
    if (REFERENCE.has(base)) return "reference"
    // A program that takes its input and does its work with it, such as a secret store reading a value.
    return "pipe"
  }
  if (GREP.has(base)) {
    const g = grepParts(args)
    if (g.patternFiles.some((p) => variants(p).includes(path)) || g.files.some((p) => variants(p).includes(path))) return "read-out"
    return "reference"
  }
  if (REFERENCE.has(base)) return "reference"
  if (READERS.has(base)) return staysInPrograms(ctx, index) ? "pipe" : "read-out"
  if (READ_OUT.has(base)) return "read-out"
  if (STORES.has(base)) return "pipe"
  return `Codehouse does not know what ${base} does with a file`
}

/**
 * How a call uses the files the secrets globs match. `listed` are the paths of the exceptions that could apply. Every
 * word that names a secrets file must be one of them and be used in a way judged for certain; otherwise the call is
 * unclassifiable.
 */
export async function classifyUses(call: ToolCall, cwd: string, secretGlobs: readonly string[], listed: readonly string[]): Promise<Classified> {
  const isSecret = compileGlobs(secretGlobs)
  const names = (word: string) => variants(word).some((v) => v !== "" && (isSecret(lexicalResolve(v, cwd).key) || isSecret(v.replace(/\\/g, "/").toLowerCase())))
  const listedAs = (word: string) => variants(word).find((v) => listed.some((p) => pathMatches(p, v)))
  /** A grep pattern naming a listed file by its end (api.key, homarr/api.key): the listed path. */
  const patternOf = (word: string) => {
    const w = word.replace(/\\(.)/g, "$1").replace(/^\^|\$$/g, "")
    if (w.length < 3) return undefined
    return listed.find((p) => !/[*?]/.test(p) && (p === w || p.endsWith(`/${w}`)))
  }
  const input = (call.input ?? {}) as Record<string, unknown>
  const str = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : undefined)

  // File tools, on this computer.
  if (call.toolName === "Read") {
    const p = str("file_path")
    const hit = p ? listedAs(p) : undefined
    return hit ? { ok: true, uses: [{ path: hit, use: "read-out", where: "local" }] } : { ok: false, why: "it reads a secrets file no exception lists" }
  }
  if (call.toolName === "Grep" || call.toolName === "Glob") {
    const uses: UseFound[] = []
    for (const [k, use] of [["pattern", "reference"], ["glob", "reference"], ["path", call.toolName === "Grep" ? "read-out" : "reference"]] as const) {
      const v = str(k)
      if (!v || !names(v)) continue
      const hit = k === "path" ? listedAs(v) : (listedAs(v) ?? patternOf(v))
      if (!hit) return { ok: false, why: `its ${k} names a secrets file no exception lists` }
      uses.push({ path: hit, use, where: "local" })
    }
    return uses.length ? { ok: true, uses } : { ok: false, why: "it names a secrets file in a way Codehouse cannot judge" }
  }
  if (call.toolName !== "Bash") return { ok: false, why: `${call.toolName} calls are not covered by secret exceptions` }

  const command = str("command")
  if (!command) return { ok: false, why: "the command is missing" }
  const top = await analyseBash(command)
  const contexts: Context[] = [{ where: "local", a: top }]
  const remoteArgs = new Set<string>()
  for (let i = 0; i < top.segments.length; i++) {
    const t = sshTarget(top.segments[i]!)
    if (!t) continue
    if (top.segments[i]!.dynamic) return { ok: false, why: "the ssh command has a variable or substitution in it" }
    // Only the remote command is judged inside; ssh's own options (an identity file, say) are judged here.
    for (const a of t.remoteArgs) remoteArgs.add(a)
    contexts.push({ where: t.host, a: await analyseBash(t.remote), outer: { seg: top.segments[i]!, index: i, ctx: contexts[0]! } })
  }

  const uses: UseFound[] = []
  for (const ctx of contexts) {
    const f = ctx.a.flags
    if (ctx.a.parseError) return { ok: false, why: "the command could not be parsed" }
    if (f.heredoc || f.evalDynamic || f.evalStatic || f.pipeToShell || f.encodedCommand || f.invokeExpression || f.dynamicInvocation)
      return { ok: false, why: "the command builds or hides what it runs" }
    if (ctx.a.pwshPayloads.length) return { ok: false, why: "the command starts PowerShell" }

    // Every word that names a secrets file must be listed (or be a grep pattern for one), and be found as a use below.
    const named = ctx.a.tokens
      .filter((t) => !(ctx.where === "local" && remoteArgs.has(t.value)) && names(t.value))
      .map((t) => {
        if (t.dynamic) return undefined
        return listedAs(t.value) ?? patternOf(t.value)
      })
    if (named.some((n) => n === undefined)) return { ok: false, why: "it names a secrets file no exception lists, or names one through a variable" }
    const pending = new Set(named.filter((n): n is string => n !== undefined))

    for (let i = 0; i < ctx.a.segments.length; i++) {
      const seg = ctx.a.segments[i]!
      const ssh = ctx.where === "local" ? sshTarget(seg) : undefined
      // The ssh command itself: its remote command was judged as its own context; its own words (an identity file,
      // say) are words of this context, checked above like any other.
      if (ssh) continue
      const words: Array<{ w: string; input: boolean; output: boolean }> = [
        ...seg.args.map((w) => ({ w, input: false, output: false })),
        ...(seg.inputs ?? []).map((w) => ({ w, input: true, output: false })),
        ...(seg.outputs ?? []).map((w) => ({ w, input: false, output: true })),
      ]
      const unwrapped = unwrap(seg.name, seg.args)
      const patterns = GREP.has(unwrapped.base) ? grepParts(unwrapped.args).patterns : []
      for (const { w, input: asIn, output: asOut } of words) {
        if (!names(w)) continue
        if (!asIn && !asOut && patterns.includes(w) && !seg.dynamic) {
          const p = listedAs(w) ?? patternOf(w)
          if (!p) return { ok: false, why: "it searches for a secrets file no exception lists" }
          uses.push({ path: p, use: "reference", where: ctx.where })
          pending.delete(p)
          continue
        }
        const hit = listedAs(w)
        if (!hit) return { ok: false, why: "it names a secrets file no exception lists" }
        const use = useIn(ctx, i, hit, asIn, asOut)
        if (!["reference", "pipe", "read-out"].includes(use)) return { ok: false, why: String(use) }
        uses.push({ path: hit, use: use as SecretUse, where: ctx.where })
        pending.delete(hit)
      }
    }
    if (pending.size) return { ok: false, why: "it names a secrets file somewhere Codehouse cannot judge" }
  }
  return uses.length ? { ok: true, uses } : { ok: false, why: "it names no secrets file Codehouse could find" }
}
