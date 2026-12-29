import JSZip from 'jszip'
import type { ImportNoteKind } from '../types'
import { type ListLevel, Styles } from './styles'
import { all, child, children, closest, type Document, type Element, parseXml, writeXml } from './xml'

/** What mammoth does not say about a paragraph. */
export interface ParagraphInfo {
  heading: number | null
  list: { key: string; level: number; ordered: boolean; format: ListLevel; number: number } | null
  /** A line of a table of contents made by Word. */
  isContents: boolean
  /** The title above it. */
  isContentsTitle: boolean
  isTitle: boolean
  isQuote: boolean
  isCode: boolean
  /** Another paragraph of the list item above it. */
  continuesItem: boolean
}

export interface PictureInfo {
  alt: string
  width: number | null
  height: number | null
  /** Beside the text, not in it. */
  isFloating: boolean
}

export interface Extras {
  paragraphs: Map<string, ParagraphInfo>
  pictures: Map<string, PictureInfo>
  /** Drawings of old versions, in order: mammoth does not return their description. */
  oldPictures: PictureInfo[]
  font: string | null
  /** Most of the text is justified. */
  isJustified: boolean
  /** Deepest level of Word's table of contents. */
  contentsDepth: number | null
  notes: Map<ImportNoteKind, number>
}

/** Prefix of the marks left in the file for mammoth to carry along. */
export const MARK = 'momark:'
const EMU_PER_PIXEL = 9525

/**
 * Prepare a .docx for mammoth, which reads its text, formatting, lists, tables
 * and notes, but drops what it has no use for. That is read here, and tied to
 * what mammoth returns by marks: a bookmark in each paragraph, and the
 * description of each picture.
 */
export async function preparePackage(data: Uint8Array): Promise<{ data: Uint8Array; extras: Extras }> {
  const zip = await JSZip.loadAsync(data)
  const read = async (path: string) => {
    const text = await zip.file(path)?.async('string')
    return text === undefined ? undefined : parseXml(text)
  }
  const main = 'word/document.xml'
  const document = await read(main)
  if (!document) throw new Error('word/document.xml')
  const [styles, numbering, theme, relations] = await Promise.all(
    ['word/styles.xml', 'word/numbering.xml', 'word/theme/theme1.xml', 'word/_rels/document.xml.rels'].map(read),
  )
  const targets = new Map(
    (relations ? all(relations, 'Relationship') : []).map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]),
  )

  const book = new Styles(styles, numbering, theme)
  const notes: Extras['notes'] = new Map()
  const note = (kind: ImportNoteKind, count: number) => count && notes.set(kind, (notes.get(kind) ?? 0) + count)

  for (const relation of all(document, 'dgm:relIds')) {
    const target = targets.get(relation.getAttribute('r:dm') ?? '')
    const diagram = target && (await read(`word/${target}`))
    if (diagram) insertDiagram(relation, diagram)
    note('diagrams', 1)
  }
  note('charts', all(document, 'c:chart').length)
  note('equations', all(document, 'm:oMath').length)

  applyStyles(document, book)
  const extras: Extras = {
    paragraphs: markParagraphs(document, book, note),
    ...markPictures(document),
    font: mainFont(document, book),
    isJustified: isJustified(document, book),
    contentsDepth: contentsDepth(document),
    notes,
  }
  zip.file(main, writeXml(document))
  return { data: await zip.generateAsync({ type: 'uint8array', compression: 'STORE' }), extras }
}

const textOf = (element: Element) =>
  all(element, 'w:t')
    .map((node) => node.textContent ?? '')
    .join('')

/** The runs of a paragraph itself, not of text boxes in it. */
const runsOf = (paragraph: Element) =>
  all(paragraph, 'w:r').filter((run) => closest(run, 'w:p') === paragraph && !closest(run, 'mc:Choice'))

/** From the style of the paragraph, or from that of all its text. */
function headingLevel(paragraph: Element, styles: Styles): number | null {
  const level = styles.headingLevel(paragraph)
  if (level !== null) return level
  const runs = runsOf(paragraph).filter((run) => textOf(run).trim())
  const [first, ...others] = runs.map((run) => styles.runHeadingLevel(run))
  return first !== undefined && others.every((other) => other === first) ? first : null
}

/** Mammoth only knows the format that is set on the text itself: write there what styles add. */
function applyStyles(document: Document, styles: Styles) {
  for (const paragraph of all(document, 'w:p')) {
    if (styles.headingLevel(paragraph) !== null) continue
    for (const run of runsOf(paragraph)) {
      for (const name of ['w:b', 'w:i', 'w:strike', 'w:caps']) {
        const own = child(run, 'w:rPr')
        if (child(own, name) || !styles.has(name, run, paragraph)) continue
        const properties = own ?? run.insertBefore(document.createElement('w:rPr'), run.firstChild)
        properties.appendChild(document.createElement(name))
      }
    }
  }
}

function markParagraphs(document: Document, styles: Styles, note: (kind: ImportNoteKind, count: number) => void) {
  const found = new Map<string, ParagraphInfo>()
  const counters = new Map<string, number[]>()
  // Text boxes are there twice, for old and new programs: mammoth reads the old one.
  const paragraphs = all(document, 'w:p').filter((paragraph) => !closest(paragraph, 'mc:Choice'))
  const guess = paragraphs.some((paragraph) => headingLevel(paragraph, styles) !== null && textOf(paragraph).trim())
    ? null
    : guessHeadings(paragraphs, styles)
  if (guess) note('guessedHeadings', guess.size)

  paragraphs.forEach((paragraph, index) => {
    const name = styles.styleName(paragraph)
    const isContentsTitle = /^(toc heading|titolo sommario\d*)$/.test(name)
    const isTitle = name === 'title'
    const place = styles.listPlace(paragraph)
    const format = place && styles.listLevel(place)
    let list: ParagraphInfo['list'] = null
    const isBlankBullet = format?.format === 'bullet' && !format.text.trim()
    if (place && format && !isBlankBullet && format.format !== 'none' && textOf(paragraph).trim()) {
      const key = styles.listKey(place)
      const counts = counters.get(key) ?? []
      counts.length = Math.min(counts.length, place.level + 1)
      counts[place.level] = (counts[place.level] ?? format.start - 1) + 1
      counters.set(key, counts)
      const ordered = format.format !== 'bullet'
      list = { key, level: place.level, ordered, format, number: counts[place.level]! }
    }
    const id = `${MARK}${index}`
    found.set(id, {
      heading: isContentsTitle || isTitle ? null : (guess?.get(paragraph) ?? headingLevel(paragraph, styles)),
      list,
      isContents: /^(toc \d|table of figures)$/.test(name) || isContentsLine(paragraph),
      isContentsTitle,
      isTitle,
      isQuote: /^(intense quote|quote|block text)$/.test(name),
      isCode: /^(source code|html preformatted|preformatted text)$/.test(name),
      continuesItem: isBlankBullet,
    })
    const mark = document.createElement('w:bookmarkStart')
    mark.setAttribute('w:id', `9${index}`)
    mark.setAttribute('w:name', id)
    const properties = child(paragraph, 'w:pPr')
    paragraph.insertBefore(mark, properties ? properties.nextSibling : paragraph.firstChild)
  })
  return found
}

/** "Some title ........ 12", also when it was made by hand. */
function isContentsLine(paragraph: Element) {
  const hasDots = children(child(paragraph, 'w:pPr', 'w:tabs') ?? paragraph).some(
    (tab) => tab.nodeName === 'w:tab' && ['dot', 'middleDot', 'underscore'].includes(tab.getAttribute('w:leader') ?? ''),
  )
  return hasDots && all(paragraph, 'w:tab').length > 0 && /\d\s*$/.test(textOf(paragraph))
}

/**
 * For documents without heading styles: short lines larger than the text, or
 * all in bold, that stand on their own. The largest is a heading 1, and so on.
 */
function guessHeadings(paragraphs: Element[], styles: Styles): Map<Element, number> {
  const sizes = new Map<number, number>()
  for (const paragraph of paragraphs) {
    for (const run of runsOf(paragraph)) {
      const size = styles.size(run, paragraph)
      sizes.set(size, (sizes.get(size) ?? 0) + textOf(run).length)
    }
  }
  const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11

  const candidates = new Map<Element, number>()
  for (const paragraph of paragraphs) {
    const text = textOf(paragraph).trim()
    const runs = runsOf(paragraph).filter((run) => textOf(run).trim())
    if (!text || text.length > 120 || /[.;:,]$/.test(text) || !runs.length) continue
    if (closest(paragraph, 'w:tbl') || closest(paragraph, 'w:txbxContent') || !/\p{L}/u.test(text)) continue
    const format = styles.listPlace(paragraph)
    if (format && styles.listLevel(format)?.format === 'bullet') continue
    const size = Math.min(...runs.map((run) => styles.size(run, paragraph)))
    const isBold = runs.every((run) => styles.has('w:b', run, paragraph))
    if (size >= body * 1.15 || (isBold && size >= body)) candidates.set(paragraph, size + (isBold ? 0.1 : 0))
  }
  const ranks = [...new Set(candidates.values())].sort((a, b) => b - a)
  return new Map([...candidates].map(([paragraph, rank]) => [paragraph, Math.min(ranks.indexOf(rank) + 1, 4)]))
}

/** Tiny pictures, in pixels, are bullets and decoration. */
const ORNAMENT = 32
const isOrnament = ({ width, height }: PictureInfo) => (width ?? ORNAMENT) < ORNAMENT && (height ?? ORNAMENT) < ORNAMENT

function markPictures(document: Document) {
  const pictures = new Map<string, PictureInfo>()
  const oldPictures: PictureInfo[] = []
  const pixels = (value: string | null | undefined) => (Number(value) ? Math.round(Number(value) / EMU_PER_PIXEL) : null)
  for (const drawing of [...all(document, 'wp:inline'), ...all(document, 'wp:anchor')]) {
    const properties = child(drawing, 'wp:docPr')
    const extent = child(drawing, 'wp:extent')
    if (!properties) continue
    const alt = properties.getAttribute('descr') || properties.getAttribute('title') || ''
    const info: PictureInfo = {
      alt,
      width: pixels(extent?.getAttribute('cx')),
      height: pixels(extent?.getAttribute('cy')),
      isFloating: drawing.nodeName === 'wp:anchor',
    }
    const id = `${MARK}${pictures.size}`
    if (isOrnament(info)) all(drawing, 'pic:pic').forEach((picture) => picture.parentNode?.removeChild(picture))
    else pictures.set(id, info)
    properties.setAttribute('descr', id)
  }
  for (const picture of all(document, 'v:imagedata')) {
    const shape = closest(picture, 'v:shape')
    const size = (name: 'width' | 'height') => {
      const pixels = shape && drawnSize(shape, name)
      return pixels ? Math.round(pixels) : null
    }
    const info: PictureInfo = {
      alt: picture.getAttribute('o:title') ?? '',
      width: size('width'),
      height: size('height'),
      isFloating: /position:\s*absolute/.test(shape?.getAttribute('style') ?? ''),
    }
    if (isOrnament(info)) picture.parentNode?.removeChild(picture)
    else if (!closest(picture, 'mc:Choice')) oldPictures.push(info)
  }
  return { pictures, oldPictures }
}

/** Size in pixels of an old drawing. In a group it is relative to the group's own scale. */
function drawnSize(shape: Element, name: 'width' | 'height'): number | null {
  const [, value, unit] =
    new RegExp(`(?:^|;)\\s*${name}:\\s*([\\d.]+)(pt|in|px)?`).exec(shape.getAttribute('style') ?? '') ?? []
  if (!value) return null
  const scale = { pt: 4 / 3, in: 96, px: 1 }[unit ?? '']
  if (scale) return Number(value) * scale
  const group = closest(shape, 'v:group')
  const whole = Number(group?.getAttribute('coordsize')?.split(',')[name === 'width' ? 0 : 1])
  const drawn = group && drawnSize(group, name)
  return whole && drawn ? (Number(value) / whole) * drawn : null
}

/** The font most of the text is in. */
function mainFont(document: Document, styles: Styles): string | null {
  const used = new Map<string, number>()
  for (const paragraph of all(document, 'w:p')) {
    if (closest(paragraph, 'mc:Choice') || styles.headingLevel(paragraph) !== null) continue
    if (/^toc/.test(styles.styleName(paragraph))) continue
    for (const run of runsOf(paragraph)) {
      const font = styles.font(run, paragraph)
      if (font) used.set(font, (used.get(font) ?? 0) + textOf(run).length)
    }
  }
  return [...used].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

function isJustified(document: Document, styles: Styles) {
  let justified = 0
  let total = 0
  for (const paragraph of all(document, 'w:p')) {
    if (closest(paragraph, 'mc:Choice') || closest(paragraph, 'w:tbl')) continue
    const { length } = textOf(paragraph)
    // Shorter ones are titles and items, where it cannot be seen.
    if (length < 120) continue
    total += length
    if (styles.alignment(paragraph) === 'both') justified += length
  }
  return justified > total / 2
}

function contentsDepth(document: Document): number | null {
  for (const field of [...all(document, 'w:instrText'), ...all(document, 'w:fldSimple')]) {
    const code = field.textContent || field.getAttribute('w:instr') || ''
    const depth = /^\s*TOC\b.*\\o\s*"\d-(\d)"/.exec(code)?.[1]
    if (depth) return Number(depth)
  }
  return null
}

/** Write the text of a SmartArt diagram as a list below it. */
function insertDiagram(place: Element, diagram: Document) {
  const paragraph = closest(place, 'w:p')
  if (!paragraph?.parentNode) return
  const texts = new Map<string, string>()
  for (const point of all(diagram, 'dgm:pt')) {
    if (!['node', null, ''].includes(point.getAttribute('type'))) continue
    const text = all(point, 'a:p')
      .map((line) => all(line, 'a:t').map((node) => node.textContent ?? '').join('').trim())
      .filter(Boolean)
      .join(' ')
    texts.set(point.getAttribute('modelId') ?? '', text)
  }
  const links = all(diagram, 'dgm:cxn')
    .filter((link) => ['parOf', null, ''].includes(link.getAttribute('type')))
    .sort((a, b) => Number(a.getAttribute('srcOrd')) - Number(b.getAttribute('srcOrd')))
  const document = paragraph.ownerDocument!
  const next = paragraph.nextSibling
  const seen = new Set<string>()
  const insert = (id: string, level: number) => {
    if (seen.has(id)) return
    seen.add(id)
    const text = texts.get(id)
    if (text) {
      const line = document.createElement('w:p')
      const run = document.createElement('w:r')
      const content = document.createElement('w:t')
      content.setAttribute('xml:space', 'preserve')
      // Recognised as a typed list; see typedBullet in blocks.ts.
      content.appendChild(document.createTextNode(`${'\u2003'.repeat(level)}• ${text}`))
      run.appendChild(content)
      line.appendChild(run)
      paragraph.parentNode!.insertBefore(line, next)
    }
    for (const link of links) {
      if (link.getAttribute('srcId') === id) insert(link.getAttribute('destId') ?? '', text ? level + 1 : level)
    }
  }
  const targets = new Set(links.map((link) => link.getAttribute('destId')))
  for (const id of links.map((link) => link.getAttribute('srcId') ?? '')) if (!targets.has(id)) insert(id, 0)
  for (const id of texts.keys()) insert(id, 0)
}
