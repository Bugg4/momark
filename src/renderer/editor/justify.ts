import { Plugin, PluginKey } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet, type EditorView } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'
import { type Box, breakLines, guessLanguage, type HyphenationLanguage } from '../../core/justify'
import { flushSelection } from './selection'

/** Spaces are set a bit narrower, so that they can also look smaller than usual; see document.css. */
const WORD_SPACING = -0.04
/** A line whose spaces would grow by more than this, in ems, is better left alone. */
const MAX_GROWTH = 0.8
const MIN_WORD = 6
/** Shorter pieces of a word are not worth a hyphen. */
const MIN_START = 3
const MIN_END = 3

type Hyphenate = (text: string) => string

const PATTERNS: Record<HyphenationLanguage, () => Promise<typeof import('hyphen/*')>> = {
  it: () => import('hyphen/it'),
  en: () => import('hyphen/en'),
  fr: () => import('hyphen/fr'),
  de: () => import('hyphen/de'),
  es: () => import('hyphen/es'),
}

/** Something to mark in a paragraph, whose characters are counted as the editor does. */
interface Break {
  /** The last character of a line, or the first of a word that is longer than one. */
  at: number
  length: number
  /** The class that makes it so: see document.css. */
  name: string
}

/** Class of the paragraphs that have their lines. */
const LINES_SET = 'lines-set'

const key = new PluginKey<DecorationSet>('momarkJustify')

/** Line breaks are drawn as classes on single characters: the text is not touched. */
export const justifyBreaks = $prose(
  () =>
    new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, breaks) =>
          (tr.getMeta(key) as DecorationSet | undefined) ?? breaks.map(tr.mapping, tr.doc),
      },
      props: { decorations: (state) => key.getState(state) },
    }),
)

const canvas = document.createElement('canvas').getContext('2d')!
const widths = new Map<string, Map<string, number>>()

function measure(text: string, font: string): number {
  let known = widths.get(font)
  if (!known) widths.set(font, (known = new Map()))
  let width = known.get(text)
  if (width === undefined) {
    canvas.font = font
    width = canvas.measureText(text).width
    if (known.size > 50_000) known.clear()
    known.set(text, width)
  }
  return width
}

/** Something on a line: a character, or a thing as wide as `width`. */
interface Unit {
  text: string
  font: string
  width: number | null
}

/** What a paragraph is made of, in the order and with the counting of the editor. */
function readUnits(paragraph: Element): Unit[] {
  const units: Unit[] = []
  let edge = 0
  const visit = (parent: Element) => {
    const style = getComputedStyle(parent)
    const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const isCode = parent.tagName === 'CODE'
    if (isCode) edge += Number.parseFloat(style.paddingLeft) || 0
    for (const node of parent.childNodes) {
      if (node instanceof Text) {
        for (const text of node.data.split('')) {
          units.push({ text, font, width: null })
          if (edge) units.at(-1)!.width = measure(text, font) + edge
          edge = 0
        }
      } else if (node instanceof Element) {
        if (/ProseMirror-(separator|trailingBreak)/.test(node.className)) continue
        if (node.tagName === 'BR') units.push({ text: '\n', font, width: 0 })
        else if (node.matches('span[data-type="hardbreak"]')) units.push({ text: ' ', font, width: null })
        else if (node.matches('.image, sup, span[data-type], img')) {
          units.push({ text: '\ufffc', font, width: node.getBoundingClientRect().width })
        } else visit(node)
      }
    }
    if (isCode) edge += Number.parseFloat(style.paddingRight) || 0
  }
  visit(paragraph)
  return units
}

function widthOf(units: Unit[], from: number, to: number): number {
  let width = 0
  for (let i = from; i < to; ) {
    const { font, width: own } = units[i]!
    if (own !== null) {
      width += own
      i++
      continue
    }
    let end = i + 1
    while (end < to && units[end]!.font === font && units[end]!.width === null) end++
    let text = ''
    for (let n = i; n < end; n++) text += units[n]!.text
    width += measure(text, font)
    i = end
  }
  return width
}

/** The best breaks for one paragraph. */
function layOut(paragraph: Element, hyphenate: Hyphenate): Break[] {
  const width = paragraph.getBoundingClientRect().width - 0.5
  const units = readUnits(paragraph)
  const fontSize = Number.parseFloat(getComputedStyle(paragraph).fontSize)
  const spacing = WORD_SPACING * fontSize
  const breaks: Break[] = []

  const layOutLines = (from: number, to: number) => {
    const boxes: Box[] = []
    const ends: number[] = []
    const add = (start: number, end: number, after: Box['after'], extra = 0) => {
      boxes.push({ width: widthOf(units, start, end), after, extra })
      ends.push(end)
    }
    for (let i = from; i < to; ) {
      let end = i
      while (end < to && units[end]!.text !== ' ') end++
      let start = i
      for (const cut of cutsOf(units, i, end, hyphenate)) {
        const isMarked = cut.after === 'break'
        add(start, cut.at, cut.after, isMarked ? 0 : measure('-', units[cut.at - 1]!.font))
        start = cut.at
      }
      let next = end
      while (next < to && units[next]!.text === ' ') next++
      const space = next > end ? (measure(' ', units[end]!.font) + spacing) * (next - end) : 0
      add(start, end, next > end ? 'space' : null, space)
      // The break is on the last of the spaces.
      if (next > end) ends[ends.length - 1] = next
      i = next
    }
    boxes.forEach((box, i) => {
      if (box.width <= width) return
      const at = i ? ends[i - 1]! : from
      breaks.push({ at, length: ends[i]! - at - (box.after === 'space' ? 1 : 0), name: 'line-free' })
    })
    let first = 0
    for (const index of breakLines(boxes, width)) {
      const { after } = boxes[index]!
      const name = after === 'space' ? 'line-end' : after === 'hyphen' ? 'line-hyphen' : 'line-break'
      const spaces = boxes.slice(first, index).filter((box) => box.after === 'space')
      const natural =
        boxes.slice(first, index + 1).reduce((sum, box) => sum + box.width, 0) +
        spaces.reduce((sum, box) => sum + box.extra, 0)
      // The last part of a very long word may leave room for what follows.
      if (boxes[index]!.width > width) {
        breaks.push({ at: ends[index]! - 1, length: 1, name: 'line-free' })
        first = index + 1
        continue
      }
      const isLoose = width - natural > spaces.length * MAX_GROWTH * fontSize
      breaks.push({ at: ends[index]! - 1, length: 1, name: isLoose ? `${name} line-loose` : name })
      first = index + 1
    }
  }

  let start = 0
  units.forEach(({ text }, i) => {
    if (text !== '\n') return
    layOutLines(start, i)
    start = i + 1
  })
  layOutLines(start, units.length)
  return breaks
}

/** Places inside a word where a line may end. */
function cutsOf(units: Unit[], from: number, to: number, hyphenate: Hyphenate) {
  const cuts: { at: number; after: 'hyphen' | 'break' }[] = []
  let word = ''
  for (let i = from; i < to; i++) word += units[i]!.text
  if (/[@/\\]|\d/.test(word)) return cuts
  for (const { 0: part, index } of word.matchAll(/\p{L}+/gu)) {
    if (part.length < MIN_WORD) continue
    let at = from + index
    for (const syllable of hyphenate(part).split('\u00ad').slice(0, -1)) {
      at += syllable.length
      const before = at - from - index
      if (before >= MIN_START && part.length - before >= MIN_END) cuts.push({ at, after: 'hyphen' })
    }
  }
  // "socio-sanitario" has its own hyphen.
  for (const { index } of word.matchAll(/(?<=\p{L}\p{L})-(?=\p{L}\p{L})/gu)) {
    cuts.push({ at: from + index + 1, after: 'break' })
  }
  return cuts.sort((a, b) => a.at - b.at)
}

/** Keeps the lines of all paragraphs well broken while they, or the page, change. */
export class Justifier {
  /** Breaks of each paragraph; the editor makes a new node when one changes. */
  private known = new WeakSet<object>()
  private done = ''
  private language: HyphenationLanguage | null = null
  private hyphenate: Hyphenate = (text) => text
  private readonly observer: ResizeObserver

  constructor(
    private readonly view: EditorView,
    private readonly isOn: () => boolean,
    /** Ask for an update, at most once per frame. */
    private readonly schedule: () => void,
  ) {
    let width = 0
    this.observer = new ResizeObserver(([entry]) => {
      if (entry!.contentRect.width === width) return
      width = entry!.contentRect.width
      schedule()
    })
    this.observer.observe(view.dom)
  }

  /** Work out all lines again at the next update. */
  reset = () => void (this.done = 'reset')

  destroy = () => this.observer.disconnect()

  update() {
    const { view } = this
    // Changing the page would end what is being composed, such as an accent.
    if (view.composing) return
    const style = getComputedStyle(view.dom)
    const state = this.isOn() ? [view.dom.clientWidth, style.fontFamily, style.fontSize, this.language].join() : ''
    const isNew = state !== this.done
    if (!state && !isNew) return
    this.done = state
    if (isNew) this.known = new WeakSet()
    if (state) this.chooseLanguage()
    this.updateEditor(isNew)
    this.updateChapters(isNew)
  }

  private chooseLanguage() {
    const language = guessLanguage(this.view.dom.textContent!.slice(0, 20_000))
    if (language === this.language) return
    this.language = language
    if (!language) return
    void PATTERNS[language]().then((module) => {
      if (this.language !== language) return
      const { hyphenateSync } = module.default
      const words = new Map<string, string>()
      this.hyphenate = (word) => {
        let result = words.get(word)
        if (result === undefined) words.set(word, (result = hyphenateSync(word, { minWordLength: MIN_WORD })))
        return result
      }
      this.done = 'patterns loaded'
      this.schedule()
    })
  }

  private updateEditor(isNew: boolean) {
    const { view } = this
    flushSelection(view)
    const { state } = view
    let breaks = isNew ? DecorationSet.empty : (key.getState(state) ?? DecorationSet.empty)
    let changed = isNew && Boolean(key.getState(state)?.find().length)
    if (this.isOn()) {
      const added: Decoration[] = []
      const old: Decoration[] = []
      state.doc.descendants((node, pos) => {
        if (node.type.name.startsWith('table') || node.type.name === 'heading') return false
        if (node.type.name !== 'paragraph') return true
        if (this.known.has(node)) return false
        this.known.add(node)
        const dom = view.nodeDOM(pos)
        const end = pos + node.nodeSize
        // Those of the paragraph before end where this one starts.
        if (!isNew) old.push(...breaks.find(pos, end).filter(({ from, to }) => from >= pos && to <= end))
        if (!(dom instanceof Element) || !node.content.size) return false
        const marks = layOut(dom, this.hyphenate)
        if (marks.length) added.push(Decoration.node(pos, end, { class: LINES_SET }, { name: LINES_SET }))
        for (const { at, length, name } of marks) {
          const from = pos + 1 + at
          if (from + length < end) added.push(Decoration.inline(from, from + length, { class: name }, { name }))
        }
        return false
      })
      const describe = (list: Decoration[]) => list
          .map(({ from, to, spec }) => `${from} ${to} ${spec.name}`)
          .sort()
          .join()
      if (describe(old) !== describe(added)) {
        breaks = breaks.remove(old).add(state.doc, added)
        changed = true
      }
    }
    if (changed) view.dispatch(state.tr.setMeta(key, breaks))
  }

  /** Imported chapters are plain elements: mark the characters there. */
  private updateChapters(isNew: boolean) {
    for (const paragraph of this.view.dom.querySelectorAll('.chapter-body p:not(.chapter-message), .chapter-notes p')) {
      // The notes of a chapter are hidden there, and shown at the end.
      const isHidden = paragraph.closest('.chapter-body dl')
      if (isHidden || paragraph.closest('table, .toc') || (!isNew && this.known.has(paragraph))) continue
      this.known.add(paragraph)
      for (const mark of paragraph.querySelectorAll('[class^="line-"]')) {
        mark.replaceWith(...mark.childNodes)
      }
      paragraph.normalize()
      paragraph.classList.remove(LINES_SET)
      if (!this.isOn()) continue
      const breaks = layOut(paragraph, this.hyphenate)
      paragraph.classList.toggle(LINES_SET, breaks.length > 0)
      const names = new Map<number, string>()
      for (const { at, length, name } of breaks) for (let i = 0; i < length; i++) names.set(at + i, name)
      markCharacters(paragraph, names)
    }
  }
}

function markCharacters(paragraph: Element, breaks: Map<number, string>) {
  let count = 0
  const visit = (parent: Element) => {
    for (const node of [...parent.childNodes]) {
      if (node instanceof Element) {
        if (node.matches('br, .image, sup, span[data-type], img')) count++
        else visit(node)
      } else if (node instanceof Text) {
        let rest = node
        const start = count
        count += node.data.length
        let cut = 0
        for (let i = 0; i < count - start; i++) {
          const name = breaks.get(start + i)
          if (!name) continue
          const character = rest.splitText(i - cut)
          rest = character.splitText(1)
          cut = i + 1
          const mark = document.createElement('span')
          mark.className = name
          character.replaceWith(mark)
          mark.append(character)
        }
      }
    }
  }
  visit(paragraph)
}
