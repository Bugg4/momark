import type { Root } from 'mdast'
import { visit } from 'unist-util-visit'

/**
 * Remark plugin: <br> is a line break. It is the only way to have one in the
 * cell of a table, which has to stay on one line; see STRINGIFY_OPTIONS.
 */
export function remarkBreaks() {
  return (tree: Root) =>
    visit(tree, 'html', (node, index, parent) => {
      const isInline = parent && ['paragraph', 'heading', 'tableCell', 'emphasis', 'strong', 'delete', 'link', 'underline'].includes(parent.type)
      if (!isInline || !/^<br\s*\/?>$/i.test(node.value)) return
      parent.children.splice(index!, 1, { type: 'break', position: node.position })
    })
}
