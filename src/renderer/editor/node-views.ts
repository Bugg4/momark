import type { Ctx } from '@milkdown/kit/ctx'
import type { Node } from '@milkdown/kit/prose/model'
import type { NodeView } from '@milkdown/kit/prose/view'
import { resolveFrom } from '../../core/paths'
import type { DocumentSettings } from '../../core/settings'
import { numberItems, selectEntries, type TocEntry, type TocItem } from '../../core/toc'
import { t } from '../i18n'
import { message, openChapterAt, readImports, renderChapter, type Sources } from './chapters'
import { CHAPTER_NOTES } from './notes'
import { flash } from './flash'
import type { EditorHost, OutlineEntry } from './types'

type Target = TocItem & { element: HTMLElement }

const OUTLINE = 'h1, h2, h3, h4, h5, h6, nav.toc, img[data-label]'

function readTarget(element: HTMLElement): Target {
  if (element.tagName === 'IMG') return { kind: 'figure', text: element.dataset.label!, element }
  if (element.tagName === 'NAV') return { kind: 'contents', text: t('toc'), element }
  return {
    kind: 'heading',
    text: visibleText(element),
    depth: Number(element.tagName[1]),
    omitted: element.hasAttribute('data-omitted'),
    unnumbered: element.hasAttribute('data-unnumbered'),
    element,
  }
}

/** Text of a heading, without HTML tags typed in it. */
function visibleText(heading: HTMLElement): string {
  if (!heading.querySelector('[data-type="html"]')) return heading.textContent ?? ''
  const copy = heading.cloneNode(true) as HTMLElement
  for (const tag of copy.querySelectorAll('[data-type="html"]')) tag.remove()
  return copy.textContent ?? ''
}

/** Everything on the page that depends on other parts of the document. */
export class LiveViews {
  readonly chapters = new Set<ChapterView>()
  readonly tocs = new Set<TocView>()
  private entries: TocEntry<Target>[] = []
  private scheduled = 0

  constructor(
    private readonly getRoot: () => HTMLElement | null,
    private readonly host: EditorHost,
    private readonly getSettings: () => DocumentSettings,
    /** Show the numbers of the headings that are edited here. */
    private readonly setNumbers: (numbers: string[]) => void,
    /** Everything is in place: what depends on the layout can follow. */
    private readonly onLaidOut: () => void,
  ) {}

  getPath = () => this.host.getPath()

  /** Re-read the imported files and redraw the ones that changed. */
  async refreshChapters() {
    await Promise.all([...this.chapters].map((chapter) => chapter.refresh()))
  }

  /** Redraw the tables of contents, at most once per frame. */
  updateTocs = () => {
    if (this.scheduled) return
    this.scheduled = requestAnimationFrame(() => {
      this.scheduled = 0
      const root = this.getRoot()
      if (!root) return
      const targets = [...root.querySelectorAll<HTMLElement>(OUTLINE)]
        .filter((element) => !element.closest(CHAPTER_NOTES))
        .map(readTarget)
      const settings = this.getSettings()
      numberItems(targets, settings.numbering)
      this.showNumbers(targets)
      this.entries = selectEntries(targets, settings.toc)
      const entries = this.entries.map(({ kind, text, number, depth }) => ({ kind, text, number, depth }))
      for (const toc of this.tocs) toc.draw(entries)
      const levels = targets.flatMap((target) => (target.kind === 'heading' ? [target.depth] : []))
      this.onLaidOut()
      this.host.onOutline({ entries, imports: readImports(root), settings, levels })
    })
  }

  private showNumbers(targets: Target[]) {
    const own: string[] = []
    for (const target of targets) {
      if (target.kind !== 'heading') continue
      const { element, number = '' } = target
      if (!element.closest('.chapter')) own.push(number)
      else if (number) element.dataset.number = number
      else delete element.dataset.number
    }
    this.setNumbers(own)
  }

  elementOf = (index: number) => this.entries[index]?.item.element

  indexOf = (element: Element) => this.entries.findIndex(({ item }) => item.element === element)

  reveal = (index: number) => {
    const element = this.elementOf(index)
    if (!element) return
    element.scrollIntoView({ behavior: 'smooth', block: 'start' })
    flash(element)
  }

  destroy() {
    cancelAnimationFrame(this.scheduled)
  }
}

export class ChapterView implements NodeView {
  readonly dom = document.createElement('section')
  private readonly body = document.createElement('div')
  private sources: Sources = new Map()
  private run = 0
  private pressed = [0, 0] as [number, number]

  constructor(
    private readonly ctx: Ctx,
    private readonly node: Node,
    private readonly live: LiveViews,
  ) {
    const { url, label } = node.attrs as { url: string; label: string }
    this.dom.className = 'chapter'
    this.dom.contentEditable = 'false'
    const bar = document.createElement('header')
    const name = document.createElement('span')
    name.textContent = label || url
    name.title = url
    const edit = document.createElement('button')
    edit.type = 'button'
    edit.textContent = t('editChapter')
    this.dom.title = t('chapterHint')
    this.dom.dataset.include = url
    this.dom.dataset.label = label
    this.dom.addEventListener('mousedown', ({ clientX, clientY }) => (this.pressed = [clientX, clientY]))
    this.dom.addEventListener('click', this.onClick)
    bar.append(name, edit)
    this.body.className = 'chapter-body'
    this.body.append(message(t('loading'), 'info'))
    this.dom.append(bar, this.body)
    live.chapters.add(this)
    void this.render()
  }

  private onClick = ({ target, clientX, clientY }: MouseEvent) => {
    const [x, y] = this.pressed
    // Links do their own thing, and dragging selects text to copy.
    if (!(target instanceof Element) || target.closest('a, sup[data-type]')) return
    if (Math.hypot(clientX - x, clientY - y) < 4) openChapterAt(target)
  }

  private async render() {
    const run = ++this.run
    this.dom.dataset.from = this.live.getPath() ?? ''
    const sources: Sources = new Map()
    const content = await renderChapter(this.ctx, this.node.attrs.url, this.live.getPath(), sources)
    if (run !== this.run) return
    this.sources = sources
    this.body.replaceChildren(content)
    this.live.updateTocs()
  }

  async refresh() {
    const path = resolveFrom(this.live.getPath(), this.node.attrs.url)
    let changed = !path || !this.sources.has(path)
    for (const [file, text] of this.sources) {
      if (changed) break
      changed = (await window.momark.readChapter(file)) !== text
    }
    if (changed) await this.render()
  }

  update(node: Node) {
    return node.sameMarkup(this.node)
  }
  ignoreMutation() {
    return true
  }
  stopEvent(event: Event) {
    return event.target instanceof HTMLButtonElement
  }
  destroy() {
    this.run++
    this.live.chapters.delete(this)
  }
}

export class TocView implements NodeView {
  readonly dom = document.createElement('nav')
  private drawn = ''

  constructor(private readonly live: LiveViews) {
    this.dom.className = 'toc'
    this.dom.contentEditable = 'false'
    live.tocs.add(this)
    live.updateTocs()
  }

  draw(entries: OutlineEntry[]) {
    const key = JSON.stringify(entries)
    if (key === this.drawn) return
    this.drawn = key
    const title = document.createElement('strong')
    title.textContent = t('toc')
    if (!entries.length) return this.dom.replaceChildren(title, message(t('tocEmpty'), 'info'))
    const top = Math.min(...entries.map((entry) => entry.depth))
    const list = document.createElement('ol')
    entries.forEach(({ kind, text, number, depth }, i) => {
      const item = document.createElement('li')
      item.className = kind
      item.style.setProperty('--level', String(depth - top))
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = number ? `${number} ${text}` : text
      button.dataset.tocEntry = String(i)
      button.addEventListener('click', () => this.live.reveal(i))
      item.append(button)
      list.append(item)
    })
    this.dom.replaceChildren(title, list)
  }

  update(node: Node) {
    return node.type.name === 'toc'
  }
  ignoreMutation() {
    return true
  }
  stopEvent(event: Event) {
    return event.target instanceof HTMLButtonElement
  }
  destroy() {
    this.live.tocs.delete(this)
  }
}
