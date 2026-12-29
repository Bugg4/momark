import { isPattern, type Numbering } from './numbering'
import { DEFAULT_TOC_OPTIONS, type TocOptions } from './toc'

/**
 * What a document says about how it is shown, in its front matter. All of it is
 * under one key, not to clash with what other programs keep there, and only what
 * differs from the defaults is written:
 *
 *   momark:
 *     font: Georgia
 *     justify: true
 *     toc-depth: 3
 *     toc-self: true
 *     toc-images: true
 *     heading-numbering: 1.2.3
 *     heading-numbering-from: 2
 */
export interface DocumentSettings {
  /** A font of the system, or null for the usual one. */
  font: string | null
  /** Both sides of the text are straight. */
  justify: boolean
  toc: TocOptions
  numbering: Numbering | null
}

export const DEFAULT_SETTINGS: DocumentSettings = { font: null, justify: false, toc: DEFAULT_TOC_OPTIONS, numbering: null }

const KEYS = [
  'font',
  'justify',
  'toc-depth',
  'toc-self',
  'toc-images',
  'heading-numbering',
  'heading-numbering-from',
]
const ENTRY = /^[ \t]+([\w-]+)[ \t]*:[ \t]*(.*?)[ \t]*$/

/** Without quotes and comments. */
function readValue(text: string): string {
  const quoted = /^(["'])(.*?)\1(?:[ \t]+#.*)?$/.exec(text)
  return quoted ? quoted[2]! : text.replace(/(^|[ \t]+)#.*$/, '')
}

const writeValue = (text: string) => (/^[a-z][\w .+-]*$/i.test(text) ? text : `"${text}"`)

interface Parts {
  /** The first line, and the last with what follows it. */
  open: string
  close: string
  before: string[]
  /** The indented lines under `momark:`. */
  own: string[]
  after: string[]
}

function split(frontMatter: string): Parts {
  const match = /^(---[ \t]*\n)((?:[^\n]*\n)*?)((?:---|\.\.\.)[ \t]*(?:\n+|$))$/.exec(frontMatter)
  if (!match) return { open: '---\n', close: '---\n\n', before: [], own: [], after: [] }
  const [, open, body, close] = match as unknown as [string, string, string, string]
  const lines = body.split('\n').slice(0, -1)
  const start = lines.findIndex((line) => /^momark[ \t]*:/.test(line))
  if (start < 0) return { open, close, before: lines, own: [], after: [] }
  let end = start + 1
  while (end < lines.length && /^[ \t]/.test(lines[end]!)) end++
  return { open, close, before: lines.slice(0, start), own: lines.slice(start + 1, end), after: lines.slice(end) }
}

export function readSettings(frontMatter: string): DocumentSettings {
  const values = new Map<string, string>()
  for (const line of split(frontMatter).own) {
    const [, key, value] = ENTRY.exec(line) ?? []
    if (key) values.set(key, readValue(value!))
  }
  const level = (key: string, otherwise: number) => {
    const value = values.get(key) ?? ''
    return /^[1-6]$/.test(value) ? Number(value) : otherwise
  }
  const pattern = values.get('heading-numbering') ?? ''
  return {
    font: values.get('font') || null,
    justify: values.get('justify') === 'true',
    toc: {
      maxDepth: level('toc-depth', DEFAULT_TOC_OPTIONS.maxDepth),
      includeSelf: values.get('toc-self') === 'true',
      includeFigures: values.get('toc-images') === 'true',
    },
    numbering: isPattern(pattern) ? { pattern, from: level('heading-numbering-from', 1) } : null,
  }
}

/** Change only MoMark's settings, leaving the rest of the front matter as it is. */
export function writeSettings(frontMatter: string, { font, justify, toc, numbering }: DocumentSettings): string {
  const { open, close, before, own, after } = split(frontMatter)
  const values: string[] = []
  if (font) values.push(`font: ${writeValue(font.replace(/["\\\p{Cc}]/gu, ''))}`)
  if (justify) values.push('justify: true')
  if (toc.maxDepth !== DEFAULT_TOC_OPTIONS.maxDepth) values.push(`toc-depth: ${toc.maxDepth}`)
  if (toc.includeSelf) values.push('toc-self: true')
  if (toc.includeFigures) values.push('toc-images: true')
  if (numbering) {
    values.push(`heading-numbering: ${numbering.pattern}`, `heading-numbering-from: ${numbering.from}`)
  }
  // Comments, and settings of a later version of the program.
  const unknown = own.filter((line) => !KEYS.includes(ENTRY.exec(line)?.[1] ?? ''))
  const indent = /^[ \t]+/.exec(own[0] ?? '')?.[0] ?? '  '
  const block = [...values.map((value) => indent + value), ...unknown]
  const lines = [...before, ...(block.length ? ['momark:', ...block] : []), ...after]
  return lines.some((line) => line.trim()) ? `${open}${lines.join('\n')}\n${close}` : ''
}
