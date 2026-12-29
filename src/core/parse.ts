import type { Heading, Image, ImageReference, Root } from 'mdast'
import { toString } from 'mdast-util-to-string'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { remarkBreaks } from './breaks'
import { remarkDirectives } from './directives'
import { remarkImages } from './images'
import { remarkOmissions } from './omissions'
import { remarkTables } from './tables'
import { remarkUnderline } from './underline'

const parser = unified().use(remarkParse).use(remarkGfm)

/** Parse Markdown, without front matter, including MoMark's additions. */
export function parseMarkdown(body: string): Root {
  const tree = parser.parse(body)
  remarkDirectives()(tree)
  remarkOmissions()(tree)
  remarkImages()(tree)
  remarkTables()(tree)
  remarkBreaks()(tree)
  remarkUnderline()(tree)
  return tree
}

export const headingText = (node: Heading) => toString(node, { includeImageAlt: false, includeHtml: false })

export const figureLabel = (node: Image | ImageReference) =>
  node.alt || ('title' in node && node.title) || ''
