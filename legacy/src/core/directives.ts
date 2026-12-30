import type { Link, Paragraph, PhrasingContent, Root, RootContent, Text } from 'mdast'
import { toString } from 'mdast-util-to-string'
import type { Point, Position } from 'unist'

/**
 * MoMark adds two things to standard Markdown, each on a line of its own,
 * outside lists and quotes:
 *
 *   !include [Chapter 1](chapters/one.md)
 *   [toc]
 */
export interface Include {
  type: 'include'
  label: string
  url: string
  position?: Position
}
export interface Toc {
  type: 'toc'
  position?: Position
}

declare module 'mdast' {
  interface RootContentMap {
    include: Include
    toc: Toc
  }
}

export const INCLUDE_KEYWORD = '!include '
const TOC = /^\[toc\]$/i

/** Remark plugin: turn top-level directive lines into `include` and `toc` nodes. */
export function remarkDirectives() {
  return (tree: Root) => {
    tree.children = tree.children.flatMap((node) => (node.type === 'paragraph' ? splitParagraph(node) : [node]))
  }
}

type Line = PhrasingContent[]

function splitParagraph(node: Paragraph): RootContent[] {
  const lines = splitLines(node.children)
  const directives = lines.map(readDirective)
  if (!directives.some(Boolean)) return [node]
  if (lines.length === 1) return [{ ...directives[0]!, position: node.position }]

  const blocks: RootContent[] = []
  let text: Line[] = []
  const flush = () => {
    if (text.length) blocks.push(joinLines(text))
    text = []
  }
  lines.forEach((line, i) => {
    const directive = directives[i]
    if (!directive) return void text.push(line)
    flush()
    blocks.push({ ...directive, position: span(line) })
  })
  flush()
  return blocks
}

function splitLines(children: PhrasingContent[]): Line[] {
  const lines: Line[] = [[]]
  for (const child of children) {
    if (child.type !== 'text') {
      lines.at(-1)!.push(child)
      continue
    }
    let offset = 0
    child.value.split('\n').forEach((value, i) => {
      if (i > 0) lines.push([])
      if (value) lines.at(-1)!.push({ type: 'text', value, position: slicePosition(child, offset, value.length) })
      offset += value.length + 1
    })
  }
  return lines
}

/** Position of part of a text node; unknown if escapes make offsets unreliable. */
function slicePosition({ value, position }: Text, from: number, length: number): Position | undefined {
  const start = position?.start.offset
  const end = position?.end.offset
  if (!position || start === undefined || end === undefined || end - start !== value.length) return undefined
  const point = (at: number): Point => {
    const before = value.slice(0, at).split('\n')
    const column = before.at(-1)!.length + (before.length === 1 ? position.start.column : 1)
    return { line: position.start.line + before.length - 1, column, offset: start + at }
  }
  return { start: point(from), end: point(from + length) }
}

function span(line: Line): Position | undefined {
  const start = line[0]?.position?.start
  const end = line.at(-1)?.position?.end
  return start && end && { start, end }
}

function joinLines(lines: Line[]): Paragraph {
  const children = lines.flatMap((line, i): Line => (i ? [{ type: 'text', value: '\n' }, ...line] : line))
  return { type: 'paragraph', children, position: span(lines.flat()) }
}

function readDirective(line: PhrasingContent[]): Include | Toc | null {
  const [first, second, third] = line
  if (first?.type !== 'text') return null
  if (line.length === 1) return TOC.test(first.value.trim()) ? { type: 'toc' } : null
  const isInclude =
    first.value.trim() === INCLUDE_KEYWORD.trim() &&
    second?.type === 'link' &&
    (!third || (line.length === 3 && third.type === 'text' && !third.value.trim()))
  return isInclude ? { type: 'include', label: toString(second), url: (second as Link).url } : null
}
