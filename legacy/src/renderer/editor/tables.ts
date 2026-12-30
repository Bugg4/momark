import { tableSchema } from '@milkdown/kit/preset/gfm'
import { $remark } from '@milkdown/kit/utils'
import { remarkTables } from '../../core/tables'

export const tablesRemark = $remark('momarkTables', () => remarkTables)

/** Tables remember whether they are made to fit the page. */
export const fittableTableSchema = tableSchema.extendSchema((previous) => (ctx) => {
  const base = previous(ctx)
  return {
    ...base,
    attrs: { ...base.attrs, fit: { default: false, validate: 'boolean' } },
    parseDOM: [{ tag: 'table', getAttrs: (dom: HTMLElement) => ({ fit: dom.hasAttribute('data-fit') }) }],
    toDOM: (node) => ['table', node.attrs.fit ? { 'data-fit': '' } : {}, ['tbody', 0]],
    parseMarkdown: {
      ...base.parseMarkdown,
      runner: (state, node, type) => {
        const align = node.align
        const fit = (node.data as { fit?: boolean } | undefined)?.fit ?? false
        const rows = (node.children ?? []).map((row, i) => ({ ...row, align, isHeader: i === 0 }))
        state.openNode(type, { fit }).next(rows).closeNode()
      },
    },
    toMarkdown: {
      ...base.toMarkdown,
      runner: (state, node) => {
        const align: (string | null)[] = []
        node.firstChild?.forEach((cell) => void align.push(cell.attrs.alignment))
        state.openNode('table', undefined, { align, data: { fit: node.attrs.fit } }).next(node.content).closeNode()
      },
    },
  }
})
