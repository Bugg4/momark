import type { Root } from 'mdast'
import { visit } from 'unist-util-visit'
import { splitFrontMatter } from './frontmatter'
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

/** Find everything a table of contents may list, following imported chapters. */
export async function readOutline(
  markdown: string,
  path: string | null,
  read: (path: string) => Promise<string | null>,
): Promise<OutlineItem[]> {
  async function collect(tree: Root, file: string | null, chain: string[], at: (offset: number) => number) {
    const chapter = chain.length > 1 ? file : null
    const parts: (OutlineItem | Promise<OutlineItem[]>)[] = []
    visit(tree, (node) => {
      const place = { offset: at(node.position?.start.offset ?? 0), chapter }
      if (node.type === 'heading') {
        const omitted = node.data?.omitFromToc ?? false
        parts.push({ kind: 'heading', text: headingText(node), depth: node.depth, omitted, ...place })
      } else if (node.type === 'image' || node.type === 'imageReference') {
        parts.push({ kind: 'figure', text: figureLabel(node), ...place })
      } else if (node.type === 'toc') {
        if (!chapter) parts.push({ kind: 'contents', text: '', ...place })
      } else if (node.type === 'include') {
        parts.push(include(resolveFrom(file, node.url), chain, place.offset))
      }
    })
    return (await Promise.all(parts)).flat()
  }

  async function include(file: string | null, chain: string[], offset: number): Promise<OutlineItem[]> {
    if (!file || chain.includes(pathKey(file))) return []
    const text = await read(file)
    if (text === null) return []
    return collect(parseMarkdown(splitFrontMatter(text).body), file, [...chain, pathKey(file)], () => offset)
  }

  const { frontMatter, body } = splitFrontMatter(markdown)
  const chain = [path ? pathKey(path) : '']
  const items = await collect(parseMarkdown(body), path, chain, (offset) => frontMatter.length + offset)
  numberItems(items, readSettings(frontMatter).numbering)
  return items
}
