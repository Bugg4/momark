import type { Heading, Html, Nodes, Parent, Root } from 'mdast'
import { visit } from 'unist-util-visit'

/**
 * Written on the line above a heading to leave it out of the contents. Being
 * next to the heading, it survives any change to its text or level. Other
 * programs (e.g. Markdown All in One) use the same comment.
 */
export const OMIT_COMMENT = '<!-- omit from toc -->'
const OMIT = /^<!--\s*omit (?:from|in) toc\s*-->$/i

declare module 'mdast' {
  interface HeadingData {
    omitFromToc?: boolean
  }
}

const isOmitComment = (node: Nodes | undefined): node is Html =>
  node?.type === 'html' && OMIT.test(node.value.trim())

/**
 * Remark plugin: replace the comments, above or at the end of a heading, by a
 * flag on it. STRINGIFY_OPTIONS writes them back.
 */
export function remarkOmissions() {
  return (tree: Root) =>
    visit(tree, (node) => {
      if (node.type === 'heading') foldTrailing(node)
      else if ('children' in node) foldAbove(node)
    })
}

function foldAbove(parent: Parent) {
  parent.children = parent.children.filter((node, i) => {
    const next = parent.children[i + 1]
    if (next?.type !== 'heading' || !isOmitComment(node)) return true
    next.data = { ...next.data, omitFromToc: true }
    if (node.position && next.position) next.position = { start: node.position.start, end: next.position.end }
    return false
  })
}

function foldTrailing(heading: Heading) {
  if (!isOmitComment(heading.children.at(-1))) return
  heading.children.pop()
  heading.data = { ...heading.data, omitFromToc: true }
  const last = heading.children.at(-1)
  if (last?.type === 'text') last.value = last.value.trimEnd()
}
