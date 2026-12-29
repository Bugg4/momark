import type { Root } from 'mdast'
import { visit } from 'unist-util-visit'
import { splitFrontMatter } from './frontmatter'
import type { ImportNode } from './imports'
import { figureLabel, headingText, parseMarkdown } from './parse'
import { pathKey, resolveFrom } from './paths'
import { readSettings } from './settings'
import { numberItems, type TocItem } from './toc'

export type OutlineItem = TocItem & {
  /** Where it is in the main document's text; for chapters, where they are imported. */
  offset: number
  /** File it comes from, null for the main document. */
  chapter: string | null
}

export interface DocumentOutline {
  items: OutlineItem[]
  imports: ImportNode[]
}

/** Find everything a table of contents may list, following imported chapters, and the tree of these. */
export async function readOutline(
  markdown: string,
  path: string | null,
  read: (path: string) => Promise<string | null>,
): Promise<DocumentOutline> {
  async function collect(
    tree: Root,
    file: string | null,
    chain: string[],
    at: (offset: number) => number,
  ): Promise<DocumentOutline> {
    const chapter = chain.length > 1 ? file : null
    const parts: (OutlineItem | Promise<OutlineItem[]>)[] = []
    const imports: ImportNode[] = []
    visit(tree, (node) => {
      const place = { offset: at(node.position?.start.offset ?? 0), chapter }
      if (node.type === 'heading') {
        const omitted = node.data?.omitFromToc ?? false
        const unnumbered = node.data?.unnumbered ?? false
        parts.push({ kind: 'heading', text: headingText(node), depth: node.depth, omitted, unnumbered, ...place })
      } else if (node.type === 'image' || node.type === 'imageReference') {
        parts.push({ kind: 'figure', text: figureLabel(node), ...place })
      } else if (node.type === 'toc') {
        if (!chapter) parts.push({ kind: 'contents', text: '', ...place })
      } else if (node.type === 'include') {
        const entry: ImportNode = { label: node.label, url: node.url, from: file, problem: null, children: [] }
        imports.push(entry)
        parts.push(include(entry, resolveFrom(file, node.url), chain, place.offset))
      }
    })
    return { items: (await Promise.all(parts)).flat(), imports }
  }

  async function include(entry: ImportNode, file: string | null, chain: string[], offset: number) {
    const isLoop = file !== null && chain.includes(pathKey(file))
    const text = file === null || isLoop ? null : await read(file)
    if (file === null || text === null) {
      entry.problem = isLoop ? 'loop' : 'missing'
      return []
    }
    const tree = parseMarkdown(splitFrontMatter(text).body)
    const { items, imports } = await collect(tree, file, [...chain, pathKey(file)], () => offset)
    entry.children = imports
    return items
  }

  const { frontMatter, body } = splitFrontMatter(markdown)
  const chain = [path ? pathKey(path) : '']
  const outline = await collect(parseMarkdown(body), path, chain, (offset) => frontMatter.length + offset)
  numberItems(outline.items, readSettings(frontMatter).numbering)
  return outline
}
