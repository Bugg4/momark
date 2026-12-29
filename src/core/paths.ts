/**
 * Path helpers that understand both Windows and POSIX paths, whatever the OS we
 * run on. They are pure so the sandboxed renderer can use them too.
 * Markdown always uses forward slashes, so relative results do as well.
 */

const DRIVE = /^[a-zA-Z]:[\\/]/
const UNC = /^[\\/]{2}[^\\/]/
const SCHEME = /^[a-zA-Z][a-zA-Z\d+.-]+:/ // two or more letters, so "C:" is not a scheme

interface Split {
  root: string
  parts: string[]
  windows: boolean
}

function split(path: string): Split {
  if (DRIVE.test(path)) {
    return { root: path.slice(0, 2) + '\\', parts: pieces(path.slice(3), true), windows: true }
  }
  if (UNC.test(path)) {
    const [host = '', share = '', ...rest] = pieces(path.slice(2), true)
    return { root: `\\\\${host}\\${share}\\`, parts: rest, windows: true }
  }
  return { root: '/', parts: pieces(path, false), windows: false }
}

function pieces(path: string, windows: boolean): string[] {
  const out: string[] = []
  for (const part of path.split(windows ? /[\\/]+/ : /\/+/)) {
    if (part === '..') out.pop()
    else if (part && part !== '.') out.push(part)
  }
  return out
}

const join = ({ root, windows }: Split, parts: string[]) => root + parts.join(windows ? '\\' : '/')

export const isAbsolute = (path: string) => DRIVE.test(path) || UNC.test(path) || path.startsWith('/')

/** True for https:, mailto:, data:… and for in-page #anchors: anything that is not a file. */
export const isExternal = (url: string) => url.startsWith('#') || SCHEME.test(url)

export function decodeUrl(url: string): string {
  try {
    return decodeURIComponent(url)
  } catch {
    return url
  }
}

/** Encode only what would break a Markdown link; accents stay readable in source view. */
export const encodeUrl = (path: string) =>
  path.replace(/[%\s()<>#?]/g, (c) =>
    c === '(' ? '%28' : c === ')' ? '%29' : encodeURIComponent(c),
  )

/**
 * Resolve a file URL written inside `fromFile`. Returns null when it cannot be
 * resolved or would silently contact another computer (a UNC path in a
 * downloaded document could leak Windows credentials).
 */
export function resolveFrom(fromFile: string | null, url: string): string | null {
  const target = decodeUrl(url.replace(/[?#].*$/, ''))
  if (!target) return null
  const base = fromFile ? split(fromFile) : null
  if (UNC.test(target)) {
    const resolved = split(target)
    if (!base || base.root.toLowerCase() !== resolved.root.toLowerCase()) return null
    return join(resolved, resolved.parts)
  }
  if (DRIVE.test(target) || (target.startsWith('/') && !base?.windows)) {
    const resolved = split(target)
    return join(resolved, resolved.parts)
  }
  if (!base) return null
  const own = target.startsWith('/') ? [] : base.parts.slice(0, -1)
  const all = pieces([...own, target].join('/'), base.windows)
  return join(base, all)
}

/** Relative path from one file to another, or the absolute path if on another drive. */
export function relativeFrom(fromFile: string, toFile: string): string {
  const from = split(fromFile)
  const to = split(toFile)
  const same = (a = '', b = '') => (from.windows ? a.toLowerCase() === b.toLowerCase() : a === b)
  if (from.windows !== to.windows || !same(from.root, to.root)) return toFile.replace(/\\/g, '/')
  const dir = from.parts.slice(0, -1)
  let shared = 0
  while (shared < dir.length && shared < to.parts.length - 1 && same(dir[shared], to.parts[shared])) shared++
  return [...dir.slice(shared).map(() => '..'), ...to.parts.slice(shared)].join('/')
}

export const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path
export const stem = (path: string) => baseName(path).replace(/\.[^.]+$/, '')

/** Key for "is this the same file?" checks; Windows paths ignore case. */
export const pathKey = (path: string) => (split(path).windows ? path.toLowerCase() : path)
