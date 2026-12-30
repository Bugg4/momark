import type { Nodes, Root } from 'mdast'
import { SKIP, visit } from 'unist-util-visit'
import { splitFrontMatter } from './frontmatter'
import { parseMarkdown } from './parse'

/**
 * A place in a document that means the same in its source and on the formatted
 * page: a block of text, counted from the start, and a character of what can be
 * read in it. Both sides count the same blocks: paragraphs, headings, code,
 * table cells, and the lines of imports and contents.
 */
export interface Place {
  block: number
  offset: number
  /** On an empty line before the block. */
  before?: boolean
}

interface SourceBlock {
  from: number
  to: number
  /** Where each character of the text starts and ends in the source. */
  starts: number[]
  ends: number[]
}

/** Find each character of `value` in the source it was read from. */
function align(source: string, at: number, value: string, block: SourceBlock) {
  let i = 0
  for (let n = 0; n < value.length; n++) {
    const character = value[n]!
    let length = 1
    const entity = source[i] === '&' ? /^&#?\w+;/.exec(source.slice(i, i + 40)) : null
    if (entity && !value.startsWith(entity[0], n)) length = entity[0].length
    else if (source[i] === '\\' && source[i + 1] === character) length = 2
    else if (source[i] !== character) {
      // Something the text does not have, such as the ">" of a quote.
      i = source.indexOf(character, i)
      if (i < 0) return
    }
    block.starts.push(at + i)
    block.ends.push(at + i + length)
    i += length
  }
}

const isBlock = (node: Nodes) =>
  ['paragraph', 'heading', 'code', 'tableCell', 'include', 'toc'].includes(node.type) ||
  ((node.type === 'listItem' || node.type === 'blockquote') && !node.children.length)

/** Line breaks in a paragraph, with the spaces before them, are not characters on the page. */
function dropLineBreaks(block: SourceBlock, first: number, value: string) {
  for (const { index, 0: text } of [...value.matchAll(/[ \t]*\n/g)].reverse()) {
    block.starts.splice(first + index, text.length)
    block.ends.splice(first + index, text.length)
  }
}

function readText(body: string, node: Nodes, block: SourceBlock) {
  if (node.type !== 'text' && node.type !== 'inlineCode' && node.type !== 'code') return
  const from = node.position?.start.offset
  const to = node.position?.end.offset
  if (from === undefined || to === undefined) return
  const source = body.slice(from, to)
  const first = block.starts.length
  // Skip the opening "```js" line, or the "`" of code in a line.
  const fence = /^(?:(?:`{3,}|~{3,}).*\n|`+)/.exec(source)
  const skipped = node.type !== 'text' && fence ? fence[0].length : 0
  align(source.slice(skipped), from + skipped, node.value, block)
  if (node.type === 'text') dropLineBreaks(block, first, node.value)
}

function readBlocks(body: string, tree: Root): SourceBlock[] {
  const blocks: SourceBlock[] = []
  const add = (node: Nodes) => {
    const from = node.position?.start.offset ?? blocks.at(-1)?.to ?? 0
    const block: SourceBlock = { from, to: node.position?.end.offset ?? from, starts: [], ends: [] }
    visit(node, (inner: Nodes) => readText(body, inner, block))
    blocks.push(block)
  }
  visit(tree, (node) => {
    if (node.type === 'definition') return SKIP
    if (node.type === 'table') {
      // Rows may leave out their last cells; the page shows them all.
      const width = node.children[0]?.children.length ?? 0
      for (const row of node.children) {
        row.children.forEach(add)
        for (let missing = width - row.children.length; missing > 0; missing--) {
          const to = row.position?.end.offset ?? 0
          blocks.push({ from: to, to, starts: [], ends: [] })
        }
      }
      return SKIP
    }
    if (!isBlock(node)) return
    add(node)
    return SKIP
  })
  return blocks
}

interface Reading {
  markdown: string
  shift: number
  body: string
  blocks: SourceBlock[]
}

let last: Reading | undefined

/** The last one is kept: switching view asks for two places of the same text. */
function read(markdown: string): Reading {
  if (last?.markdown === markdown) return last
  const { frontMatter, body } = splitFrontMatter(markdown)
  last = { markdown, shift: frontMatter.length, body, blocks: readBlocks(body, parseMarkdown(body)) }
  return last
}

/** Where a place is in the source. */
export function placeToSource(markdown: string, { block: index, offset, before }: Place): number {
  const { shift, body, blocks } = read(markdown)
  const block = blocks[index]
  if (!block) return markdown.length
  if (before) return shift + Math.min(body.length, index ? blocks[index - 1]!.to + 1 : 0)
  if (!block.starts.length) {
    const isCell = body[block.from] === '|'
    return shift + (isCell ? Math.min(block.from + 2, block.to) : block.to)
  }
  if (offset <= 0) return shift + block.starts[0]!
  return shift + block.ends[Math.min(offset, block.ends.length) - 1]!
}

/** The place at an offset of the source; the nearest one for characters that are not shown. */
export function sourceToPlace(markdown: string, at: number): Place {
  const { shift, body, blocks } = read(markdown)
  const offset = Math.max(0, at - shift)
  let index = -1
  while (index + 1 < blocks.length && blocks[index + 1]!.from <= offset) index++
  if (index < 0) return { block: 0, offset: 0 }
  const block = blocks[index]!
  if (index === blocks.length - 1 && body.slice(block.to, offset).includes('\n')) {
    return { block: blocks.length, offset: 0 }
  }
  const next = block.starts.findIndex((start) => start >= offset)
  return { block: index, offset: next < 0 ? block.starts.length : next }
}
