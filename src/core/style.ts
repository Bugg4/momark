import type { Image, Parents } from 'mdast'
import { gfmTableToMarkdown } from 'mdast-util-gfm-table'
import { defaultHandlers, type Info, type State } from 'mdast-util-to-markdown'
import type { Options } from 'remark-stringify'
import { writeImageTag } from './images'
import { OMIT_COMMENT } from './omissions'
import { FIT_COMMENT } from './tables'

const writeTable = gfmTableToMarkdown().handlers!.table!

const isResized = (node: Image) => Boolean(node.data?.width)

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
    table: (node, parent, state, info) =>
      (node.data?.fit ? `${FIT_COMMENT}\n` : '') + writeTable(node, parent, state, info),
    image: Object.assign(
      (node: Image, parent: Parents | undefined, state: State, info: Info) =>
        isResized(node) ? writeImageTag(node, parent) : defaultHandlers.image(node, parent, state, info),
      // First character, which the text before may need to know.
      { peek: (node: Image) => (isResized(node) ? '<' : '!') },
    ),
  },
}
