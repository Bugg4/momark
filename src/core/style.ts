import { defaultHandlers } from 'mdast-util-to-markdown'
import type { Options } from 'remark-stringify'
import { OMIT_COMMENT } from './omissions'

/** How MoMark writes Markdown, shared by the editor and the exporter. */
export const STRINGIFY_OPTIONS: Options = {
  bullet: '-',
  emphasis: '*',
  strong: '*',
  rule: '-',
  fences: true,
  listItemIndent: 'one',
  handlers: {
    // Written as one block: Milkdown can only leave the rest of a file
    // untouched if every block of the document gives one block of Markdown.
    heading: (node, parent, state, info) =>
      (node.data?.omitFromToc ? `${OMIT_COMMENT}\n` : '') +
      defaultHandlers.heading(node, parent, state, info),
  },
}
