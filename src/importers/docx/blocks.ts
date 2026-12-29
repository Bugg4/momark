import type { AlignType, BlockContent, FootnoteDefinition, Heading, Image, List, ListItem, PhrasingContent, RootContent } from 'mdast'
import GithubSlugger from 'github-slugger'
import { headingText } from '../../core/parse'
import type { ImportedImage, ImportNoteKind } from '../types'
import type { ImportedHeading } from './headings'
import { dropUniform, type InlineContext, type Piece, plainText, readPieces, toPhrasing } from './inline'
import type { ModelDocument, ModelImage, ModelNode } from './model'
import { type Extras, MARK, type ParagraphInfo } from './package'
import { buildTable, cellsOf, rowsOf } from './tables'

type Paragraph = Extract<ModelNode, { type: 'paragraph' }>

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
}
/** Title of a table of contents made by hand: MoMark's has its own. */
const CONTENTS_TITLE = /^(sommario|indice|indice generale|contents|table of contents|summary)$/i

const PLAIN: ParagraphInfo = {
  heading: null,
  list: null,
  isContents: false,
  isContentsTitle: false,
  isTitle: false,
  isQuote: false,
  isCode: false,
  continuesItem: false,
}

/** Lists typed by hand: a bullet, or a dash, and a space. */
const TYPED_BULLET = /^([\s\u2003]*)([•●▪■◦○·✓✔➢➤❖]|[-–](?=\s))\s*(?=\S)/

const SILENT: InlineContext = { picture: () => null, footnote: () => null, anchor: () => null, note: () => {} }

interface OpenList {
  list: List
  level: number
  key: string
}

export class BlockBuilder {
  readonly images: ImportedImage[] = []
  readonly headings: ImportedHeading[] = []
  readonly notes: Map<ImportNoteKind, number>
  private readonly footnotes: FootnoteDefinition[] = []
  private readonly footnoteIds = new Map<string, string>()
  /** Pictures used more than once are saved once. */
  private readonly pictures = new Map<ModelImage, Image>()
  private readonly floating = new WeakSet<ModelImage | PhrasingContent>()
  /** Heading that each bookmark of the document is in. */
  private readonly anchors = new Map<string, Heading>()
  private hasContents = false

  constructor(
    private readonly model: ModelDocument,
    private readonly extras: Extras,
  ) {
    this.notes = extras.notes
  }

  async build(): Promise<RootContent[]> {
    await this.loadPictures()
    const blocks = this.blocks(this.model.children)
    // Notes may have notes in turn; the list grows while it is read.
    this.resolveLinks([...blocks, ...this.footnotes])
    return [...blocks, ...this.footnotes]
  }

  private note = (kind: ImportNoteKind) => void this.notes.set(kind, (this.notes.get(kind) ?? 0) + 1)

  private async loadPictures() {
    const images: ModelImage[] = []
    const collect = (nodes: ModelNode[]) => {
      for (const node of nodes) {
        if (node.type === 'image') images.push(node)
        else if ('children' in node && node.children) collect(node.children)
      }
    }
    collect(this.model.children)
    const saved = new Map<string, string>()
    for (const image of images) {
      const info = this.extras.pictures.get(image.altText ?? '') ?? this.extras.oldPictures.shift()
      const data = new Uint8Array(await image.readAsBuffer())
      const content = Buffer.from(data).toString('base64')
      let name = saved.get(content)
      if (!name) {
        name = `image-${this.images.length + 1}`
        saved.set(content, name)
        const extension = EXTENSIONS[image.contentType]
        // Drawings of old Windows programs: kept, but nothing here can show them.
        if (!extension) this.note('pictureFormat')
        this.images.push({ name, data, extension: extension ?? image.contentType.replace(/^.*[/-]/, '') })
      }
      const alt = (info?.alt ?? '').replace(/\s+/g, ' ').trim()
      this.pictures.set(image, { type: 'image', url: name, alt, title: null, data: { width: info?.width ?? null } })
      if (info?.isFloating) this.floating.add(image)
    }
  }

  private readonly context: InlineContext = {
    picture: (image) => {
      const node = structuredClone(this.pictures.get(image) ?? null)
      if (node && this.floating.has(image)) this.floating.add(node)
      return node
    },
    footnote: (noteType, noteId) => {
      const body = this.model.notes.resolve({ noteType, noteId })?.body
      if (!body) return null
      const key = `${noteType} ${noteId}`
      let identifier = this.footnoteIds.get(key)
      if (!identifier) {
        identifier = String(this.footnoteIds.size + 1)
        this.footnoteIds.set(key, identifier)
        const definition: FootnoteDefinition = { type: 'footnoteDefinition', identifier, label: identifier, children: [] }
        this.footnotes.push(definition)
        const children = this.blocks(body) as BlockContent[]
        definition.children = children.length ? children : [{ type: 'paragraph', children: [] }]
      }
      return { type: 'footnoteReference', identifier, label: identifier }
    },
    // Resolved when all headings are known.
    anchor: (name) => `${MARK}${name}`,
    note: this.note,
  }

  private infoOf(paragraph: Paragraph): ParagraphInfo {
    const find = (nodes: ModelNode[]): ParagraphInfo | undefined => {
      for (const node of nodes) {
        if (node.type === 'bookmarkStart') {
          const info = this.extras.paragraphs.get(node.name)
          if (info) return info
        }
      }
      return undefined
    }
    return find(paragraph.children) ?? PLAIN
  }

  blocks(nodes: ModelNode[]): RootContent[] {
    const out: RootContent[] = []
    let open: OpenList[] = []

    const addItem = (level: number, ordered: boolean, key: string, start: number, content: PhrasingContent[]) => {
      while (open.length && open.at(-1)!.level > level) open.pop()
      let current = open.at(-1)
      const isSame = current?.level === level && current.list.ordered === ordered && (!ordered || current.key === key)
      if (current?.level === level && !isSame) {
        open.pop()
        current = open.at(-1)
      }
      if (!isSame) {
        const list: List = { type: 'list', ordered, spread: false, children: [], ...(ordered && { start }) }
        const parent = current?.list.children.at(-1)
        if (parent) parent.children.push(list)
        else out.push(list)
        current = { list, level, key }
        open.push(current)
      }
      const item: ListItem = { type: 'listItem', spread: false, children: [{ type: 'paragraph', children: content }] }
      current!.list.children.push(item)
    }

    for (const node of nodes) {
      if (node.type === 'table') {
        open = []
        out.push(...this.table(node))
        continue
      }
      if (node.type !== 'paragraph') {
        // A picture on its own, beside the paragraph it was tied to.
        const content = toPhrasing(readPieces([node], this.context))
        if (!content.length) continue
        open = []
        out.push({ type: 'paragraph', children: content })
        continue
      }

      const info = this.infoOf(node)
      if (info.isContents) {
        if (!this.hasContents) out.push({ type: 'html', value: '[toc]' })
        this.hasContents = true
        continue
      }
      if (info.isContentsTitle || CONTENTS_TITLE.test(plainText(readPieces(node.children, SILENT)).trim())) continue
      let pieces = readPieces(node.children, this.context)
      const text = plainText(pieces)
      if (!text.trim()) {
        const content = toPhrasing(pieces)
        if (!content.length) continue
        open = []
        out.push({ type: 'paragraph', children: content })
        continue
      }

      if (info.heading !== null || info.isTitle) {
        open = []
        out.push(...this.heading(node, info, pieces))
        continue
      }
      if (info.isCode) {
        open = []
        const last = out.at(-1)
        const code = text.replace(/\s+$/, '')
        if (last?.type === 'code') last.value += `\n${code}`
        else out.push({ type: 'code', value: code })
        continue
      }
      const item = info.continuesItem && open.at(-1)?.list.children.at(-1)
      if (item) {
        item.children.push({ type: 'paragraph', children: toPhrasing(pieces) })
        item.spread = true
        continue
      }
      const typed = info.list ? null : TYPED_BULLET.exec(text)
      if (info.list) {
        const { key, level, ordered, number } = info.list
        addItem(level, ordered, key, number, toPhrasing(pieces))
        continue
      }
      if (typed) {
        pieces = dropStart(pieces, typed[0].length)
        const level = typed[1]!.split('\u2003').length - 1
        addItem(level, false, 'typed', 1, toPhrasing(pieces))
        continue
      }
      open = []
      // Pictures beside the text go before it.
      const beside = pieces.filter((piece) => this.isBeside(piece))
      if (beside.length) {
        pieces = pieces.filter((piece) => !beside.includes(piece))
        out.push({ type: 'paragraph', children: toPhrasing(beside) })
      }
      const paragraph: RootContent = { type: 'paragraph', children: toPhrasing(pieces) }
      out.push(info.isQuote ? { type: 'blockquote', children: [paragraph] } : paragraph)
    }
    return out
  }

  private isBeside = (piece: Piece) =>
    piece.kind === 'node' && this.floating.has(piece.node)

  private heading(node: Paragraph, info: ParagraphInfo, pieces: Piece[]): RootContent[] {
    const pictures = pieces.filter((piece) => piece.kind === 'node' && piece.node.type === 'image')
    const words = pieces
      .filter((piece) => !pictures.includes(piece))
      .map((piece): Piece =>
        piece.kind === 'node' && piece.node.type === 'break'
          ? { kind: 'text', text: ' ', formats: [], link: null }
          : piece,
      )
    const depth = info.isTitle ? 0 : Math.min(info.heading!, 6)
    const heading: Heading = {
      type: 'heading',
      // Level 0 is the title: see `nestUnderTitle`.
      depth: depth as Heading['depth'],
      children: toPhrasing(dropUniform(words, ['strong', 'emphasis'])),
    }
    this.headings.push({ node: heading, number: info.list })
    for (const child of node.children) if (child.type === 'bookmarkStart') this.anchors.set(child.name, heading)
    const out: RootContent[] = [heading]
    if (pictures.length) out.push({ type: 'paragraph', children: toPhrasing(pictures) })
    return out
  }

  private table(table: ModelNode & { type: 'table' }): RootContent[] {
    const rows = rowsOf(table)
    if (!rows.length) return []
    // A table with one column is a frame around some text.
    if (rows.every((row) => cellsOf(row).length <= 1)) {
      const content = rows.flatMap((row) => cellsOf(row).flatMap((cell) => this.blocks(cell.children)))
      return content.length ? [{ type: 'blockquote', children: content as BlockContent[] }] : []
    }
    let hasText = false
    const built = buildTable(
      table,
      (cell, isHeader) => {
        const { pieces, align } = this.cell(cell.children)
        const children = toPhrasing(isHeader ? dropUniform(pieces, ['strong']) : pieces)
        hasText ||= children.length > 0
        return { children, align }
      },
      () => this.note('mergedCells'),
    )
    return hasText ? [built] : []
  }

  /** All that is in a cell, on one line: paragraphs and items become lines in it. */
  private cell(nodes: ModelNode[]): { pieces: Piece[]; align: AlignType } {
    const pieces: Piece[] = []
    const aligns: (string | null)[] = []
    const visit = (node: ModelNode) => {
      if (node.type === 'table' || node.type === 'tableRow' || node.type === 'tableCell') {
        node.children.forEach(visit)
        return
      }
      const own = readPieces(node.type === 'paragraph' ? node.children : [node], this.context)
      if (!own.some((piece) => piece.kind === 'node' || piece.text.trim())) return
      if (pieces.length) pieces.push({ kind: 'node', node: { type: 'break' }, link: null })
      if (node.type === 'paragraph') {
        aligns.push(node.alignment)
        const { list } = this.infoOf(node)
        const mark = list && (list.ordered ? `${list.number}. ` : '• ')
        if (mark) pieces.push({ kind: 'text', text: mark, formats: [], link: null })
      }
      pieces.push(...own)
    }
    nodes.forEach(visit)
    const [first] = aligns
    const same = aligns.every((align) => align === first)
    return { pieces, align: same && (first === 'center' || first === 'right') ? first : null }
  }

  /** Links to places in the document work if the place is a heading. */
  private resolveLinks(blocks: RootContent[]) {
    const slugger = new GithubSlugger()
    const slugs = new Map(this.headings.map(({ node }) => [node, slugger.slug(headingText(node))]))
    const visit = (parent: { children?: unknown[] }) => {
      if (!parent.children) return
      parent.children = parent.children.flatMap((child) => {
        const node = child as PhrasingContent & { children?: unknown[] }
        visit(node)
        if (node.type !== 'link' || !node.url.startsWith(MARK)) return [node]
        const heading = this.anchors.get(node.url.slice(MARK.length))
        if (!heading) return node.children
        node.url = `#${slugs.get(heading)}`
        return [node]
      })
    }
    visit({ children: blocks })
  }
}

function dropStart(pieces: Piece[], length: number): Piece[] {
  let left = length
  return pieces.map((piece) => {
    if (piece.kind !== 'text' || left <= 0) return piece
    const text = piece.text.slice(left)
    left -= piece.text.length - text.length
    return { ...piece, text }
  })
}
