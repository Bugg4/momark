import type { Ctx } from '@milkdown/kit/ctx'
import { toggleMark } from '@milkdown/kit/prose/commands'
import { InputRule } from '@milkdown/kit/prose/inputrules'
import { $inputRule, $markSchema, $remark } from '@milkdown/kit/utils'
import { remarkUnderline } from '../../core/underline'

export const underlineRemark = $remark('momarkUnderline', () => remarkUnderline)

export const underlineSchema = $markSchema('underline', () => ({
  attrs: { tag: { default: 'ins', validate: 'string' } },
  parseDOM: [
    { tag: 'ins' },
    { tag: 'u', getAttrs: () => ({ tag: 'u' }) },
    { style: 'text-decoration', getAttrs: (value) => (/\bunderline\b/.test(value) ? null : false) },
  ],
  toDOM: (mark) => [mark.attrs.tag, 0],
  parseMarkdown: {
    match: (node) => node.type === 'underline',
    runner: (state, node, type) => {
      state.openMark(type, { tag: node.tag }).next(node.children).closeMark(type)
    },
  },
  toMarkdown: {
    match: (mark) => mark.type.name === 'underline',
    runner: (state, mark) => void state.withMark(mark, 'underline', undefined, { tag: mark.attrs.tag }),
  },
}))

export const toggleUnderline = (ctx: Ctx) => toggleMark(underlineSchema.type(ctx))

/** Typing the closing tag underlines what is between the two. */
export const underlineInputRule = $inputRule(
  (ctx) =>
    new InputRule(/<(u|ins)>([^<>]+)<\/\1>$/i, (state, [, tag, text], start, end) => {
      const mark = underlineSchema.type(ctx).create({ tag: tag!.toLowerCase() })
      const from = start + tag!.length + 2
      const tr = state.tr.addMark(from, from + text!.length, mark)
      return tr
        .delete(from + text!.length, end)
        .delete(start, from)
        .removeStoredMark(mark.type)
    }),
)
