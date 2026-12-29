import type { HeadingData } from 'mdast'
import { headingSchema } from '@milkdown/kit/preset/commonmark'
import { $remark } from '@milkdown/kit/utils'
import { remarkOmissions } from '../../core/omissions'
import { t } from '../i18n'

export const omissionsRemark = $remark('momarkOmissions', () => remarkOmissions)

/** Headings remember whether they are left out of the contents, or of the numbers. */
export const omittableHeadingSchema = headingSchema.extendSchema((previous) => (ctx) => {
  const base = previous(ctx)
  return {
    ...base,
    attrs: {
      ...base.attrs,
      omitted: { default: false, validate: 'boolean' },
      unnumbered: { default: false, validate: 'boolean' },
    },
    parseDOM: base.parseDOM?.map((rule) => ({
      ...rule,
      getAttrs: (dom: HTMLElement) => ({
        ...(rule.getAttrs?.(dom as never) || {}),
        omitted: dom.hasAttribute('data-omitted'),
        unnumbered: dom.hasAttribute('data-unnumbered'),
      }),
    })),
    toDOM: (node) => {
      const [tag, attrs, content] = base.toDOM!(node) as unknown as [string, Record<string, unknown>, 0]
      const mark = node.attrs.omitted ? { 'data-omitted': '', title: t('tocExcluded') } : {}
      return [tag, { ...attrs, ...mark, 'data-unnumbered': node.attrs.unnumbered ? '' : null }, content]
    },
    parseMarkdown: {
      ...base.parseMarkdown,
      runner: (state, node, type) => {
        const { omitFromToc = false, unnumbered = false } = (node.data ?? {}) as HeadingData
        state.openNode(type, { level: node.depth, omitted: omitFromToc, unnumbered }).next(node.children).closeNode()
      },
    },
    toMarkdown: {
      ...base.toMarkdown,
      runner: (state, node) => {
        const { content, lastChild } = node
        const text = lastChild?.type.name === 'hardbreak' ? content.cut(0, content.size - 1) : content
        const data = { omitFromToc: node.attrs.omitted, unnumbered: node.attrs.unnumbered }
        state.openNode('heading', undefined, { depth: node.attrs.level, data }).next(text).closeNode()
      },
    },
  }
})
