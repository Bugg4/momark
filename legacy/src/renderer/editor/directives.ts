import type { NodeType } from '@milkdown/kit/prose/model'
import { InputRule } from '@milkdown/kit/prose/inputrules'
import { $inputRule, $nodeSchema, $remark } from '@milkdown/kit/utils'
import { remarkBreaks } from '../../core/breaks'
import { remarkImages } from '../../core/images'
import { INCLUDE_KEYWORD, remarkDirectives } from '../../core/directives'

export const directivesRemark = $remark('momarkDirectives', () => remarkDirectives)

export const breaksRemark = $remark('momarkBreaks', () => remarkBreaks)
export const imagesRemark = $remark('momarkImages', () => remarkImages)

export const includeSchema = $nodeSchema('include', () => ({
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  attrs: { label: { default: '' }, url: { default: '' } },
  parseDOM: [
    {
      tag: 'div[data-include]',
      getAttrs: (dom) => ({ url: dom.dataset.include, label: dom.dataset.label }),
    },
  ],
  toDOM: (node) => ['div', { 'data-include': node.attrs.url, 'data-label': node.attrs.label }],
  parseMarkdown: {
    match: (node) => node.type === 'include',
    runner: (state, node, type) => void state.addNode(type, { label: node.label, url: node.url }),
  },
  toMarkdown: {
    match: (node) => node.type.name === 'include',
    runner: (state, node) => {
      state
        .openNode('paragraph')
        .addNode('text', undefined, INCLUDE_KEYWORD)
        .openNode('link', undefined, { url: node.attrs.url, title: null })
        .addNode('text', undefined, node.attrs.label)
        .closeNode()
        .closeNode()
    },
  },
}))

export const tocSchema = $nodeSchema('toc', () => ({
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  parseDOM: [{ tag: 'nav[data-toc]' }],
  toDOM: () => ['nav', { 'data-toc': '' }],
  parseMarkdown: {
    match: (node) => node.type === 'toc',
    runner: (state, _node, type) => void state.addNode(type),
  },
  toMarkdown: {
    match: (node) => node.type.name === 'toc',
    // As an html node, so the square brackets are not escaped.
    runner: (state) => void state.addNode('html', undefined, '[toc]'),
  },
}))

/** Typing [toc] in an empty top-level paragraph inserts the contents. */
export const tocInputRule = $inputRule((ctx) => {
  const type: NodeType = tocSchema.type(ctx)
  return new InputRule(/^\[toc\]$/i, (state, _match, start) => {
    const $start = state.doc.resolve(start)
    if ($start.depth !== 1) return null
    const paragraph = state.schema.nodes.paragraph!.create()
    return state.tr.replaceWith($start.before(), $start.after(), [type.create(), paragraph])
  })
})
