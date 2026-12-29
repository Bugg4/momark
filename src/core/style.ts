import type { Image, Parents, Table } from 'mdast'
import { gfmTableToMarkdown } from 'mdast-util-gfm-table'
import { toString } from 'mdast-util-to-string'
import { defaultHandlers, type Handle, type Info, type State } from 'mdast-util-to-markdown'
import type { Options } from 'remark-stringify'
import { writeImageTag } from './images'
import { headingComments } from './omissions'
import { FIT_COMMENT } from './tables'
import { writeUnderline } from './underline'

const writeAligned = gfmTableToMarkdown().handlers!.table!
const writeCompact = gfmTableToMarkdown({ tablePipeAlign: false }).handlers!.table!
/** Longest cell, in characters, for which lining up the columns still helps reading the source. */
const ALIGNED_CELL = 80

const writeTable: Handle = (node: Table, parent, state, info) => {
  const isLong = node.children.some((row) => row.children.some((cell) => toString(cell).length > ALIGNED_CELL))
  return (isLong ? writeCompact : writeAligned)(node, parent, state, info)
}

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
      headingComments(node) + defaultHandlers.heading(node, parent, state, info),
    underline: writeUnderline,
    break: (node, parent, state, info) =>
      state.stack.includes('tableCell') ? '<br>' : defaultHandlers.break(node, parent, state, info),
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
