import type { Nodes, Root } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'
import { splitFrontMatter } from './frontmatter'
import { encodeUrl, isAbsolute, isExternal, relativeFrom, resolveFrom } from './paths'

const parser = unified().use(remarkParse).use(remarkGfm)

/**
 * "Save as" into another folder: keep images, links and includes pointing at
 * the same files, touching nothing else in the text.
 */
export function rebaseMarkdown(markdown: string, fromPath: string, toPath: string): string {
  const { frontMatter, body } = splitFrontMatter(markdown)
  const edits: { at: number; length: number; url: string }[] = []
  visit(parser.parse(body) as Root, (node: Nodes) => {
    if (node.type !== 'link' && node.type !== 'image' && node.type !== 'definition') return
    if (isExternal(node.url) || isAbsolute(node.url)) return
    const file = resolveFrom(fromPath, node.url)
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (!file || start === undefined || end === undefined) return
    const at = body.slice(start, end).lastIndexOf(node.url)
    if (at < 0) return
    const suffix = /[?#].*$/.exec(node.url)?.[0] ?? ''
    edits.push({
      at: start + at,
      length: node.url.length,
      url: encodeUrl(relativeFrom(toPath, file)) + suffix,
    })
  })
  let out = body
  for (const { at, length, url } of edits.sort((a, b) => b.at - a.at)) {
    out = out.slice(0, at) + url + out.slice(at + length)
  }
  return frontMatter + out
}
