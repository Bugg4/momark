import type { Html, Nodes, Parent, Root } from 'mdast'
import { visit } from 'unist-util-visit'

/**
 * A table that is too wide scrolls sideways. This comment on the line above it
 * makes its text wrap instead, even inside words, so that all of it is in view.
 */
export const FIT_COMMENT = '<!-- momark: fit table -->'
const FIT = /^<!--\s*momark:\s*fit table\s*-->$/i

declare module 'mdast' {
  interface TableData {
    fit?: boolean
  }
}

const isFitComment = (node: Nodes): node is Html => node.type === 'html' && FIT.test(node.value.trim())

/** Remark plugin: replace the comment by a flag on the table. STRINGIFY_OPTIONS writes it back. */
export function remarkTables() {
  return (tree: Root) =>
    visit(tree, (node) => {
      if ('children' in node) fold(node)
    })
}

function fold(parent: Parent) {
  parent.children = parent.children.filter((node, i) => {
    const next = parent.children[i + 1]
    if (next?.type !== 'table' || !isFitComment(node)) return true
    next.data = { ...next.data, fit: true }
    if (node.position && next.position) next.position = { start: node.position.start, end: next.position.end }
    return false
  })
}
