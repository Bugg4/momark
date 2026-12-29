import type { Html, Image, Parent, Root, RootContent } from 'mdast'
import { visit } from 'unist-util-visit'

/**
 * Markdown cannot say how large a picture is, but it may contain HTML: a resized
 * picture is written as <img src="…" alt="…" width="300">, which other programs
 * (GitHub too) understand. The rest stays ![…](…).
 */
declare module 'mdast' {
  interface ImageData {
    /** In pixels. */
    width?: number | null
  }
}

const TAG = /^<img((?:\s+[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))+)\s*\/?>$/i
const ATTRIBUTE = /([a-z]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi
/** Tags with anything else are left alone, not to lose it. */
const KNOWN = ['src', 'alt', 'title', 'width', 'height']

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }

const decode = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (all, decimal, hex, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? all
    const code = decimal ? Number(decimal) : Number.parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
  })

/** Also escapes what would end a table cell or a line. */
export const encodeAttribute = (text: string) =>
  text.replace(/[&<>"|\n\r]/g, (character) => `&#${character.charCodeAt(0)};`)

export interface ImageTag {
  url: string
  alt: string
  title: string
  width: number | null
  /** The address as written, and where it is in the tag. */
  source: { at: number; raw: string }
}

export function readImageTag(html: string): ImageTag | null {
  const attributes = TAG.exec(html.trim())?.[1]
  if (!attributes) return null
  const values = new Map<string, string>()
  let source = { at: 0, raw: '' }
  const start = html.indexOf(attributes)
  for (const match of attributes.matchAll(ATTRIBUTE)) {
    const name = match[1]!.toLowerCase()
    if (!KNOWN.includes(name) || values.has(name)) return null
    const raw = match[2] ?? match[3] ?? match[4] ?? ''
    values.set(name, decode(raw))
    if (name === 'src') source = { at: start + match.index + match[0].lastIndexOf(raw), raw }
  }
  const width = values.get('width')
  // Percentages and the like.
  if (!values.get('src') || (width !== undefined && !/^[1-9]\d{0,4}(px)?$/.test(width))) return null
  return {
    url: values.get('src')!,
    alt: values.get('alt') ?? '',
    title: values.get('title') ?? '',
    width: width === undefined ? null : Number.parseInt(width, 10),
    source,
  }
}

const INLINE_PARENTS = ['paragraph', 'heading', 'tableCell', 'emphasis', 'strong', 'delete', 'link', 'linkReference', 'underline']

/** Remark plugin: turn <img> tags into pictures. */
export function remarkImages() {
  return (tree: Root) =>
    visit(tree, 'html', (node: Html, index, parent) => {
      const tag = readImageTag(node.value)
      if (!tag || !parent) return
      const { url, alt, title, width } = tag
      const image: Image = { type: 'image', url, alt, title, data: { width }, position: node.position }
      const isInline = INLINE_PARENTS.includes(parent.type)
      const block: RootContent = isInline
        ? image
        : { type: 'paragraph', children: [image], position: node.position }
      ;(parent as Parent).children.splice(index!, 1, block)
      return index! + 1
    })
}

/** Write a picture that has a width of its own. */
export function writeImageTag(node: Image, parent: Parent | undefined): string {
  const attributes = [`src="${encodeAttribute(node.url)}"`, `alt="${encodeAttribute(node.alt ?? '')}"`]
  if (node.title) attributes.push(`title="${encodeAttribute(node.title)}"`)
  attributes.push(`width="${node.data!.width}"`)
  // A tag alone on the first line of a paragraph would turn the lines after it
  // into raw HTML. It does not if the tag itself takes two lines.
  const next = parent?.children[1]
  const breaksLine =
    parent?.type === 'paragraph' &&
    parent.children[0] === node &&
    next?.type === 'text' &&
    /^[ \t]*\n/.test(next.value)
  return `<img${breaksLine ? '\n' : ' '}${attributes.join(' ')}>`
}
