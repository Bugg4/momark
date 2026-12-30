import type { PhrasingContent } from 'mdast'
import type {} from '../../core/underline'
import type { ModelImage, ModelNode } from './model'

type Format = 'underline' | 'strong' | 'emphasis' | 'delete'

/** Text and what surrounds it, before it becomes a tree. */
export type Piece =
  | { kind: 'text'; text: string; formats: Format[]; link: string | null }
  | { kind: 'node'; node: PhrasingContent; link: string | null }

export interface InlineContext {
  /** null for pictures that are only decoration. */
  picture(image: ModelImage): PhrasingContent | null
  footnote(noteType: string, noteId: string): PhrasingContent | null
  /** Address of a place in the document. */
  anchor(name: string): string | null
}

const SUPERSCRIPT = Object.fromEntries([...'0123456789+-=()ni'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ'][i]!]))
const SUBSCRIPT = Object.fromEntries([...'0123456789+-=()'].map((c, i) => [c, [...'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎'][i]!]))

/** Markdown has no small raised text: use the characters that look like it, if there are for all of it. */
function shift(text: string, alignment: string) {
  const table = alignment === 'superscript' ? SUPERSCRIPT : alignment === 'subscript' ? SUBSCRIPT : null
  if (!table || ![...text].every((character) => table[character])) return text
  return [...text].map((character) => table[character]).join('')
}

/** Flatten the contents of a paragraph. */
export function readPieces(nodes: ModelNode[], context: InlineContext): Piece[] {
  const pieces: Piece[] = []
  const visit = (node: ModelNode, formats: Format[], link: string | null, transform: (text: string) => string) => {
    switch (node.type) {
      case 'text': {
        const text = transform(node.value).replace(/[\u00a0\u2002\u2009]/g, ' ').replace(/[\u00ad\u200b]/g, '')
        if (text) pieces.push({ kind: 'text', text, formats, link })
        return
      }
      case 'tab':
        pieces.push({ kind: 'text', text: '\t', formats, link })
        return
      case 'break':
        if (node.breakType === 'line') pieces.push({ kind: 'node', node: { type: 'break' }, link: null })
        return
      case 'image': {
        const picture = context.picture(node)
        if (picture) pieces.push({ kind: 'node', node: picture, link })
        return
      }
      case 'noteReference': {
        const reference = context.footnote(node.noteType, node.noteId)
        if (reference) pieces.push({ kind: 'node', node: reference, link: null })
        return
      }
      case 'run': {
        const own: Format[] = []
        if (node.isBold) own.push('strong')
        if (node.isItalic) own.push('emphasis')
        if (node.isStrikethrough) own.push('delete')
        if (node.isUnderline && !link) own.push('underline')
        const next = (text: string) =>
          shift(node.isAllCaps ? text.toLocaleUpperCase() : text, node.verticalAlignment)
        for (const inner of node.children) visit(inner, own, link, next)
        return
      }
      case 'hyperlink': {
        const address = node.href ?? (node.anchor ? context.anchor(node.anchor) : null)
        for (const inner of node.children) visit(inner, formats, address, transform)
        return
      }
      default:
        if ('children' in node) for (const inner of node.children ?? []) visit(inner, formats, link, transform)
    }
  }
  for (const node of nodes) visit(node, [], null, (text) => text)
  return pieces
}

export const plainText = (pieces: Piece[]) =>
  pieces.map((piece) => (piece.kind === 'text' ? piece.text : piece.node.type === 'break' ? '\n' : '')).join('')

/** Remove a format that all of the text has, where it would say nothing. */
export function dropUniform(pieces: Piece[], formats: Format[]): Piece[] {
  const texts = pieces.filter((piece) => piece.kind === 'text' && piece.text.trim())
  const uniform = formats.filter((f) => texts.every((piece) => piece.kind === 'text' && piece.formats.includes(f)))
  if (!uniform.length) return pieces
  return pieces.map((piece) =>
    piece.kind === 'text' ? { ...piece, formats: piece.formats.filter((f) => !uniform.includes(f)) } : piece,
  )
}

const sameFormat = (a: Piece, b: Piece) =>
  a.kind === 'text' && b.kind === 'text' && a.link === b.link && a.formats.join() === b.formats.join()

/** One piece for each stretch of the same format, with tidy spaces. */
function normalize(pieces: Piece[]): Piece[] {
  const merged: Piece[] = []
  const add = (piece: Piece) => {
    if (piece.kind === 'text' && !piece.text) return
    const last = merged.at(-1)
    if (last?.kind === 'text' && piece.kind === 'text' && sameFormat(last, piece)) last.text += piece.text
    else merged.push({ ...piece })
  }
  // The format of spaces cannot be seen, and Markdown does not allow it at the ends.
  for (const piece of pieces) {
    if (piece.kind !== 'text') add(piece)
    else if (piece.text.trim()) add(piece)
    else {
      const last = merged.at(-1)
      add({ ...piece, formats: last?.kind === 'text' ? last.formats : [] })
    }
  }

  const split: Piece[] = []
  merged.forEach((piece, i) => {
    if (piece.kind !== 'text' || (!piece.formats.length && !piece.link)) return split.push(piece)
    const [, before, middle, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(piece.text)!
    let core = middle!
    // "**Note:**text" would not be read as bold: leave the colon out of it.
    let tail = after!
    const next = merged[i + 1]
    if (!tail && next?.kind === 'text' && /^[\p{L}\p{N}]/u.test(next.text) && piece.formats.length) {
      const [, text, punctuation] = /^([\s\S]*?)([\s\p{P}\p{S}]*)$/u.exec(core)!
      if (text) [core, tail] = [text, punctuation!]
    }
    // What is between two parts of a link belongs to it.
    const linkWith = (other: Piece | undefined) => (other?.link === piece.link ? piece.link : null)
    const plain = { kind: 'text' as const, formats: [] }
    if (before) split.push({ ...plain, text: before, link: linkWith(merged[i - 1]) })
    if (core) split.push({ ...piece, text: core })
    if (tail) split.push({ ...plain, text: tail, link: linkWith(next) })
    return undefined
  })

  const tidy: Piece[] = []
  for (const piece of split) {
    const last = tidy.at(-1)
    if (piece.kind === 'text' && last?.kind === 'text' && sameFormat(last, piece)) last.text += piece.text
    else tidy.push({ ...piece })
  }
  for (const [i, piece] of tidy.entries()) {
    if (piece.kind !== 'text') continue
    piece.text = piece.text.replace(/\s+/g, ' ')
    const previous = tidy[i - 1]
    const next = tidy[i + 1]
    if (!previous || (previous.kind === 'node' && previous.node.type === 'break')) piece.text = piece.text.trimStart()
    if (previous?.kind === 'text' && previous.text.endsWith(' ')) piece.text = piece.text.trimStart()
    if (!next || (next.kind === 'node' && next.node.type === 'break')) piece.text = piece.text.trimEnd()
  }
  const result = tidy.filter((piece) => piece.kind !== 'text' || piece.text)
  const isBreak = (piece: Piece | undefined) => piece?.kind === 'node' && piece.node.type === 'break'
  while (isBreak(result[0])) result.shift()
  while (isBreak(result.at(-1))) result.pop()
  return result
}

/** Build the tree: links outside, then bold, italic and strikethrough. */
export function toPhrasing(pieces: Piece[]): PhrasingContent[] {
  const nest = (items: Piece[], order: Format[]): PhrasingContent[] => {
    const [format, ...rest] = order
    if (!format) return items.map((p) => (p.kind === 'text' ? { type: 'text', value: p.text } : p.node))
    const has = (piece: Piece) => piece.kind === 'text' && piece.formats.includes(format)
    const out: PhrasingContent[] = []
    for (let i = 0; i < items.length; ) {
      let end = i + 1
      while (end < items.length && has(items[end]!) === has(items[i]!)) end++
      const inner = nest(items.slice(i, end), rest)
      if (has(items[i]!)) {
        out.push(format === 'underline' ? { type: format, tag: 'ins', children: inner } : { type: format, children: inner })
      }
      else out.push(...inner)
      i = end
    }
    return out
  }
  const items = normalize(pieces)
  const out: PhrasingContent[] = []
  for (let i = 0; i < items.length; ) {
    const { link } = items[i]!
    let end = i + 1
    while (end < items.length && items[end]!.link === link) end++
    const inner = nest(items.slice(i, end), ['underline', 'strong', 'emphasis', 'delete'])
    if (link) out.push({ type: 'link', url: link, children: inner as never })
    else out.push(...inner)
    i = end
  }
  return out
}
